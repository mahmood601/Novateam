import { createMemo, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  RotateCcw,
  Target,
  Trophy,
  XCircle,
} from "@lucide/solid";
import {
  getSubjectStats,
  getWeakQuestions,
} from "../services/local/indexeddb";
import { resetQuizState } from "../utils/quizStore";

export default function Result(props: {
  subject: string;
  section: string;
  answers: any[];
}) {
  const navigate = useNavigate();

  const stats = createMemo(() => {
    const correct = props.answers.filter((a) => a.answer).length;
    const total = props.answers.length;
    const rate = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { total, correct, wrong: total - correct, rate };
  });

  const allTimeStats = createMemo(() => getSubjectStats(props.subject));
  const weakQuestions = createMemo(() => getWeakQuestions(props.subject, 5));

  const rateAccent = () => {
    const r = stats().rate;
    if (r >= 80)
      return {
        text: "text-true",
        ring: "stroke-true",
        bg: "bg-true/10",
        label: "أداء ممتاز!",
      };
    if (r >= 60)
      return {
        text: "text-secondary",
        ring: "stroke-secondary",
        bg: "bg-secondary/10",
        label: "أداء جيد، واصل!",
      };
    return {
      text: "text-warn",
      ring: "stroke-warn",
      bg: "bg-warn/10",
      label: "يحتاج لمزيد من المراجعة",
    };
  };

  // SVG progress ring geometry
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = () =>
    circumference - (stats().rate / 100) * circumference;

  return (
    <div
      dir="rtl"
      class="bg-base-light dark:bg-main-dark text-ink-light dark:text-ink-dark min-h-screen min-h-dvh overflow-y-auto px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-8"
    >
      <div class="mx-auto max-w-md space-y-3.5 sm:space-y-4">
        {/* Session Score Card */}
        <section class="rounded-2xl border border-line-light bg-surface-light p-5 text-center shadow-sm sm:p-6 dark:border-line-dark dark:bg-surface-dark">
          <div class="mb-3 inline-flex items-center gap-1.5 rounded-full bg-main/10 px-3 py-1 text-xs font-bold text-main">
            <Trophy class="h-3.5 w-3.5" />
            <span>نتيجة الجلسة</span>
          </div>

          {/* Circular SVG Progress Ring */}
          <div class="relative mx-auto my-3 flex h-32 w-32 items-center justify-center">
            <svg class="h-full w-full -rotate-90" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke-width="10"
                class="stroke-darker-light-2 dark:stroke-lighter-dark-2"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke-width="10"
                stroke-linecap="round"
                stroke-dasharray={`${circumference}`}
                stroke-dashoffset={`${strokeOffset()}`}
                class={`${rateAccent().ring} transition-all duration-500 ease-out`}
              />
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center">
              <span
                class={`text-3xl font-black tabular-nums ${rateAccent().text}`}
              >
                {stats().rate}%
              </span>
            </div>
          </div>

          <p class={`mb-5 text-sm font-bold ${rateAccent().text}`}>
            {rateAccent().label}
          </p>

          {/* 3-Column KPI Grid */}
          <div class="grid grid-cols-3 gap-2.5 text-center">
            <div class="rounded-xl border border-line-light/70 bg-base-light p-3 dark:border-line-dark/70 dark:bg-lighter-dark-1">
              <p class="text-xl font-bold tabular-nums">{stats().total}</p>
              <p class="mt-0.5 text-[11px] font-medium text-ink-muted-light dark:text-ink-muted-dark">
                إجمالي
              </p>
            </div>
            <div class="border-true/25 bg-true/10 rounded-xl border p-3">
              <p class="text-true flex items-center justify-center gap-1 text-xl font-bold tabular-nums">
                {stats().correct}
              </p>
              <p class="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-ink-soft-light dark:text-ink-soft-dark">
                <CheckCircle2 class="text-true h-3 w-3" />
                صحيح
              </p>
            </div>
            <div class="border-warn/25 bg-warn/10 rounded-xl border p-3">
              <p class="text-warn text-xl font-bold tabular-nums">
                {stats().wrong}
              </p>
              <p class="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-ink-soft-light dark:text-ink-soft-dark">
                <XCircle class="text-warn h-3 w-3" />
                خطأ
              </p>
            </div>
          </div>
        </section>

        {/* All-time Subject Stats */}
        <Show when={allTimeStats()}>
          <section class="rounded-2xl border border-line-light bg-surface-light p-4 shadow-sm sm:p-5 dark:border-line-dark dark:bg-surface-dark">
            <div class="mb-3 flex items-center justify-between gap-2">
              <h3 class="flex items-center gap-2 text-sm font-bold">
                <BarChart3 class="text-main h-4 w-4" />
                <span>إجمالي المادة</span>
              </h3>
              <span class="text-main text-sm font-bold tabular-nums">
                {allTimeStats()!.rate}%
              </span>
            </div>
            <div class="bg-darker-light-2 dark:bg-lighter-dark-2 h-2 w-full overflow-hidden rounded-full">
              <div
                class="bg-main h-full rounded-full transition-all duration-500 ease-out"
                style={{ width: `${allTimeStats()!.rate}%` }}
              />
            </div>
            <p class="mt-2 text-xs text-ink-muted-light dark:text-ink-muted-dark">
              {allTimeStats()!.correct} إجابة صحيحة من أصل{" "}
              {allTimeStats()!.total} سؤال مجاب
            </p>
          </section>
        </Show>

        {/* Weak Questions Preview */}
        <Show when={weakQuestions() && weakQuestions()!.length > 0}>
          <section class="rounded-2xl border border-line-light bg-surface-light p-4 shadow-sm sm:p-5 dark:border-line-dark dark:bg-surface-dark">
            <h3 class="mb-3 flex items-center gap-2 text-sm font-bold">
              <Target class="text-warn h-4 w-4" />
              <span>أسئلة تحتاج مراجعة</span>
            </h3>
            <div class="space-y-2">
              <For each={weakQuestions()!}>
                {(q) => (
                  <div class="border-warn/20 bg-warn/8 rounded-xl border p-3 text-xs leading-relaxed">
                    <p class="line-clamp-2 text-ink-light dark:text-ink-soft-dark">
                      {q.question}
                    </p>
                  </div>
                )}
              </For>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/${props.subject}/weak`)}
              class="mt-3 flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-main/30 bg-main/8 text-xs font-bold text-main transition hover:bg-main/15 active:scale-[0.98]"
            >
              <span>راجع كل الأسئلة الصعبة</span>
              <ArrowLeft class="h-3.5 w-3.5" />
            </button>
          </section>
        </Show>

        {/* Action Buttons */}
        <div class="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => {
              resetQuizState();
              navigate(`/${props.subject}/${props.section}`, { replace: true });
            }}
            class="bg-main flex min-h-[48px] w-full touch-manipulation items-center justify-center gap-2 rounded-xl text-sm font-bold text-white shadow-sm transition hover:opacity-90 active:scale-[0.98]"
          >
            <RotateCcw class="h-4 w-4" />
            <span>إعادة الاختبار</span>
          </button>
          <button
            type="button"
            onClick={() => history.back()}
            class="flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-line-light bg-surface-light text-sm font-semibold text-ink-soft-light transition hover:bg-chip-light active:scale-[0.98] dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark dark:hover:bg-chip-dark"
          >
            <ArrowRight class="h-4 w-4" />
            <span>العودة للمادة</span>
          </button>
        </div>
      </div>
    </div>
  );
}
