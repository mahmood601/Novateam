import { createMemo, createSignal, For, isPending, Show } from "solid-js";
import {
  BookOpen,
  Brain,
  Calendar,
  ChevronLeft,
  Inbox,
  LoaderCircle,
  Lock,
  Users,
  Wrench,
} from "@lucide/solid";
import { getSubjectsOfflineFirst } from "../../quizzes/services/local/indexeddb";
import { useUser } from "../../shared/context/user";

const YEARS = [
  { id: "second", name: "الثانية" },
  { id: "third", name: "الثالثة" },
  { id: "fourth", name: "الرابعة" },
  { id: "fifth", name: "الخامسة" },
];

export default function Dashboard() {
  const { can, canAny } = useUser();
  const [yearKey, setYearKey] = createSignal<string>("second");
  const subjects = createMemo(() => getSubjectsOfflineFirst(yearKey()));

  // Only subjects where I hold a quiz or lecture grant (super-admin sees all)
  const visible = () =>
    (subjects() ?? []).filter((s) => can("quiz", s.id) || can("lecture", s.id));

  const hasQuickActions = () =>
    canAny("quiz", "publish") ||
    canAny("subjects", "manage") ||
    canAny("admins", "manage");

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-5" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col overflow-hidden pt-22 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        {/* أزرار الوصول السريع */}
        <Show when={hasQuickActions()}>
          <div class="mb-4 flex shrink-0 justify-center gap-3">
            <Show when={canAny("quiz", "publish")}>
              <a
                href="/dashboard/classifier"
                aria-label="المصنّف"
                class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-w-22 flex-col items-center gap-1.5 rounded-3xl border px-3 py-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-md dark:hover:border-cyan-700"
              >
                <span class="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-500 text-white shadow-sm transition-transform group-hover:scale-105">
                  <Brain class="size-5" />
                </span>
                <span class="text-ink-soft-light dark:text-ink-soft-dark text-[11px] font-bold">
                  المصنّف
                </span>
              </a>
            </Show>

            <Show when={canAny("subjects", "manage")}>
              <a
                href="/dashboard/manage"
                aria-label="إدارة المواد"
                class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-w-22 flex-col items-center gap-1.5 rounded-3xl border px-3 py-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-md dark:hover:border-cyan-700"
              >
                <span class="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-500 text-white shadow-sm transition-transform group-hover:scale-105">
                  <Wrench class="size-5" />
                </span>
                <span class="text-ink-soft-light dark:text-ink-soft-dark text-[11px] font-bold">
                  المواد
                </span>
              </a>
            </Show>

            <Show when={canAny("admins", "manage")}>
              <a
                href="/dashboard/admins"
                aria-label="المشرفون"
                class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-w-22 flex-col items-center gap-1.5 rounded-3xl border px-3 py-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-fuchsia-300 hover:shadow-md dark:hover:border-fuchsia-700"
              >
                <span class="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-400 to-purple-500 text-white shadow-sm transition-transform group-hover:scale-105">
                  <Users class="size-5" />
                </span>
                <span class="text-ink-soft-light dark:text-ink-soft-dark text-[11px] font-bold">
                  المشرفون
                </span>
              </a>
            </Show>
          </div>
        </Show>

        {/* شريط اختيار السنة */}
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark mb-4 shrink-0 rounded-4xl border p-4 shadow-sm">
          <div class="text-ink-muted-light dark:text-ink-muted-dark mb-3 flex items-center gap-2 text-xs font-bold">
            <Calendar class="size-3.5 text-main" />
            <span>السنة الدراسية</span>
          </div>
          <div class="grid grid-cols-4 gap-1.5">
            <For each={YEARS}>
              {(y) => (
                <button
                  type="button"
                  onClick={() => setYearKey(y.id)}
                  class={`rounded-2xl px-2 py-2.5 text-xs font-bold transition-all ${
                    yearKey() === y.id
                      ? "bg-gradient-to-r from-cyan-400 to-blue-500 text-white shadow-md shadow-cyan-500/20"
                      : "bg-chip-light text-ink-soft-light hover:bg-darker-light-2 dark:bg-chip-dark dark:text-ink-soft-dark"
                  }`}
                >
                  {y.name}
                </button>
              )}
            </For>
          </div>
        </div>

        {/* بطاقة المواد */}
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-h-0 flex-1 flex-col overflow-hidden rounded-4xl border p-4 shadow-sm">
          <div class="mb-3 flex shrink-0 items-center justify-between">
            <div class="text-ink-muted-light dark:text-ink-muted-dark flex items-center gap-2 text-xs font-bold">
              <BookOpen class="size-3.5 text-main" />
              <span>المواد</span>
            </div>
            <Show when={!isPending(() => subjects()) && visible().length > 0}>
              <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums">
                {visible().length}
              </span>
            </Show>
          </div>

          <Show
            when={!isPending(() => subjects())}
            fallback={
              <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-10 text-sm">
                <LoaderCircle class="size-6 animate-spin text-cyan-500" />
                <span>جاري التحميل...</span>
              </div>
            }
          >
            <Show
              when={visible().length > 0}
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
              <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-2 pl-1">
                <For each={visible()}>
                  {(sub) => (
                    <a
                      href={`/dashboard/${sub.id}`}
                      class="group border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark flex items-center gap-3 rounded-2xl border p-3.5 text-right transition-all hover:border-cyan-200 hover:bg-cyan-50/70 hover:shadow-sm dark:hover:border-cyan-700 dark:hover:bg-cyan-900/20"
                    >
                      <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-fuchsia-500 text-sm font-black text-white shadow-sm">
                        {sub.name.charAt(0)}
                      </span>
                      <div class="min-w-0 flex-1">
                        <p class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                          {sub.name}
                        </p>
                        <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px]">
                          {sub.id}
                        </p>
                      </div>
                      <ChevronLeft class="size-4 shrink-0 text-slate-300 transition-transform group-hover:-translate-x-0.5 group-hover:text-cyan-500 dark:text-slate-600" />
                    </a>
                  )}
                </For>
              </div>
            </Show>
          </Show>
        </div>
      </div>
    </div>
  );
}
