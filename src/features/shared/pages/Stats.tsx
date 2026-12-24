import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ClipboardCheck,
  Flame,
  Heart,
  Layers,
  LoaderCircle,
  RotateCcw,
  Target,
  Trophy,
} from "@lucide/solid";
import {
  getAnswers,
  getFavorites,
  getSubjectsOfflineFirst,
} from "../../quizzes/services/local/indexeddb";
import {
  calcStreak,
  countActiveDays,
} from "../../quizzes/services/local/streak";

// ─── Types ────────────────────────────────────────────────────────────────────

type SubjectStat = {
  id: string;
  name: string;
  total: number;
  correct: number;
  wrong: number;
  accuracy: number;
};

type SortMode = "total" | "best" | "weak";

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function buildStats() {
  const year = localStorage.getItem("year");
  if (!year) {
    return {
      subjectStats: [] as SubjectStat[],
      totalAnswered: 0,
      totalCorrect: 0,
      totalWrong: 0,
      overallAccuracy: 0,
      favoritesCount: 0,
      streak: calcStreak(),
      activeDays: countActiveDays(),
    };
  }

  const subjects = await getSubjectsOfflineFirst(year);
  const subjectIds = subjects.map((subject) => subject.id);

  const [allAnswers, allFavorites] = await Promise.all([
    Promise.all(subjectIds.map((id) => getAnswers(id))),
    getFavorites(),
  ]);

  const subjectStats: SubjectStat[] = subjectIds
    .map((id, i) => {
      const answers = allAnswers[i];
      const correct = answers.filter((a) => a.answer).length;
      const total = answers.length;
      return {
        id,
        name: subjects[i]?.name ?? id,
        total,
        correct,
        wrong: total - correct,
        accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
      };
    })
    .filter((s) => s.total > 0)
    .sort((a, b) => b.total - a.total);

  const totalAnswered = subjectStats.reduce((s, x) => s + x.total, 0);
  const totalCorrect = subjectStats.reduce((s, x) => s + x.correct, 0);
  const totalWrong = totalAnswered - totalCorrect;
  const overallAccuracy =
    totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  return {
    subjectStats,
    totalAnswered,
    totalCorrect,
    totalWrong,
    overallAccuracy,
    favoritesCount: allFavorites.length,
    streak: calcStreak(),
    activeDays: countActiveDays(),
  };
}

// ─── Ring Chart ───────────────────────────────────────────────────────────────

function RingChart(props: { value: number; size?: number }) {
  const size = props.size ?? 108;
  const r = (size - 16) / 2;
  const circ = 2 * Math.PI * r;
  const filled = (props.value / 100) * circ;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ transform: "rotate(-90deg)" }}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        stroke-width="10"
        class="text-darker-light-2 dark:text-lighter-dark-2"
        opacity="0.45"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--color-main)"
        stroke-width="10"
        stroke-linecap="round"
        stroke-dasharray={`${filled} ${circ}`}
        style={{
          transition: "stroke-dasharray 0.7s cubic-bezier(0.4,0,0.2,1)",
        }}
      />
    </svg>
  );
}

// ─── Mini Bar ─────────────────────────────────────────────────────────────────

function MiniBar(props: { correct: number; wrong: number }) {
  const total = () => props.correct + props.wrong;
  const correctPct = () => (total() > 0 ? (props.correct / total()) * 100 : 0);

  return (
    <div class="bg-chip-light dark:bg-chip-dark h-2 w-full overflow-hidden rounded-full">
      <div
        class="bg-true h-full rounded-full transition-all duration-700"
        style={{ width: `${correctPct()}%` }}
      />
    </div>
  );
}

// ─── Stat Tile ────────────────────────────────────────────────────────────────

function StatTile(props: {
  label: string;
  value: number;
  icon: any;
  tone: string;
}) {
  const Icon = props.icon;
  return (
    <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex items-center gap-3 rounded-2xl border p-3.5 shadow-sm">
      <span
        class={`flex size-10 shrink-0 items-center justify-center rounded-xl ${props.tone}`}
      >
        <Icon class="size-4.5" />
      </span>
      <div class="min-w-0">
        <p class="text-ink-light dark:text-ink-dark text-lg font-black leading-tight tabular-nums">
          {props.value}
        </p>
        <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px] font-bold">
          {props.label}
        </p>
      </div>
    </div>
  );
}

// ─── Subject Row ──────────────────────────────────────────────────────────────

function SubjectRow(props: { stat: SubjectStat; rank: number }) {
  const [open, setOpen] = createSignal(false);

  const accentColor = () => {
    if (props.stat.accuracy >= 80) return "text-true";
    if (props.stat.accuracy >= 50) return "text-amber-600 dark:text-amber-400";
    return "text-warn";
  };

  return (
    <div
      class={`bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 ${
        open() ? "border-main/50" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen(!open())}
        class="flex w-full items-center gap-3 p-3.5 text-right"
      >
        <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-black tabular-nums">
          {props.rank}
        </span>

        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <p class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
              {props.stat.name}
            </p>
            <span
              class={`shrink-0 text-xs font-black tabular-nums ${accentColor()}`}
            >
              {props.stat.accuracy}%
            </span>
          </div>
          <div class="mt-1.5 flex items-center gap-2">
            <div class="flex-1">
              <MiniBar correct={props.stat.correct} wrong={props.stat.wrong} />
            </div>
            <span class="text-ink-muted-light dark:text-ink-muted-dark shrink-0 text-[10px] font-bold tabular-nums">
              {props.stat.total} سؤال
            </span>
          </div>
        </div>

        <ChevronDown
          class={`text-ink-muted-light dark:text-ink-muted-dark size-4 shrink-0 transition-transform duration-200 ${
            open() ? "rotate-180" : ""
          }`}
        />
      </button>

      <Show when={open()}>
        <div class="border-line-light dark:border-line-dark flex flex-col gap-3 border-t px-3.5 pt-3 pb-3.5">
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="bg-base-light dark:bg-base-dark rounded-xl py-2">
              <p class="text-ink-light dark:text-ink-dark text-base font-black tabular-nums">
                {props.stat.total}
              </p>
              <p class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                المحلول
              </p>
            </div>
            <div class="bg-base-light dark:bg-base-dark rounded-xl py-2">
              <p class="text-true text-base font-black tabular-nums">
                {props.stat.correct}
              </p>
              <p class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                صحيحة
              </p>
            </div>
            <div class="bg-base-light dark:bg-base-dark rounded-xl py-2">
              <p class="text-warn text-base font-black tabular-nums">
                {props.stat.wrong}
              </p>
              <p class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                خاطئة
              </p>
            </div>
          </div>

          <div class="flex gap-2">
            <a
              href={`/${props.stat.id}`}
              class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-main/10 px-3 py-2 text-xs font-bold text-main transition-colors hover:bg-main/20"
            >
              <BookOpen class="size-3.5" />
              <span>عرض المادة</span>
            </a>
            <Show when={props.stat.wrong > 0}>
              <a
                href={`/${props.stat.id}/weak`}
                class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500/10 px-3 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-400"
              >
                <RotateCcw class="size-3.5" />
                <span>راجع أخطاءك</span>
              </a>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col items-center justify-center gap-3 rounded-3xl border px-6 py-14 text-center shadow-sm">
      <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark flex size-14 items-center justify-center rounded-2xl">
        <BarChart3 class="size-6 opacity-70" />
      </span>
      <p class="text-ink-light dark:text-ink-dark text-base font-black">
        لا توجد إحصائيات بعد
      </p>
      <p class="text-ink-muted-light dark:text-ink-muted-dark max-w-xs text-xs leading-relaxed">
        ابدأ بحل الأسئلة لتظهر نتائجك وتقدمك اليومي هنا.
      </p>
      <a
        href="/"
        class="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-main px-4 py-2 text-xs font-bold text-white shadow-sm transition-all active:scale-[0.97]"
      >
        <span>ابدأ التصفح</span>
        <ChevronLeft class="size-3.5" />
      </a>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StatsPage() {
  const data = createMemo(buildStats);
  const [sort, setSort] = createSignal<SortMode>("total");

  const sortedSubjects = (list: SubjectStat[]) => {
    const copy = [...list];
    if (sort() === "best") {
      return copy.sort((a, b) => b.accuracy - a.accuracy || b.total - a.total);
    }
    if (sort() === "weak") {
      return copy.sort((a, b) => a.accuracy - b.accuracy || b.wrong - a.wrong);
    }
    return copy.sort((a, b) => b.total - a.total);
  };

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* رأس الصفحة */}
        <header class="flex shrink-0 items-center justify-between px-1">
          <div class="flex items-center gap-2">
            <BarChart3 class="text-main size-5 shrink-0" />
            <h1 class="text-ink-light dark:text-ink-dark text-lg font-black">
              إحصائياتك
            </h1>
          </div>
          <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
            ملخص أدائك للسنة الحالية
          </p>
        </header>

        {/* المحتوى القابل للتمرير */}
        <div class="min-h-0 flex-1 overflow-y-auto pb-2">
          <Loading
            fallback={
              <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-2.5 py-20 text-sm">
                <LoaderCircle class="size-6 animate-spin text-main" />
                <span>جاري حساب الإحصائيات...</span>
              </div>
            }
          >
            <Show when={data()} keyed>
              {(stats) => (
                <Show when={stats.totalAnswered > 0} fallback={<EmptyState />}>
                  <div class="flex flex-col gap-3">
                    {/* بطاقة الدقة الإجمالية (Hero) */}
                    <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex items-center justify-between gap-4 rounded-3xl border p-4 shadow-sm">
                      <div class="min-w-0 flex-1">
                        <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs font-bold">
                          الدقة الإجمالية
                        </p>
                        <p class="text-ink-light dark:text-ink-dark mt-1 text-xl font-black tabular-nums">
                          {stats.totalCorrect}{" "}
                          <span class="text-ink-muted-light dark:text-ink-muted-dark text-sm font-bold">
                            من {stats.totalAnswered} إجابة
                          </span>
                        </p>
                        <div class="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                          <span class="bg-true/10 text-true rounded-lg px-2 py-0.5 tabular-nums">
                            {stats.totalCorrect} صحيحة
                          </span>
                          <span class="bg-warn/10 text-warn rounded-lg px-2 py-0.5 tabular-nums">
                            {stats.totalWrong} خاطئة
                          </span>
                        </div>
                      </div>

                      <div class="relative flex shrink-0 items-center justify-center">
                        <RingChart value={stats.overallAccuracy} size={104} />
                        <span class="text-ink-light dark:text-ink-dark absolute text-lg font-black tabular-nums">
                          {stats.overallAccuracy}%
                        </span>
                      </div>
                    </section>

                    {/* شبكة الملخص السريع */}
                    <section class="grid grid-cols-2 gap-2.5">
                      <StatTile
                        label="أسئلة محلولة"
                        value={stats.totalAnswered}
                        icon={ClipboardCheck}
                        tone="bg-main/10 text-main"
                      />
                      <StatTile
                        label="أيام متتالية"
                        value={stats.streak}
                        icon={Flame}
                        tone="bg-amber-500/10 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300"
                      />
                      <StatTile
                        label="أيام الدراسة"
                        value={stats.activeDays}
                        icon={CalendarDays}
                        tone="bg-teal-500/10 text-teal-600 dark:bg-teal-400/15 dark:text-teal-300"
                      />
                      <StatTile
                        label="في المفضلة"
                        value={stats.favoritesCount}
                        icon={Heart}
                        tone="bg-fuchsia-500/10 text-fuchsia-600 dark:bg-fuchsia-400/15 dark:text-fuchsia-300"
                      />
                    </section>

                    {/* أقوى مادة + تحتاج مراجعة */}
                    <Show when={stats.subjectStats.length > 0}>
                      {(() => {
                        const byAcc = [...stats.subjectStats].sort(
                          (a, b) => b.accuracy - a.accuracy,
                        );
                        const best = byAcc[0];
                        const weak = byAcc[byAcc.length - 1];
                        const showWeak =
                          stats.subjectStats.length > 1 &&
                          weak.accuracy < best.accuracy;
                        return (
                          <section
                            class={`grid gap-2.5 ${showWeak ? "grid-cols-2" : "grid-cols-1"}`}
                          >
                            <a
                              href={`/${best.id}`}
                              class="bg-true/10 border-true/20 flex flex-col gap-1 rounded-2xl border p-3.5 transition-opacity hover:opacity-90"
                            >
                              <div class="text-true flex items-center gap-1.5 text-[11px] font-bold">
                                <Trophy class="size-3.5" />
                                <span>أقوى مادة</span>
                              </div>
                              <p class="text-ink-light dark:text-ink-dark truncate text-xs font-black">
                                {best.name}
                              </p>
                              <p class="text-true text-base font-black tabular-nums">
                                {best.accuracy}%
                              </p>
                            </a>

                            <Show when={showWeak}>
                              <a
                                href={`/${weak.id}/weak`}
                                class="bg-warn/10 border-warn/20 flex flex-col gap-1 rounded-2xl border p-3.5 transition-opacity hover:opacity-90"
                              >
                                <div class="text-warn flex items-center gap-1.5 text-[11px] font-bold">
                                  <Target class="size-3.5" />
                                  <span>تحتاج مراجعة</span>
                                </div>
                                <p class="text-ink-light dark:text-ink-dark truncate text-xs font-black">
                                  {weak.name}
                                </p>
                                <p class="text-warn text-base font-black tabular-nums">
                                  {weak.accuracy}%
                                </p>
                              </a>
                            </Show>
                          </section>
                        );
                      })()}
                    </Show>

                    {/* تفصيل المواد + ترتيب سريع */}
                    <section class="flex flex-col gap-2.5 pt-1">
                      <div class="flex items-center justify-between gap-2 px-1">
                        <h2 class="text-ink-muted-light dark:text-ink-muted-dark flex items-center gap-1.5 text-xs font-bold">
                          <Layers class="text-main size-3.5" />
                          <span>أداء المواد ({stats.subjectStats.length})</span>
                        </h2>
                        <Show when={stats.subjectStats.length > 1}>
                          <div class="bg-chip-light dark:bg-chip-dark flex gap-0.5 rounded-xl p-0.5">
                            <For
                              each={[
                                { id: "total", label: "الأكثر حلاً" },
                                { id: "best", label: "الأعلى دقة" },
                                { id: "weak", label: "الأقل دقة" },
                              ] as const}
                            >
                              {(opt) => (
                                <button
                                  type="button"
                                  onClick={() => setSort(opt.id)}
                                  class={`rounded-lg px-2 py-1 text-[10px] font-bold whitespace-nowrap transition-all ${
                                    sort() === opt.id
                                      ? "bg-surface-light dark:bg-surface-dark text-ink-light dark:text-ink-dark shadow-sm"
                                      : "text-ink-muted-light dark:text-ink-muted-dark"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>

                      <For each={sortedSubjects(stats.subjectStats)}>
                        {(s, i) => <SubjectRow stat={s} rank={i() + 1} />}
                      </For>
                    </section>
                  </div>
                </Show>
              )}
            </Show>
          </Loading>
        </div>
      </div>
    </div>
  );
}
