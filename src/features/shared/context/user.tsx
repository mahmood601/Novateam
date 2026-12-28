import { supabase } from "../services/supabase";
import {
  Accessor,
  createContext,
  createSignal,
  onSettled,
  Setter,
  useContext,
} from "solid-js";
import { ensureUserExists, updateUserProfile } from "../services/user";
import { parseRole, type Role } from "../lib/roles";
import {
  hasAnyPerm,
  hasPerm,
  type Grant,
  type Level,
  type Scope,
} from "../lib/permissions";
import { fetchMyGrants } from "../services/grants";
import { getTelegramInitData, isTelegramMiniApp } from "../lib/telegram";
import { toast } from "solid-sonner";

type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  year?: string | null;
  telegram_id?: number | null;
};

type FetchUserOpts = { silent?: boolean };

type LinkTelegramResult = { ok: boolean; error?: string };

type UserContextType = {
  user: Accessor<User | null>;
  setUser: Setter<User | null>;
  isLoading: Accessor<boolean>;
  /** The signed-in admin's grants (empty for students / super-admins). */
  grants: Accessor<Grant[]>;
  /** May I do `min` on `scope` in this subject? (UI convenience; Postgres enforces.) */
  can: (scope: Scope, subjectId: string | null | undefined, min?: Level) => boolean;
  /** Do I hold ANY grant of this scope? */
  canAny: (scope: Scope, min?: Level) => boolean;
  fetchUser: (opts?: FetchUserOpts) => Promise<void>;
  login: (provider: string) => Promise<void>;
  loginWithTelegramInitData: () => Promise<boolean>;
  linkTelegramAccount: () => Promise<LinkTelegramResult>;
  unlinkTelegramAccount: () => Promise<LinkTelegramResult>;
  logout: () => Promise<void>;
  updateProfile: (updates: {
    name?: string;
    year?: string;
  }) => Promise<boolean>;
};

const UserContext = createContext<UserContextType>();

export function useUser() {
  return useContext(UserContext) as UserContextType;
}

// ─── Cached user (the offline identity) ──────────────────────────────────────
// Rule of this file: the cache is only ever DELETED on a real sign-out
// (logout() or the SIGNED_OUT auth event). A network failure must never
// delete it, because it is the only identity we have while offline.
const USER_CACHE_KEY = "user";

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    // corrupted JSON or storage blocked → behave as "no cache" instead of crashing
    return null;
  }
}

function writeCachedUser(user: User) {
  try {
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
  } catch {
    // storage full / blocked — not fatal
  }
}

function clearCachedUser() {
  try {
    localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // ignore
  }
}

// ─── Cached grants (same offline rule as the cached user) ────────────────────
const GRANTS_CACHE_KEY = "grants";

function readCachedGrants(userId: string | undefined): Grant[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(GRANTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { userId: string; grants: Grant[] };
    return parsed.userId === userId && Array.isArray(parsed.grants)
      ? parsed.grants
      : [];
  } catch {
    return [];
  }
}

function writeCachedGrants(userId: string, grants: Grant[]) {
  try {
    localStorage.setItem(GRANTS_CACHE_KEY, JSON.stringify({ userId, grants }));
  } catch {
    // not fatal
  }
}

function clearCachedGrants() {
  try {
    localStorage.removeItem(GRANTS_CACHE_KEY);
  } catch {
    // ignore
  }
}

// ─── Return path after OAuth redirect ────────────────────────────────────────
const RETURN_TO_KEY = "auth_return_to";

function saveReturnTo() {
  try {
    sessionStorage.setItem(
      RETURN_TO_KEY,
      `${location.pathname}${location.search}`,
    );
  } catch {
    // ignore
  }
}

function restoreReturnTo() {
  try {
    const returnTo = sessionStorage.getItem(RETURN_TO_KEY);
    if (!returnTo) return;
    sessionStorage.removeItem(RETURN_TO_KEY);
    if (`${location.pathname}${location.search}` !== returnTo) {
      window.history.replaceState({}, "", returnTo);
    }
  } catch {
    // ignore
  }
}

export function UserProvider(props: any) {
  const initialUser = readCachedUser();
  const [user, setUser] = createSignal<User | null>(initialUser);
  const [isLoading, setIsLoading] = createSignal(false);
  const [grants, setGrants] = createSignal<Grant[]>(
    readCachedGrants(initialUser?.id),
  );

  const can = (
    scope: Scope,
    subjectId: string | null | undefined,
    min: Level = "contribute",
  ) => hasPerm(user()?.role, grants(), scope, subjectId, min);
  const canAny = (scope: Scope, min: Level = "contribute") =>
    hasAnyPerm(user()?.role, grants(), scope, min);

  // Only plain admins have grants. A failed fetch keeps the cached copy.
  const refreshGrants = async (u: User) => {
    if (u.role !== "admin") {
      clearCachedGrants();
      setGrants([]);
      return;
    }
    const fresh = await fetchMyGrants(u.id);
    if (fresh) {
      writeCachedGrants(u.id, fresh);
      setGrants(fresh);
    }
  };

  const updateProfile = async (updates: {
    name?: string;
    year?: string;
  }): Promise<boolean> => {
    const currentUser = user();
    if (!currentUser) return false;

    const success = await updateUserProfile(currentUser.id, updates);
    if (!success) return false;

    const updatedUser = { ...currentUser, ...updates };
    writeCachedUser(updatedUser);
    setUser(updatedUser);

    if (updates.year !== undefined) localStorage.setItem("year", updates.year);

    return true;
  };

  const login = async (provider: string) => {
    saveReturnTo();

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: provider as any,
      options: {
        redirectTo: `${location.origin}/`,
        ...(provider === "google" ? { scopes: "email profile openid" } : {}),
        skipBrowserRedirect: true,
      },
    });

    if (error || !data.url) {
      console.error("login failed:", provider, error);
      return;
    }

    // يستبدل صفحة الدخول الحالية في الـ history بدل ما يضيف فوقها
    window.location.replace(data.url);
  };

  // تسجيل الدخول التلقائي الصامت داخل Telegram Mini App عبر Edge Function: tg-auth
  const loginWithTelegramInitData = async (): Promise<boolean> => {
    if (!isTelegramMiniApp() || !navigator.onLine) return false;
    const initData = getTelegramInitData();
    if (!initData) return false;

    try {
      const { data, error } = await supabase.functions.invoke("tg-auth", {
        body: { initData, action: "login" },
      });

      if (error || !data?.token_hash) {
        console.warn("Telegram initData login failed:", error ?? data);
        return false;
      }

      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash: data.token_hash,
        type: "magiclink",
      });

      if (otpError) {
        console.warn("Telegram verifyOtp failed:", otpError);
        return false;
      }

      await fetchUser({ silent: false });
      return true;
    } catch (err) {
      console.warn("Telegram initData login error:", err);
      return false;
    }
  };

  // ربط حساب تلجرام الحالي بحساب الطالب القديم المسجل في Supabase
  const linkTelegramAccount = async (): Promise<LinkTelegramResult> => {
    if (!isTelegramMiniApp()) {
      return {
        ok: false,
        error: "افتح التطبيق من داخل بوت تلجرام لإتمام الربط",
      };
    }
    if (!navigator.onLine) {
      return { ok: false, error: "تأكد من اتصالك بالإنترنت أولاً" };
    }

    const currentUser = user();
    if (!currentUser) {
      return { ok: false, error: "سجّل الدخول أولاً" };
    }

    const initData = getTelegramInitData();
    if (!initData) {
      return { ok: false, error: "تعذر قراءة بيانات تلجرام" };
    }

    try {
      const { data, error } = await supabase.functions.invoke("tg-auth", {
        body: { initData, action: "link" },
      });

      if (error) {
        let message = "تعذر ربط حساب تلجرام، حاول مجدداً";
        try {
          const ctx = (error as any).context;
          if (ctx && typeof ctx.json === "function") {
            const parsed = await ctx.json();
            if (parsed?.error) message = parsed.error;
          }
        } catch {
          // ignore
        }
        return { ok: false, error: message };
      }

      if (!data?.linked) {
        return { ok: false, error: data?.error ?? "تعذر ربط حساب تلجرام" };
      }

      const updated: User = {
        ...currentUser,
        telegram_id: data.telegram_id ?? null,
      };
      writeCachedUser(updated);
      setUser(updated);
      return { ok: true };
    } catch (err) {
      console.error("linkTelegramAccount error:", err);
      return { ok: false, error: "حدث خطأ أثناء الاتصال بالخادم" };
    }
  };

  // فك ارتباط تلجرام عن الحساب الحالي (مسموح فقط للحسابات التي تملك بريداً بديلاً مثل Google)
  const unlinkTelegramAccount = async (): Promise<LinkTelegramResult> => {
    if (!navigator.onLine) {
      return { ok: false, error: "تأكد من اتصالك بالإنترنت أولاً" };
    }

    const currentUser = user();
    if (!currentUser) {
      return { ok: false, error: "سجّل الدخول أولاً" };
    }

    try {
      const { data, error } = await supabase.functions.invoke("tg-auth", {
        body: { action: "unlink" },
      });

      if (error) {
        let message = "تعذر فك ربط تلجرام، حاول مجدداً";
        try {
          const ctx = (error as any).context;
          if (ctx && typeof ctx.json === "function") {
            const parsed = await ctx.json();
            if (parsed?.error) message = parsed.error;
          }
        } catch {
          // ignore
        }
        return { ok: false, error: message };
      }

      if (!data?.unlinked) {
        return { ok: false, error: data?.error ?? "تعذر فك ربط تلجرام" };
      }

      const updated: User = {
        ...currentUser,
        telegram_id: null,
      };
      writeCachedUser(updated);
      setUser(updated);
      return { ok: true };
    } catch (err) {
      console.error("unlinkTelegramAccount error:", err);
      return { ok: false, error: "حدث خطأ أثناء الاتصال بالخادم" };
    }
  };

  let isManualLogout = false;
  let triedTgAutoLogin = false;

  const logout = async () => {
    isManualLogout = true;
    clearCachedUser();
    clearCachedGrants();
    setUser(null);
    setGrants([]);
    try {
      await supabase.auth.signOut();
    } finally {
      isManualLogout = false;
    }
  };

  const fetchUser = async (opts?: FetchUserOpts) => {
    const silent = opts?.silent || !!user();
    if (!silent) setIsLoading(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const authUser = session?.user ?? null;
      const cached = readCachedUser();

      // A cache is only trustworthy if it belongs to the account that is
      // actually signed in (guards against switching accounts on one device).
      const cacheIsUsable = !!cached && (!authUser || cached.id === authUser.id);

      // لا توجد جلسة سحابية ونحن داخل Telegram Mini App → حاول الدخول التلقائي مرة واحدة
      if (!authUser && isTelegramMiniApp() && navigator.onLine && !triedTgAutoLogin) {
        triedTgAutoLogin = true;
        const ok = await loginWithTelegramInitData();
        if (ok) return;
      }

      // ── Offline / no session → fall back to the cache ──
      if (!authUser || !navigator.onLine) {
        setUser(cacheIsUsable ? cached : null);
        return;
      }

      // ── Online with a session → refresh the profile ──
      const name =
        authUser.user_metadata?.full_name ?? authUser.user_metadata?.name ?? "";
      const authEmail = authUser.email?.trim() ?? "";
      const localYear = localStorage.getItem("year") ?? undefined;

      // Best effort: failing to upsert the row must not log anyone out.
      try {
        await ensureUserExists({
          userId: authUser.id,
          name,
          year: localYear,
        });
      } catch (e) {
        console.warn("ensureUserExists failed (non-fatal):", e);
      }

      const { data: userData, error } = await supabase
        .from("users")
        .select("name, role, year, telegram_id")
        .eq("id", authUser.id)
        .single();

      // navigator.onLine can be true while the network is useless (weak signal,
      // captive portal). If the profile didn't load, keep what we had instead of
      // overwriting it with blanks (which silently demoted admins to "student").
      if (error || !userData) {
        if (cacheIsUsable) {
          setUser(cached);
        } else {
          // First-ever login and profile unreachable: let them in as a student,
          // but DON'T persist this guess. The next successful fetch fixes it.
          setUser({
            id: authUser.id,
            email: authEmail,
            name,
            role: "student",
            year: localYear ?? null,
            telegram_id: null,
          });
        }
        return;
      }

      // Sync year from Supabase into localStorage if present
      const remoteYear =
        typeof userData.year === "string" && userData.year.length > 0
          ? userData.year
          : null;
      if (remoteYear && localStorage.getItem("year") !== remoteYear) {
        localStorage.setItem("year", remoteYear);
      }

      const userInfo: User = {
        id: authUser.id,
        email: authEmail,
        name: userData.name ?? "",
        role: parseRole(userData.role),
        year: remoteYear ?? localYear ?? null,
        telegram_id:
          typeof userData.telegram_id === "number"
            ? userData.telegram_id
            : null,
      };

      writeCachedUser(userInfo);
      setUser(userInfo);
      await refreshGrants(userInfo);
    } catch (err) {
      console.error("Auth error:", err);
      // Unexpected failure (almost always network). Do NOT clear the cache.
      setUser(readCachedUser());
    } finally {
      setIsLoading(false);
    }
  };

  onSettled(() => {
    fetchUser({ silent: !!user() });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        if (isManualLogout) {
          clearCachedUser();
          clearCachedGrants();
          setUser(null);
          setGrants([]);
          return;
        }
        // Automatic SIGNED_OUT (e.g. refresh_token rotation race, wake-up blip, or offline).
        // Preserve the cached offline identity so the user isn't booted mid-study.
        const cached = readCachedUser();
        if (cached) {
          console.warn("Ignoring automatic SIGNED_OUT; preserving offline user cache.");
          setUser(cached);
          if (navigator.onLine) {
            toast.warning("انتهت صلاحية الجلسة السحابية، يمكنك المتابعة أو إعادة تسجيل الدخول للمزامنة.", {
              id: "auth-session-expired",
              duration: 5000,
            });
          }
          return;
        }
        clearCachedGrants();
        setUser(null);
        setGrants([]);
        return;
      }

      if (event === "SIGNED_IN" && session?.user) {
        restoreReturnTo();
      }

      if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") return;

      if (session?.user) {
        // supabase-js docs: don't call other supabase methods synchronously
        // inside this callback (can deadlock) — defer to the next tick.
        setTimeout(() => fetchUser({ silent: true }), 0);
      }
    });

    return () => data.subscription.unsubscribe();
  });

  return (
    <UserContext
      value={{
        user,
        setUser,
        isLoading,
        grants,
        can,
        canAny,
        fetchUser,
        login,
        loginWithTelegramInitData,
        linkTelegramAccount,
        unlinkTelegramAccount,
        logout,
        updateProfile,
      }}
    >
      {props.children}
    </UserContext>
  );
}
