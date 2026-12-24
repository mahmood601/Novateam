import { createMemo, createSignal, For, isPending, Show } from "solid-js";
import {
  BookOpen,
  Brain,
  ChevronLeft,
  Inbox,
  LoaderCircle,
  Lock,
  Search,
  Users,
  Wrench,
  X,
} from "@lucide/solid";
import { getSubjectsOfflineFirst } from "../../quizzes/services/local/indexeddb";
import { useUser } from "../../shared/context/user";

const YEARS = [
  { id: "second", name: "الثانية" },
  { id: "third", name: "الثالثة" },
  { id: "fourth", name: "الرابعة" },
  { id: "fifth", name: "الخامسة" },
] as const;

const DASHBOARD_YEAR_KEY = "dashboard_year";

function readInitialYear(userYear?: string | null): string {
  try {
    const saved = localStorage.getItem(DASHBOARD_YEAR_KEY);
    if (saved && YEARS.some((y) => y.id === saved)) return saved;
  } catch {
    /* storage blocked */
  }
  if (userYear && YEARS.some((y) => y.id === userYear)) return userYear;
  try {
    const fallback = localStorage.getItem("year");
    if (fallback && YEARS.some((y) => y.id === fallback)) return fallback;
  } catch {
    /* storage blocked */
  }
  return "second";
}

export default function Dashboard() {
  const { user, can, canAny } = useUser();
  const [yearKey, setYearKey] = createSignal<string>(
    readInitialYear(user()?.year),
  );
  const [query, setQuery] = createSignal<string>("");

  const subjects = createMemo(() => getSubjectsOfflineFirst(yearKey()));

  // Only subjects where I hold a quiz or lecture grant (super-admin sees all)
  const accessible = () =>
    (subjects() ?? []).filter((s) => can("quiz", s.id) || can("lecture", s.id));

  const visible = () => {
    const q = query().trim().toLowerCase();
    if (!q) return accessible();
    return accessible().filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q),
    );
  };

  const selectYear = (id: string) => {
    setYearKey(id);
    setQuery("");
    try {
      localStorage.setItem(DASHBOARD_YEAR_KEY, id);
    } catch {
      /* storage blocked */
    }
  };

  const quickActions = () =>
    [
      canAny("quiz", "publish")
        ? {
            href: "/dashboard/classifier",
            label: "المصنّف",
            icon: Brain,
            iconClass: "bg-main",
            hoverClass: "hover:border-main/50",
          }
        : null,
      canAny("subjects", "manage")
        ? {
            href: "/dashboard/manage",
            label: "إدارة المواد",
            icon: Wrench,
            iconClass: "from-teal-400 to-cyan-500",
            hoverClass: "hover:border-teal-300 dark:hover:border-teal-700",
          }
        : null,
      canAny("admins", "manage")
        ? {
            href: "/dashboard/admins",
            label: "المشرفون",
            icon: Users,
            iconClass: "from-fuchsia-400 to-purple-500",
            hoverClass: "hover:border-fuchsia-300 dark:hover:border-fuchsia-700",
          }
        : null,
    ].filter((a): a is NonNullable<typeof a> => a !== null);

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* البطاقة الرئيسية: اختيار السنة + البحث + قائمة المواد */}
        <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border p-4 shadow-sm">
          {/* رأس البطاقة */}
          <div class="mb-3 flex shrink-0 items-center justify-between">
            <div class="text-ink-light dark:text-ink-dark flex items-center gap-2 text-sm font-black">
              <BookOpen class="text-main size-4" />
              <h1>المواد الدراسية</h1>
            </div>
            <Show
              when={!isPending(() => subjects()) && accessible().length > 0}
            >
              <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums">
                {visible().length}
                <Show when={query().trim()}>
                  <span> / {accessible().length}</span>
                </Show>
              </span>
            </Show>
          </div>

          {/* مبدّل السنة المدمج (Segmented Control) */}
          <div
            role="tablist"
            aria-label="السنة الدراسية"
            class="bg-chip-light dark:bg-chip-dark mb-3 grid shrink-0 grid-cols-4 gap-1 rounded-2xl p-1"
          >
            <For each={YEARS}>
              {(y) => {
                const active = () => yearKey() === y.id;
                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active()}
                    onClick={() => selectYear(y.id)}
                    class={`rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                      active()
                        ? "bg-main text-white shadow-sm"
                        : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
                    }`}
                  >
                    {y.name}
                  </button>
                );
              }}
            </For>
          </div>

          {/* شريط بحث سريع عند وجود أكثر من 4 مواد */}
          <Show
            when={
              !isPending(() => subjects()) &&
              (accessible().length > 4 || query().trim().length > 0)
            }
          >
            <div class="relative mb-3 shrink-0">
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

          {/* قائمة المواد */}
          <Show
            when={!isPending(() => subjects())}
            fallback={
              <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-10 text-sm">
                <LoaderCircle class="size-6 animate-spin text-main" />
                <span>جاري التحميل...</span>
              </div>
            }
          >
            <Show
              when={accessible().length > 0}
              fallback={
                <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
                  <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                    <Show
                      when={(subjects() ?? []).length > 0}
                      fallback={<Inbox class="size-5 opacity-70" />}
                    >
                      <Lock class="size-5 opacity-70" />
                    </Show>
                  </div>
                  <p class="text-sm font-medium">
                    {(subjects() ?? []).length > 0
                      ? "لم تُمنح صلاحية على مواد هذه السنة بعد"
                      : "لا توجد مواد لهذه السنة"}
                  </p>
                </div>
              }
            >
              <Show
                when={visible().length > 0}
                fallback={
                  <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-8 text-center">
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
                <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-1 pl-0.5">
                  <For each={visible()}>
                    {(sub) => {
                      const canQuiz = () => can("quiz", sub.id);
                      const canLecture = () => can("lecture", sub.id);
                      return (
                        <a
                          href={`/dashboard/${sub.id}`}
                          class="group border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark flex items-center gap-3 rounded-2xl border p-3 text-right transition-all hover:border-main/50 hover:bg-main/5 hover:shadow-sm active:scale-[0.99] dark:hover:bg-main/10"
                        >
                          <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-main text-sm font-black text-white shadow-sm">
                            {sub.name.charAt(0)}
                          </span>
                          <div class="min-w-0 flex-1">
                            <p class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                              {sub.name}
                            </p>
                            <div class="mt-1 flex flex-wrap items-center gap-1.5">
                              <Show when={canQuiz()}>
                                <span class="rounded-md bg-main/10 px-1.5 py-0.5 text-[10px] font-bold text-main">
                                  أسئلة
                                </span>
                              </Show>
                              <Show when={canLecture()}>
                                <span class="rounded-md bg-fuchsia-500/10 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300">
                                  محاضرات
                                </span>
                              </Show>
                            </div>
                          </div>
                          <ChevronLeft class="size-4 shrink-0 text-slate-300 transition-transform group-hover:-translate-x-0.5 group-hover:text-main dark:text-slate-600" />
                        </a>
                      );
                    }}
                  </For>
                </div>
              </Show>
            </Show>
          </Show>
        </section>

        {/* شريط أدوات الإدارة السريعة في متناول الإبهام */}
        <Show when={quickActions().length > 0}>
          <nav
            aria-label="أدوات الإدارة"
            class="flex shrink-0 gap-2"
          >
            <For each={quickActions()}>
              {(action) => {
                const Icon = action.icon;
                return (
                  <a
                    href={action.href}
                    class={`group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 shadow-sm transition-all active:scale-[0.98] ${action.hoverClass}`}
                  >
                    <span
                      class={`flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm transition-transform group-hover:scale-105 ${action.iconClass}`}
                    >
                      <Icon class="size-4" />
                    </span>
                    <span class="text-ink-soft-light dark:text-ink-soft-dark truncate text-xs font-bold">
                      {action.label}
                    </span>
                  </a>
                );
              }}
            </For>
          </nav>
        </Show>
      </div>
    </div>
  );
}