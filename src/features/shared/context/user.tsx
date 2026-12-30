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
import {
  getTelegramInitData,
  getTelegramLinkCode,
  isTelegramMiniApp,
} from "../lib/telegram";
import { toast } from "solid-sonner";

type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  year?: string | null;
  telegram_id?: number | null;
  avatar_url?: string | null;
};

type FetchUserOpts = { silent?: boolean };

type LinkTelegramResult = { ok: boolean; error?: string };

type CreateLinkCodeResult = {
  ok: boolean;
  code?: string;
  startParam?: string;
  deepLink?: string | null;
  expiresAt?: string;
  error?: string;
};

type PendingLink = { code: string; name: string; email: string };

const AUTH_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("auth timeout")), AUTH_TIMEOUT_MS),
    ),
  ]);
}

type UserContextType = {
  signedOut: Accessor<boolean>;
  pendingLink: Accessor<PendingLink | null>;
  confirmLink: () => Promise<void>;
  cancelLink: () => Promise<void>;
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
  createTelegramLinkCode: () => Promise<CreateLinkCodeResult>;
  redeemTelegramLinkCode: (code: string) => Promise<LinkTelegramResult>;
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
const USER_CACHE_KEY = "user";

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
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

async function extractFnError(error: any, fallback: string): Promise<string> {
  try {
    const ctx = error?.context;
    if (ctx && typeof ctx.json === "function") {
      const parsed = await ctx.json();
      if (parsed?.error) return parsed.error;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function getAuthAvatarUrl(authUser: any): string | null {
  const url =
    authUser?.user_metadata?.avatar_url ??
    authUser?.user_metadata?.picture ??
    null;
  return typeof url === "string" && url.trim().length > 0 ? url.trim() : null;
}

export function UserProvider(props: any) {
  const initialUser = readCachedUser();
  const [user, setUser] = createSignal<User | null>(initialUser);
  // داخل تلجرام بدون مستخدم مخبّأ: ابدأ بـ true حتى لا يومض /landing أثناء إنشاء الجلسة
  const [isLoading, setIsLoading] = createSignal(
    !initialUser && isTelegramMiniApp(),
  );
  const [grants, setGrants] = createSignal<Grant[]>(
    readCachedGrants(initialUser?.id),
  );

  const [signedOut, setSignedOut] = createSignal(false);
  const [pendingLink, setPendingLink] = createSignal<PendingLink | null>(null);
  let triedOAuthSync = false;

  const can = (
    scope: Scope,
    subjectId: string | null | undefined,
    min: Level = "contribute",
  ) => hasPerm(user()?.role, grants(), scope, subjectId, min);
  const canAny = (scope: Scope, min: Level = "contribute") =>
    hasAnyPerm(user()?.role, grants(), scope, min);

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

  const applyFastSessionUser = (authUser: any, telegramId?: number | null) => {
    if (!authUser?.id) return;
    const localYear = localStorage.getItem("year") ?? null;
    const fastUser: User = {
      id: authUser.id,
      email: authUser.email?.trim() ?? "",
      name:
        authUser.user_metadata?.full_name ?? authUser.user_metadata?.name ?? "",
      role: "student",
      year: localYear,
      telegram_id: typeof telegramId === "number" ? telegramId : null,
      avatar_url: getAuthAvatarUrl(authUser),
    };
    writeCachedUser(fastUser);
    setUser(fastUser);
    setIsLoading(false);
    setTimeout(() => void fetchUser({ silent: true }), 0);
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
        scopes: provider === "google" ? "email profile openid" : "openid profile",
        skipBrowserRedirect: true,
      },
    });

    if (error || !data.url) {
      console.error("login failed:", provider, error);
      toast.error("تعذر فتح صفحة تسجيل الدخول، تأكد من اتصالك وحاول مجدداً");
      return;
    }

    window.location.replace(data.url);
  };

  const loginWithTelegramInitData = async (): Promise<boolean> => {
    if (!isTelegramMiniApp() || !navigator.onLine) return false;
    const initData = getTelegramInitData();
    if (!initData) return false;

    setSignedOut(false);
    if (!user()) setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("tg-auth", {
        body: { initData, action: "login" },
        timeout: AUTH_TIMEOUT_MS,
      });

      if (error || !data?.token_hash) {
        console.warn("Telegram initData login failed:", error ?? data);
        setIsLoading(false);
        return false;
      }

      const { data: otpData, error: otpError } = await withTimeout(
        supabase.auth.verifyOtp({ token_hash: data.token_hash, type: "magiclink" }),
      );

      if (otpError) {
        console.warn("Telegram verifyOtp failed:", otpError);
        setIsLoading(false);
        return false;
      }

      if (otpData?.user) {
        applyFastSessionUser(otpData.user, data.telegram_id);
      } else {
        await fetchUser({ silent: false });
      }
      return true;
    } catch (err) {
      console.warn("Telegram initData login error:", err);
      setIsLoading(false);
      return false;
    }
  };

  const createTelegramLinkCode = async (): Promise<CreateLinkCodeResult> => {
    if (!navigator.onLine) {
      return { ok: false, error: "تأكد من اتصالك بالإنترنت أولاً" };
    }

    if (!user()) {
      return { ok: false, error: "سجّل الدخول أولاً" };
    }

    try {
      const { data, error } = await supabase.functions.invoke("tg-auth", {
        body: { action: "create_link_code" },
      });

      if (error) {
        return {
          ok: false,
          error: await extractFnError(error, "تعذر إنشاء رمز الربط"),
        };
      }

      if (!data?.code || !data?.start_param) {
        return { ok: false, error: "استجابة غير متوقعة من الخادم" };
      }

      const envBaseUrl = (import.meta.env.VITE_TG_MINI_APP_URL ?? "")
        .trim()
        .replace(/\/+$/, "");
      const deepLink =
        data.deep_link ||
        (envBaseUrl
          ? `${envBaseUrl}?startapp=${encodeURIComponent(data.start_param)}`
          : null);

      return {
        ok: true,
        code: data.code,
        startParam: data.start_param,
        deepLink,
        expiresAt: data.expires_at,
      };
    } catch (err) {
      console.error("createTelegramLinkCode error:", err);
      return { ok: false, error: "حدث خطأ أثناء الاتصال بالخادم" };
    }
  };

  const redeemTelegramLinkCode = async (
    code: string,
  ): Promise<LinkTelegramResult> => {
    if (!isTelegramMiniApp()) {
      return { ok: false, error: "افتح رابط الربط من داخل تلجرام" };
    }
    if (!navigator.onLine) {
      return { ok: false, error: "تأكد من اتصالك بالإنترنت أولاً" };
    }

    const initData = getTelegramInitData();
    if (!initData) {
      return { ok: false, error: "تعذر قراءة بيانات تلجرام" };
    }

    if (!user()) setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("tg-auth", {
        body: { initData, code, action: "redeem_link_code" },
      });

      if (error) {
        setIsLoading(false);
        return {
          ok: false,
          error: await extractFnError(error, "تعذر إتمام ربط حساب تلجرام"),
        };
      }

      if (!data?.token_hash) {
        setIsLoading(false);
        return { ok: false, error: data?.error ?? "تعذر إتمام ربط حساب تلجرام" };
      }

      const { data: otpData, error: otpError } = await supabase.auth.verifyOtp({
        token_hash: data.token_hash,
        type: "magiclink",
      });

      if (otpError) {
        setIsLoading(false);
        return {
          ok: false,
          error: "تم الربط لكن تعذر فتح الجلسة، أعد فتح التطبيق",
        };
      }

      if (otpData?.user) {
        applyFastSessionUser(otpData.user, data.telegram_id);
      } else {
        await fetchUser({ silent: false });
      }
      return { ok: true };
    } catch (err) {
      console.error("redeemTelegramLinkCode error:", err);
      setIsLoading(false);
      return { ok: false, error: "حدث خطأ أثناء الاتصال بالخادم" };
    }
  };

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
        return {
          ok: false,
          error: await extractFnError(error, "تعذر ربط حساب تلجرام، حاول مجدداً"),
        };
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
        return {
          ok: false,
          error: await extractFnError(error, "تعذر فك ربط تلجرام، حاول مجدداً"),
        };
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

  const confirmLink = async () => {
    const pending = pendingLink();
    if (!pending) return;
    setPendingLink(null);
    setIsLoading(true);
    const res = await redeemTelegramLinkCode(pending.code);
    if (res.ok) {
      toast.success("تم ربط حسابك بتلجرام وتسجيل الدخول بنجاح ✓");
      return;
    }
    toast.error(res.error ?? "تعذر إتمام الربط بالرمز");
    await fetchUser();
  };

  const cancelLink = async () => {
    setPendingLink(null);
    setIsLoading(true);
    await fetchUser();
  };

  let isManualLogout = false;
  let triedTgAutoLogin = false;
  let triedTgLinkCode = false;

  const logout = async () => {
    isManualLogout = true;
    setSignedOut(true);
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
      const linkCode = getTelegramLinkCode();
      if (linkCode && isTelegramMiniApp() && navigator.onLine && !triedTgLinkCode) {
        triedTgLinkCode = true;
        const { data, error } = await supabase.functions.invoke("tg-auth", {
          body: { initData: getTelegramInitData(), code: linkCode, action: "preview_link_code" },
          timeout: AUTH_TIMEOUT_MS,
        });
        if (!error && data) {
          setPendingLink({ code: linkCode, name: data.name ?? "", email: data.email ?? "" });
          return;
        }
        toast.error(await extractFnError(error, "تعذر قراءة رمز الربط"));
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const authUser = session?.user ?? null;
      const cached = readCachedUser();

      const cacheIsUsable = !!cached && (!authUser || cached.id === authUser.id);

      if (!authUser && isTelegramMiniApp() && navigator.onLine && !triedTgAutoLogin) {
        triedTgAutoLogin = true;
        const ok = await loginWithTelegramInitData();
        if (ok) return;
      }

      if (!authUser || !navigator.onLine) {
        setUser(cacheIsUsable ? cached : null);
        return;
      }

      const name =
        authUser.user_metadata?.full_name ?? authUser.user_metadata?.name ?? "";
      const authEmail = authUser.email?.trim() ?? "";
      const avatarUrl = getAuthAvatarUrl(authUser);
      const localYear = localStorage.getItem("year") ?? undefined;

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

      if (error || !userData) {
        if (cacheIsUsable) {
          setUser({ ...cached, avatar_url: cached.avatar_url ?? avatarUrl });
        } else {
          setUser({
            id: authUser.id,
            email: authEmail,
            name,
            role: "student",
            year: localYear ?? null,
            telegram_id: null,
            avatar_url: avatarUrl,
          });
        }
        return;
      }

      // دخول المتصفح عبر تلجرام: اربط المعرّف أو انتقل إلى حساب الطالب الموجود
      const viaTelegram = authUser.identities?.some((i) => i.provider === "custom:telegram");
      if (viaTelegram && !userData.telegram_id && !triedOAuthSync) {
        triedOAuthSync = true;
        const { data: sync, error: syncError } = await supabase.functions.invoke("tg-auth", {
          body: { action: "sync_oauth" },
          timeout: AUTH_TIMEOUT_MS,
        });
        if (syncError) {
          console.warn("sync_oauth failed:", syncError);
          toast.error("تعذر مطابقة حسابك في تلجرام، أعد فتح التطبيق للمحاولة");
        } else if (sync?.token_hash) {
          const { error: otpError } = await supabase.auth.verifyOtp({
            token_hash: sync.token_hash,
            type: "magiclink",
          });
          if (!otpError) return;
        } else if (sync?.telegram_id) {
          userData.telegram_id = sync.telegram_id;
        }
      }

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
        avatar_url: avatarUrl,
      };

      writeCachedUser(userInfo);
      setUser(userInfo);
      await refreshGrants(userInfo);
    } catch (err) {
      console.error("Auth error:", err);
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
        signedOut,
        pendingLink,
        confirmLink,
        cancelLink,
        isLoading,
        grants,
        can,
        canAny,
        fetchUser,
        login,
        loginWithTelegramInitData,
        createTelegramLinkCode,
        redeemTelegramLinkCode,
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
