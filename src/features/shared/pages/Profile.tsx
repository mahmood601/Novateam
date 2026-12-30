import { createEffect, createSignal, For, onSettled, Show } from "solid-js";
import {
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Link2,
  LoaderCircle,
  LogOut,
  Mail,
  Pencil,
  Shield,
  Unlink,
  User,
  X,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { useUser } from "../context/user";
import Login from "./Login";
import years from "../services/local/years";
import {
  clearDBAfterChangeYear,
  getSubjectsOfflineFirst,
} from "../../quizzes/services/local/indexeddb";
import {
  getTelegramPhotoUrl,
  getTelegramUser,
  isTelegramMiniApp,
} from "../lib/telegram";

const SYNTHETIC_TG_EMAIL_RE = /^tg_\d+@telegram\.nova\.local$/i;

function isSyntheticTgEmail(email: string): boolean {
  return SYNTHETIC_TG_EMAIL_RE.test(email.trim());
}

const ROLE_META = {
  "super-admin": {
    label: "سوبر أدمن",
    badge:
      "bg-fuchsia-500/10 text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300",
    avatar: "from-fuchsia-400 to-purple-500",
  },
  admin: {
    label: "أدمن",
    badge: "bg-main/10 text-main",
    avatar: "bg-main",
  },
  student: {
    label: "طالب",
    badge: "bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark",
    avatar: "from-teal-400 to-cyan-500",
  },
} as const;

export default function Profile() {
  const {
    user,
    updateProfile,
    createTelegramLinkCode,
    linkTelegramAccount,
    unlinkTelegramAccount,
    logout,
  } = useUser();

  // Name editing
  const [editingName, setEditingName] = createSignal(false);
  const [nameValue, setNameValue] = createSignal("");
  const [savingName, setSavingName] = createSignal(false);

  // Year editing (shared for signed-in users and guests)
  const [editingYear, setEditingYear] = createSignal(false);
  const [yearValue, setYearValue] = createSignal(
    localStorage.getItem("year") ?? "",
  );
  const [savingYear, setSavingYear] = createSignal(false);

  // Telegram linking & local-only avatar
  const [linkingTelegram, setLinkingTelegram] = createSignal(false);
  const [unlinkingTelegram, setUnlinkingTelegram] = createSignal(false);
  const [askUnlink, setAskUnlink] = createSignal(false);
  const [linkDeepLink, setLinkDeepLink] = createSignal<string | null>(null);
  const [linkStartParam, setLinkStartParam] = createSignal<string | null>(null);
  const [tgPhotoUrl, setTgPhotoUrl] = createSignal<string | null>(
    getTelegramPhotoUrl(),
  );
  const [avatarFailed, setAvatarFailed] = createSignal(false);
  const inTelegram = isTelegramMiniApp();
  const tgUsername = getTelegramUser()?.username?.trim() ?? "";

  onSettled(() => {
    document.documentElement.classList.add(
      localStorage.getItem("theme") || "light",
    );
    // أعد قراءة رابط صورة تلجرام بعد استقرار WebApp
    const latestPhoto = getTelegramPhotoUrl();
    if (latestPhoto && latestPhoto !== tgPhotoUrl()) {
      setAvatarFailed(false);
      setTgPhotoUrl(latestPhoto);
    }
  });

  // أعرض صورة تلجرام أولاً، وإن لم تتوفر أو حُجبت خصوصيةً، استخدم صورة Google من الجلسة
  const resolvedAvatarUrl = () => {
    if (avatarFailed()) return null;
    return tgPhotoUrl() || user()?.avatar_url || null;
  };

  // Logout confirmation dialog
  const [confirmLogout, setConfirmLogout] = createSignal(false);
  const [loggingOut, setLoggingOut] = createSignal(false);

  createEffect(
    () => user()?.name ?? "",
    (name) => {
      if (!editingName()) setNameValue(name);
    },
  );

  createEffect(
    () =>
      !editingYear()
        ? (user()?.year ?? localStorage.getItem("year") ?? "")
        : undefined,
    (year) => {
      if (year !== undefined) setYearValue(year);
    },
  );

  const currentRole = () => {
    const r = user()?.role ?? "student";
    return ROLE_META[r] ?? ROLE_META.student;
  };

  const currentYearName = () => {
    const key = user()?.year ?? localStorage.getItem("year") ?? "";
    return years[key]?.name ?? "غير محددة";
  };

  const willResetYearData = () => {
    const prev = localStorage.getItem("year");
    return Boolean(prev && yearValue() && prev !== yearValue());
  };

  const saveName = async () => {
    const trimmed = nameValue().trim();
    if (!trimmed) return toast.error("الاسم لا يمكن أن يكون فارغاً");
    if (trimmed === (user()?.name ?? "").trim()) {
      setEditingName(false);
      return;
    }
    setSavingName(true);
    const ok = await updateProfile({ name: trimmed });
    setSavingName(false);
    if (ok) {
      toast.success("تم تحديث الاسم ✓");
      setNameValue(trimmed);
      setEditingName(false);
    } else {
      toast.error("فشل التحديث، حاول مجدداً");
    }
  };

  const saveYear = async () => {
    const newYear = yearValue();
    if (!newYear) return toast.error("اختر السنة الدراسية أولاً");
    const previousYear = localStorage.getItem("year");

    setSavingYear(true);
    if (user()?.id && navigator.onLine) {
      const ok = await updateProfile({ year: newYear });
      setSavingYear(false);
      if (!ok) {
        toast.error("فشل تحديث السنة في السحابة، حاول مجدداً");
        return;
      }
    } else {
      localStorage.setItem("year", newYear);
      setSavingYear(false);
    }

    if (previousYear && previousYear !== newYear) {
      clearDBAfterChangeYear();
      getSubjectsOfflineFirst(newYear);
      toast.success("تم تحديث السنة وتحديث البيانات المحلية ✓");
    } else {
      toast.success("تم تحديث السنة ✓");
    }
    setEditingYear(false);
  };

  const handleLinkTelegram = async () => {
    if (linkingTelegram()) return;
    setLinkingTelegram(true);

    if (inTelegram) {
      const res = await linkTelegramAccount();
      setLinkingTelegram(false);
      if (res.ok) {
        toast.success("تم ربط حساب تلجرام بنجاح ✓");
      } else {
        toast.error(res.error ?? "تعذر ربط حساب تلجرام");
      }
      return;
    }

    const res = await createTelegramLinkCode();
    setLinkingTelegram(false);
    if (!res.ok) {
      toast.error(res.error ?? "تعذر إنشاء رمز الربط");
      return;
    }

    setLinkDeepLink(res.deepLink ?? null);
    setLinkStartParam(res.startParam ?? null);

    if (res.deepLink) {
      toast.success("جاهز! اضغط (فتح في تلجرام) لإتمام الربط");
    } else {
      toast.success(
        "تم إنشاء رمز الربط المؤقت (أضف TELEGRAM_MINI_APP_URL للرابط المباشر)",
      );
    }
  };

  const copyLinkValue = async () => {
    const value = linkDeepLink() ?? linkStartParam();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success("تم النسخ ✓");
    } catch {
      toast.error("تعذر النسخ");
    }
  };

  const handleUnlinkTelegram = async () => {
    if (unlinkingTelegram()) return;
    setAskUnlink(false);
    setUnlinkingTelegram(true);
    const res = await unlinkTelegramAccount();
    setUnlinkingTelegram(false);
    if (res.ok) {
      setLinkDeepLink(null);
      setLinkStartParam(null);
      toast.success("تم فك ربط حساب تلجرام");
    } else {
      toast.error(res.error ?? "تعذر فك ربط حساب تلجرام");
    }
  };

  const handleLogout = async () => {
    if (loggingOut()) return;
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
      setConfirmLogout(false);
    }
  };

  const accountLabel = (email: string) => {
    if (!isSyntheticTgEmail(email)) return email;
    return tgUsername ? `@${tgUsername}` : "حساب تلجرام";
  };

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-y-auto pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        <Show
          when={user()}
          fallback={
            <div class="flex flex-col gap-3">
              {/* بطاقة السنة قبل تسجيل الدخول */}
              <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark rounded-3xl border p-4 shadow-sm">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-3">
                    <span class="bg-chip-light dark:bg-chip-dark text-main flex size-10 shrink-0 items-center justify-center rounded-2xl">
                      <Calendar class="size-4.5" />
                    </span>
                    <div>
                      <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                        السنة الدراسية
                      </p>
                      <p class="text-ink-light dark:text-ink-dark text-sm font-black">
                        {currentYearName()}
                      </p>
                    </div>
                  </div>
                  <Show when={!editingYear()}>
                    <button
                      type="button"
                      onClick={() => {
                        setYearValue(localStorage.getItem("year") ?? "");
                        setEditingYear(true);
                      }}
                      class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors hover:bg-main/10 hover:text-main"
                    >
                      <Pencil class="size-3" />
                      <span>تعديل</span>
                    </button>
                  </Show>
                </div>

                <Show when={editingYear()}>
                  <div class="border-line-light dark:border-line-dark mt-3 flex flex-col gap-2.5 border-t pt-3">
                    <div class="bg-chip-light dark:bg-chip-dark grid grid-cols-4 gap-1 rounded-2xl p-1">
                      <For each={Object.entries(years)}>
                        {([key, data]) => {
                          const active = () => yearValue() === key;
                          return (
                            <button
                              type="button"
                              onClick={() => setYearValue(key)}
                              class={`rounded-xl px-2 py-2 text-xs font-bold transition-all ${
                                active()
                                  ? "bg-main text-white shadow-sm"
                                  : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
                              }`}
                            >
                              {data.name}
                            </button>
                          );
                        }}
                      </For>
                    </div>

                    <Show when={willResetYearData()}>
                      <p class="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                        تغيير السنة سيحذف بيانات السنة القديمة المخزّنة محلياً
                        ويحمّل مواد السنة الجديدة.
                      </p>
                    </Show>

                    <div class="flex gap-2">
                      <button
                        type="button"
                        onClick={saveYear}
                        disabled={savingYear() || !yearValue()}
                        class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-main py-2 text-xs font-bold text-white shadow-sm disabled:opacity-50"
                      >
                        <Show when={savingYear()}>
                          <LoaderCircle class="size-3.5 animate-spin" />
                        </Show>
                        <span>حفظ السنة</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingYear()}
                        onClick={() => setEditingYear(false)}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                </Show>
              </section>

              <Login />
            </div>
          }
        >
          {(u) => (
            <>
              {/* بطاقة الهوية */}
              <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex items-center gap-3.5 rounded-3xl border p-4 shadow-sm">
                <Show
                  when={resolvedAvatarUrl()}
                  fallback={
                    <span
                      class={`flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-xl font-black text-white shadow-md ${currentRole().avatar}`}
                    >
                      {(u().name || accountLabel(u().email) || "؟")
                        .trim()
                        .charAt(0)
                        .toUpperCase()}
                    </span>
                  }
                >
                  <img
                    src={resolvedAvatarUrl()!}
                    alt={u().name || "صورة الحساب"}
                    referrerpolicy="no-referrer"
                    onError={() => {
                      if (tgPhotoUrl()) {
                        setTgPhotoUrl(null);
                      } else {
                        setAvatarFailed(true);
                      }
                    }}
                    class="size-14 shrink-0 rounded-2xl object-cover shadow-md"
                  />
                </Show>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <h1 class="text-ink-light dark:text-ink-dark truncate text-base font-black">
                      {u().name || "بدون اسم"}
                    </h1>
                    <span
                      class={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${currentRole().badge}`}
                    >
                      <Show when={u().role !== "student"}>
                        <Shield class="size-2.5" />
                      </Show>
                      <span>{currentRole().label}</span>
                    </span>
                  </div>
                </div>
              </section>

              {/* بطاقة معلومات الحساب والدراسة */}
              <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark divide-y overflow-y-scroll rounded-3xl border shadow-sm">
                {/* صف الاسم */}
                <div class="p-4">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-3">
                      <span class="bg-chip-light dark:bg-chip-dark text-main flex size-9 shrink-0 items-center justify-center rounded-xl">
                        <User class="size-4" />
                      </span>
                      <div class="min-w-0">
                        <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                          الاسم
                        </p>
                        <p class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                          {u().name || "غير محدد"}
                        </p>
                      </div>
                    </div>
                    <Show when={!editingName()}>
                      <button
                        type="button"
                        onClick={() => {
                          setNameValue(u().name ?? "");
                          setEditingName(true);
                        }}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors hover:bg-main/10 hover:text-main"
                      >
                        <Pencil class="size-3" />
                        <span>تعديل</span>
                      </button>
                    </Show>
                  </div>

                  <Show when={editingName()}>
                    <div class="mt-3 flex flex-col gap-2">
                      <input
                        type="text"
                        autofocus
                        value={nameValue()}
                        onInput={(e) => setNameValue(e.currentTarget.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveName();
                          if (e.key === "Escape") setEditingName(false);
                        }}
                        placeholder="اكتب اسمك الكامل"
                        class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark w-full rounded-xl border px-3 py-2.5 text-sm font-medium focus:border-main focus:outline-none"
                      />
                      <div class="flex gap-2">
                        <button
                          type="button"
                          onClick={saveName}
                          disabled={savingName()}
                          class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-main py-2 text-xs font-bold text-white shadow-sm disabled:opacity-50"
                        >
                          <Show when={savingName()}>
                            <LoaderCircle class="size-3.5 animate-spin" />
                          </Show>
                          <span>حفظ الاسم</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingName()}
                          onClick={() => setEditingName(false)}
                          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  </Show>
                </div>

                {/* صف الحساب (يُخفي البريد الداخلي الوهمي لحسابات تلجرام) */}
                <div class="flex items-center gap-3 p-4">
                  <span class="bg-chip-light dark:bg-chip-dark text-main flex size-9 shrink-0 items-center justify-center rounded-xl">
                    <Mail class="size-4" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                      الحساب
                    </p>
                    <p
                      class="text-ink-light dark:text-ink-dark truncate text-right text-sm font-bold"
                      dir={
                        !isSyntheticTgEmail(u().email) || tgUsername
                          ? "ltr"
                          : "rtl"
                      }
                    >
                      {accountLabel(u().email)}
                    </p>
                  </div>
                </div>

                {/* صف ربط وفك ربط تلجرام للطلاب القدامى */}
                <div class="p-4">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-3">
                      <span class="bg-chip-light dark:bg-chip-dark text-main flex size-9 shrink-0 items-center justify-center rounded-xl">
                        <Link2 class="size-4" />
                      </span>
                      <div class="min-w-0">
                        <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                          حساب تلجرام
                        </p>
                        <p class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                          {u().telegram_id ? "مرتبط بحسابك" : "غير مرتبط بعد"}
                        </p>
                      </div>
                    </div>

                    <Show
                      when={!u().telegram_id}
                      fallback={
                        <div class="flex shrink-0 items-center gap-1.5">
                          <span class="inline-flex items-center gap-1 rounded-xl bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                            <Check class="size-3.5" />
                            <span>مرتبط</span>
                          </span>
                          <Show when={!isSyntheticTgEmail(u().email)}>
                            <button
                              type="button"
                              disabled={unlinkingTelegram()}
                              onClick={() => setAskUnlink(true)}
                              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition-colors hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50 dark:hover:text-red-400"
                            >
                              <Show
                                when={unlinkingTelegram()}
                                fallback={<Unlink class="size-3" />}
                              >
                                <LoaderCircle class="size-3 animate-spin" />
                              </Show>
                              <span>فك</span>
                            </button>
                          </Show>
                        </div>
                      }
                    >
                      <Show
                        when={inTelegram || !isSyntheticTgEmail(u().email)}
                      >
                        <button
                          type="button"
                          disabled={linkingTelegram()}
                          onClick={handleLinkTelegram}
                          class="flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-sky-600 disabled:opacity-50"
                        >
                          <Show
                            when={linkingTelegram()}
                            fallback={<Link2 class="size-3" />}
                          >
                            <LoaderCircle class="size-3 animate-spin" />
                          </Show>
                          <span>ربط تلجرام</span>
                        </button>
                      </Show>
                    </Show>
                  </div>

                  <Show when={u().telegram_id && askUnlink()}>
                    <div class="mt-3 flex flex-col gap-2 rounded-2xl bg-red-500/10 p-3">
                      <p class="text-ink-light dark:text-ink-dark text-[11px] font-medium leading-relaxed">
                        بعد الفك لن يفتح البوت هذا الحساب، وقد يدخلك إلى حساب
                        تلجرام منفصل لا يحوي بيانات هذا الحساب.
                      </p>
                      <div class="flex gap-2">
                        <button
                          type="button"
                          onClick={handleUnlinkTelegram}
                          class="flex-1 rounded-xl bg-red-600 py-2 text-xs font-bold text-white"
                        >
                          فك الربط
                        </button>
                        <button
                          type="button"
                          onClick={() => setAskUnlink(false)}
                          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-4 py-2 text-xs font-bold"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  </Show>

                  <Show when={!u().telegram_id && (linkDeepLink() || linkStartParam())}>
                    <div class="border-line-light dark:border-line-dark bg-base-light dark:bg-base-dark mt-3 flex flex-col gap-2 rounded-2xl border p-3">
                      <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-medium leading-relaxed">
                        اضغط الزر بالأسفل لفتح التطبيق داخل تلجرام وربط هذا
                        الحساب تلقائياً (الرابط صالح لمدة 10 دقائق ولمرة واحدة).
                      </p>
                      <div class="flex gap-2">
                        <Show when={linkDeepLink()}>
                          <a
                            href={linkDeepLink()!}
                            target="_blank"
                            rel="noopener noreferrer"
                            class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-sky-600"
                          >
                            <ExternalLink class="size-3.5" />
                            <span>فتح في تلجرام للربط</span>
                          </a>
                        </Show>
                        <button
                          type="button"
                          onClick={copyLinkValue}
                          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-bold"
                        >
                          <Copy class="size-3.5" />
                          <span>نسخ</span>
                        </button>
                      </div>
                    </div>
                  </Show>
                </div>

                {/* صف السنة الدراسية */}
                <div class="p-4">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-3">
                      <span class="bg-chip-light dark:bg-chip-dark text-main flex size-9 shrink-0 items-center justify-center rounded-xl">
                        <Calendar class="size-4" />
                      </span>
                      <div class="min-w-0">
                        <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                          السنة الدراسية
                        </p>
                        <p class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                          {currentYearName()}
                        </p>
                      </div>
                    </div>
                    <Show when={!editingYear()}>
                      <button
                        type="button"
                        onClick={() => {
                          setYearValue(
                            u().year ?? localStorage.getItem("year") ?? "",
                          );
                          setEditingYear(true);
                        }}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors hover:bg-main/10 hover:text-main"
                      >
                        <Pencil class="size-3" />
                        <span>تعديل</span>
                      </button>
                    </Show>
                  </div>

                  <Show when={editingYear()}>
                    <div class="mt-3 flex flex-col gap-2.5">
                      <div class="bg-chip-light dark:bg-chip-dark grid grid-cols-4 gap-1 rounded-2xl p-1">
                        <For each={Object.entries(years)}>
                          {([key, data]) => {
                            const active = () => yearValue() === key;
                            return (
                              <button
                                type="button"
                                onClick={() => setYearValue(key)}
                                class={`rounded-xl px-2 py-2 text-xs font-bold transition-all ${
                                  active()
                                    ? "bg-main text-white shadow-sm"
                                    : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
                                }`}
                              >
                                {data.name}
                              </button>
                            );
                          }}
                        </For>
                      </div>

                      <Show when={willResetYearData()}>
                        <p class="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                          تغيير السنة سيحذف بيانات السنة القديمة المخزّنة محلياً
                          ويحمّل مواد السنة الجديدة.
                        </p>
                      </Show>

                      <div class="flex gap-2">
                        <button
                          type="button"
                          onClick={saveYear}
                          disabled={savingYear() || !yearValue()}
                          class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-main py-2 text-xs font-bold text-white shadow-sm disabled:opacity-50"
                        >
                          <Show when={savingYear()}>
                            <LoaderCircle class="size-3.5 animate-spin" />
                          </Show>
                          <span>حفظ السنة</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingYear()}
                          onClick={() => setEditingYear(false)}
                          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  </Show>
                </div>
              </section>

              {/* زر تسجيل الخروج */}
              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-bold text-red-600 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50 active:scale-[0.99] dark:text-red-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/30"
              >
                <LogOut class="size-4" />
                <span>تسجيل الخروج</span>
              </button>
            </>
          )}
        </Show>
      </div>

      {/* نافذة تأكيد تسجيل الخروج */}
      <Show when={confirmLogout()}>
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          dir="rtl"
          role="alertdialog"
          aria-modal="true"
          aria-label="تأكيد تسجيل الخروج"
          onClick={(e) => {
            if (e.target === e.currentTarget && !loggingOut()) {
              setConfirmLogout(false);
            }
          }}
        >
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-sm flex-col gap-4 rounded-3xl border p-5 shadow-xl">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-start gap-3">
                <span class="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/10 text-red-600 dark:bg-red-500/15 dark:text-red-400">
                  <LogOut class="size-5" />
                </span>
                <div>
                  <h2 class="text-ink-light dark:text-ink-dark text-sm font-black">
                    تسجيل الخروج من الحساب؟
                  </h2>
                  <p class="text-ink-muted-light dark:text-ink-muted-dark mt-1 text-xs leading-relaxed">
                    يمكنك تسجيل الدخول مجدداً في أي وقت لاسترجاع حسابك وإعداداتك.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loggingOut()}
                onClick={() => setConfirmLogout(false)}
                aria-label="إغلاق"
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-7 shrink-0 items-center justify-center rounded-full"
              >
                <X class="size-3.5" />
              </button>
            </div>

            <div class="flex gap-2">
              <button
                type="button"
                disabled={loggingOut()}
                onClick={handleLogout}
                class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500 py-2.5 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-50"
              >
                <Show when={loggingOut()}>
                  <LoaderCircle class="size-4 animate-spin" />
                </Show>
                <span>تأكيد الخروج</span>
              </button>
              <button
                type="button"
                disabled={loggingOut()}
                onClick={() => setConfirmLogout(false)}
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
