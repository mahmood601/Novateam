import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  Show,
} from "solid-js";
import {
  BookOpen,
  Calendar,
  Inbox,
  LoaderCircle,
  Search,
  X,
} from "@lucide/solid";
import { getSubjectsOfflineFirst } from "../../quizzes/services/local/indexeddb";
import { checkSubjectForUpdates } from "../../quizzes/services/questionUpdates";
import Box from "../components/Box";

const YEARS = [
  { id: "second", name: "الثانية" },
  { id: "third", name: "الثالثة" },
  { id: "fourth", name: "الرابعة" },
  { id: "fifth", name: "الخامسة" },
] as const;

const readStoredYear = () => {
  try {
    return localStorage.getItem("year");
  } catch {
    return null;
  }
};

export default function SubjectsPage() {
  const [yearKey, setYearKey] = createSignal<string | null>(readStoredYear());
  const [query, setQuery] = createSignal("");

  // offline-first: IDB أولاً، Supabase في الخلفية
  const yearSubjects = createMemo(async () => {
    const year = yearKey();
    if (!year) return [];
    return getSubjectsOfflineFirst(year);
  });

  // تأجيل فحص تحديثات الأسئلة إلى وقت خمول المتصفح حتى لا ينافس الرسم الأولي وتحميل الأيقونات
  createEffect(
    () => yearSubjects(),
    (subjects) => {
      if (!subjects || subjects.length === 0) return;

      const runChecks = () => {
        for (const sub of subjects) {
          checkSubjectForUpdates(sub.id, sub.name);
        }
      };

      if ("requestIdleCallback" in window) {
        const idleId = window.requestIdleCallback(runChecks, { timeout: 3000 });
        return () => window.cancelIdleCallback(idleId);
      }

      const timer = window.setTimeout(runChecks, 1500);
      return () => window.clearTimeout(timer);
    },
  );

  const activeYearName = () =>
    YEARS.find((y) => y.id === yearKey())?.name ?? "";

  const filtered = () => {
    const list = yearSubjects() ?? [];
    const q = query().trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q),
    );
  };

  const chooseYear = (id: string) => {
    setYearKey(id);
    setQuery("");
    try {
      localStorage.setItem("year", id);
    } catch {
      /* storage blocked */
    }
  };

  return (
    <Show
      when={yearKey()}
      fallback={
        <div
          class="bg-base-light dark:bg-base-dark fixed inset-0 z-100 flex items-center justify-center px-5"
          dir="rtl"
        >
          <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-sm flex-col gap-5 rounded-3xl border p-6 text-center shadow-lg">
            <div class="flex flex-col items-center gap-2">
              <span class="flex size-14 items-center justify-center rounded-2xl bg-main text-white shadow-md">
                <Calendar class="size-6" />
              </span>
              <h1 class="text-ink-light dark:text-ink-dark text-xl font-black">
                اختر سنتك الدراسية
              </h1>
              <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs leading-relaxed">
                يمكنك تغيير السنة لاحقاً في أي وقت من صفحة الملف الشخصي
              </p>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <For each={YEARS}>
                {(year) => (
                  <button
                    type="button"
                    onClick={() => chooseYear(year.id)}
                    class="border-line-light dark:border-line-dark bg-base-light dark:bg-base-dark text-ink-light dark:text-ink-dark rounded-2xl border py-4 text-sm font-black shadow-sm transition-all hover:border-main/50 hover:bg-main/5 active:scale-[0.97] dark:hover:bg-main/10"
                  >
                    السنة {year.name}
                  </button>
                )}
              </For>
            </div>
          </section>
        </div>
      }
    >
      <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
        <div class="mx-auto flex h-full max-w-4xl flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
          {/* شريط الرأس: السنة الحالية + عدد المواد + البحث */}
          <header class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex shrink-0 flex-col gap-2.5 rounded-3xl border p-3.5 shadow-sm">
            <div class="flex items-center justify-between gap-2">
              <div class="flex min-w-0 items-center gap-2">
                <BookOpen class="text-main size-4 shrink-0" />
                <h1 class="text-ink-light dark:text-ink-dark truncate text-sm font-black">
                  مواد السنة {activeYearName()}
                </h1>
                <Show when={(yearSubjects()?.length ?? 0) > 0}>
                  <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
                    {filtered().length}
                    <Show when={query().trim()}>
                      <span> / {yearSubjects()!.length}</span>
                    </Show>
                  </span>
                </Show>
              </div>

              <a
                href="/profile"
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition-colors hover:bg-main/10 hover:text-main"
              >
                تغيير السنة
              </a>
            </div>

            <Show
              when={(yearSubjects()?.length ?? 0) > 4 || query().trim().length > 0}
            >
              <div class="relative">
                <Search class="text-ink-muted-light dark:text-ink-muted-dark pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2" />
                <input
                  type="search"
                  value={query()}
                  onInput={(e) => setQuery(e.currentTarget.value)}
                  placeholder="ابحث عن مادة..."
                  aria-label="ابحث عن مادة"
                  class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark placeholder:text-ink-muted-light dark:placeholder:text-ink-muted-dark w-full rounded-xl border py-2 pr-9 pl-8 text-xs font-medium transition-colors focus:border-main focus:outline-none"
                />
                <Show when={query().length > 0}>
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="مسح البحث"
                    class="text-ink-muted-light dark:text-ink-muted-dark hover:text-ink-light dark:hover:text-ink-dark absolute top-1/2 left-2.5 -translate-y-1/2 rounded-full p-0.5"
                  >
                    <X class="size-3.5" />
                  </button>
                </Show>
              </div>
            </Show>
          </header>

          {/* شبكة المواد */}
          <div class="min-h-0 flex-1 overflow-y-auto pb-2">
            <Loading
              on={yearKey()}
              fallback={
                <div class="text-ink-muted-light dark:text-ink-muted-dark flex h-full flex-col items-center justify-center gap-2.5 py-12 text-sm">
                  <LoaderCircle class="size-6 animate-spin text-main" />
                  <span>جاري تحميل المواد...</span>
                </div>
              }
            >
              <Show
                when={(yearSubjects()?.length ?? 0) > 0}
                fallback={
                  <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-3 rounded-3xl border py-12 text-center shadow-sm">
                    <span class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                      <Inbox class="size-5 opacity-70" />
                    </span>
                    <p class="text-sm font-medium">
                      لا توجد مواد مسجلة لهذه السنة حالياً
                    </p>
                  </div>
                }
              >
                <Show
                  when={filtered().length > 0}
                  fallback={
                    <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-2.5 rounded-3xl border py-10 text-center shadow-sm">
                      <Search class="size-5 opacity-60" />
                      <p class="text-xs font-medium">
                        لا توجد مادة مطابقة للبحث «{query().trim()}»
                      </p>
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-full px-3 py-1 text-[11px] font-bold hover:opacity-80"
                      >
                        مسح البحث
                      </button>
                    </div>
                  }
                >
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 p-3">
                    <For each={filtered()}>
                      {(subject) => (
                        <Box
                          subject={subject.id}
                          info={subject.name}
                          link={`/${subject.id}`}
                        />
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </Loading>
          </div>
        </div>
      </div>
    </Show>
  );
}
