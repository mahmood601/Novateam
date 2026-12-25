import { createMemo, createSignal, For, isPending, Show } from "solid-js";
import { useNavigate, useParams } from "@solidjs/router";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  PartyPopper,
  Target,
  XCircle,
} from "@lucide/solid";
import {
  db,
  getWeakQuestions,
  getSubjectStats,
  type Question,
} from "../services/local/indexeddb";
import LeftArrow from "../../shared/components/Icons/LeftArrow";
import Loading from "../../shared/components/Loading";
import RightArrow from "@/features/shared/components/Icons/RightArrow";

export default function WeakQuestionsPage() {
  const { subject } = useParams();
  const navigate = useNavigate();

  const weakQuestions = createMemo(() => getWeakQuestions(subject, 50));
  const stats = createMemo(() => getSubjectStats(subject));

  return (
    <div
      dir="rtl"
      class="bg-base-light dark:bg-main-dark text-ink-light dark:text-ink-dark min-h-screen min-h-dvh"
    >
      {/* Sticky Frosted Mobile-First Header */}
      <header class="sticky top-0 z-20 border-b border-line-light bg-surface-light/90 backdrop-blur-xl dark:border-line-dark dark:bg-base-dark/90">
        <div class="mx-auto flex max-w-3xl items-center justify-between gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2.5 sm:px-4 sm:py-3">
          <button
            type="button"
            onClick={() => history.back()}
            aria-label="رجوع"
            class="flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-xl text-ink-soft-light transition hover:bg-chip-light hover:text-ink-light active:scale-95 sm:h-9 sm:w-9 dark:text-ink-soft-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
          >
            <RightArrow />
          </button>

          <div class="flex min-w-0 items-center gap-2">
            <Target class="text-warn h-5 w-5 shrink-0" />
            <h1 class="truncate text-base font-bold sm:text-lg">
              الأسئلة الصعبة
            </h1>
            <Show when={weakQuestions()?.length}>
              <span class="bg-warn/12 text-warn rounded-full px-2 py-0.5 text-xs font-bold tabular-nums">
                {weakQuestions()!.length}
              </span>
            </Show>
          </div>

          <Show when={stats()} fallback={<div class="w-10 sm:w-9" />}>
            <span class="shrink-0 rounded-full bg-chip-light px-2.5 py-1 text-[11px] font-bold text-ink-soft-light tabular-nums dark:bg-chip-dark dark:text-ink-soft-dark">
              {stats()!.rate}%
            </span>
          </Show>
        </div>
      </header>

      {/* Main Content */}
      <main class="mx-auto max-w-3xl space-y-3 px-2.5 pt-3 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-4">
        <Show
          when={!isPending(() => weakQuestions())}
          fallback={<Loading />}
        >
          <Show
            when={(weakQuestions()?.length ?? 0) > 0}
            fallback={
              <div class="flex flex-col items-center justify-center gap-4 px-4 py-24 text-center">
                <div class="bg-true/12 text-true flex h-20 w-20 items-center justify-center rounded-3xl">
                  <PartyPopper class="h-10 w-10" />
                </div>
                <div class="space-y-1">
                  <h2 class="text-lg font-bold">ممتاز!</h2>
                  <p class="max-w-xs text-sm text-ink-soft-light dark:text-ink-soft-dark">
                    لا توجد أسئلة صعبة حالياً — استمر في المذاكرة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/${subject}`)}
                  class="bg-main mt-1 min-h-[44px] touch-manipulation rounded-full px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 active:scale-95"
                >
                  ابدأ اختباراً جديداً
                </button>
              </div>
            }
          >
            {/* Summary Banner */}
            <div class="border-warn/25 bg-warn/8 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3">
              <div class="flex items-center gap-2.5">
                <div class="bg-warn/15 text-warn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                  <Target class="h-4.5 w-4.5" />
                </div>
                <div>
                  <p class="text-sm font-bold text-ink-light dark:text-ink-dark">
                    {weakQuestions()!.length} سؤال يحتاج مراجعة
                  </p>
                  <p class="text-[11px] text-ink-soft-light dark:text-ink-soft-dark">
                    مرتبة من الأكثر خطأً إلى الأقل
                  </p>
                </div>
              </div>
            </div>

            <ul class="space-y-3">
              <For each={weakQuestions()!}>
                {(question) => <WeakQuestionCard question={question} />}
              </For>
            </ul>
          </Show>
        </Show>
      </main>
    </div>
  );
}

function WeakQuestionCard(props: { question: Question }) {
  const [expanded, setExpanded] = createSignal(false);
  const [attempts, setAttempts] = createSignal(0);

  db.answers.get(props.question.$id).then((a) => {
    if (a) setAttempts(a.attempts ?? 1);
  });

  const isCorrectOption = (idx: number) =>
    props.question.correctIndex?.toString().includes(idx.toString());

  return (
    <li class="overflow-hidden rounded-2xl border border-line-light bg-surface-light shadow-sm transition-shadow hover:shadow-md dark:border-line-dark dark:bg-surface-dark">
      {/* Header Tap Target */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        class="flex w-full touch-manipulation items-start justify-between gap-3 p-3.5 text-right transition hover:bg-base-light/50 sm:p-4 dark:hover:bg-lighter-dark-1/40"
      >
        <p
          dir="auto"
          class={`flex-1 text-[14px] leading-relaxed font-semibold sm:text-[15px] ${
            expanded() ? "" : "line-clamp-2"
          }`}
        >
          {props.question.question}
        </p>

        <div class="flex shrink-0 flex-col items-end gap-1.5">
          <span class="bg-warn/12 text-warn inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
            <XCircle class="h-3 w-3" />
            {attempts()}
          </span>
          <span class="inline-flex items-center gap-0.5 text-[10px] font-medium text-ink-muted-light dark:text-ink-muted-dark">
            {expanded() ? "إخفاء" : "الحل"}
            <Show
              when={expanded()}
              fallback={<ChevronDown class="h-3.5 w-3.5" />}
            >
              <ChevronUp class="h-3.5 w-3.5" />
            </Show>
          </span>
        </div>
      </button>

      {/* Expandable Answer Section */}
      <Show when={expanded()}>
        <div class="space-y-2 border-t border-line-light/70 p-3.5 sm:p-4 dark:border-line-dark/70">
          <For each={props.question.options}>
            {(option, idx) => (
              <Show when={option}>
                <div
                  class={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${
                    isCorrectOption(idx())
                      ? "border-true/40 bg-true/12 font-semibold text-ink-light dark:bg-true/15 dark:text-ink-dark"
                      : "border-line-light/70 bg-base-light text-ink-light dark:border-line-dark/70 dark:bg-lighter-dark-1 dark:text-ink-soft-dark"
                  }`}
                >
                  <span
                    class={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                      isCorrectOption(idx())
                        ? "bg-true text-white"
                        : "bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark"
                    }`}
                  >
                    {idx() + 1}
                  </span>
                  <span dir="auto" class="flex-1 leading-relaxed">
                    {option}
                  </span>
                  <Show when={isCorrectOption(idx())}>
                    <CheckCircle2 class="text-true mt-0.5 h-4 w-4 shrink-0" />
                  </Show>
                </div>
              </Show>
            )}
          </For>

          {/* Explanation */}
          <Show when={props.question.explanation}>
            <div class="mt-2.5 flex items-start gap-2 rounded-xl border border-secondary/35 bg-secondary/10 p-3 text-xs leading-relaxed text-ink-light dark:border-secondary/30 dark:text-ink-soft-dark">
              <Lightbulb class="text-secondary mt-0.5 h-4 w-4 shrink-0" />
              <p dir="auto" class="flex-1 whitespace-pre-wrap">
                {props.question.explanation}
              </p>
            </div>
          </Show>

          {/* Image */}
          <Show when={props.question.image_url}>
            <div class="mt-2.5 overflow-hidden rounded-xl border border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark">
              <img
                src={props.question.image_url!}
                alt="صورة السؤال"
                loading="lazy"
                class="max-h-52 w-full object-contain"
              />
            </div>
          </Show>
        </div>
      </Show>
    </li>
  );
}