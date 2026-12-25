import { Show } from "solid-js";
import {
  CheckCircle2,
  CheckCheck,
  Columns3,
  FastForward,
  RotateCcw,
  Rows3,
  Trash2,
} from "@lucide/solid";
import {
  autoAdvance,
  quizDisplayMode,
  setAutoAdvance,
  setQuizDisplayMode,
} from "../utils/quizDisplayMode";

export type QuizToolsSheetProps = {
  open: boolean;
  hasCurrentQuestion: boolean;
  onSolveCurrent: () => void;
  onResetCurrent: () => void;
  onSolveAll: () => void;
  onClearAll: () => void;
  onClose: () => void;
};

export default function QuizToolsSheet(props: QuizToolsSheetProps) {
  const action = (fn: () => void) => () => {
    fn();
    props.onClose();
  };

  return (
    <Show when={props.open}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="أدوات الحل"
        class="fixed inset-0 z-40 flex items-end justify-center bg-black/40 backdrop-blur-[2px]"
        onClick={props.onClose}
      >
        <div
          dir="rtl"
          class="dark:bg-lighter-dark-1 w-full max-w-md rounded-t-3xl bg-surface-light p-4 pb-6 shadow-2xl animate-[fadeIn_.15s_ease-out]"
          onClick={(e) => e.stopPropagation()}
        >
          <div class="mx-auto mb-3 h-1 w-10 rounded-full bg-line-light dark:bg-line-dark" />
          <p class="mb-3 text-sm font-bold text-ink-light dark:text-ink-dark">
            أدوات الحل والعرض
          </p>

          {/* Display Mode & Auto-Advance */}
          <p class="mb-1.5 text-[10px] font-bold tracking-wider text-ink-muted-light uppercase dark:text-ink-muted-dark">
            طريقة العرض
          </p>
          <div class="mb-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={quizDisplayMode() === "vertical"}
              onClick={() => setQuizDisplayMode("vertical")}
              class={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition-colors ${
                quizDisplayMode() === "vertical"
                  ? "border-main bg-main text-white shadow-sm"
                  : "border-line-light bg-base-light text-ink-soft-light hover:bg-chip-light dark:border-line-dark dark:bg-lighter-dark-2 dark:text-ink-soft-dark"
              }`}
            >
              <Rows3 class="h-4 w-4" />
              <span>عمودي</span>
            </button>
            <button
              type="button"
              aria-pressed={quizDisplayMode() === "horizontal"}
              onClick={() => setQuizDisplayMode("horizontal")}
              class={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition-colors ${
                quizDisplayMode() === "horizontal"
                  ? "border-main bg-main text-white shadow-sm"
                  : "border-line-light bg-base-light text-ink-soft-light hover:bg-chip-light dark:border-line-dark dark:bg-lighter-dark-2 dark:text-ink-soft-dark"
              }`}
            >
              <Columns3 class="h-4 w-4" />
              <span>أفقي (سلايد)</span>
            </button>
          </div>

          <button
            type="button"
            aria-pressed={autoAdvance()}
            onClick={() => setAutoAdvance(!autoAdvance())}
            class="mb-4 flex w-full items-center justify-between rounded-xl border border-line-light bg-base-light/70 px-3.5 py-2.5 text-xs font-bold text-ink-light transition-colors hover:bg-chip-light dark:border-line-dark dark:bg-lighter-dark-2 dark:text-ink-dark"
          >
            <span class="inline-flex items-center gap-2">
              <FastForward class="text-main h-4 w-4" />
              <span>الانتقال التلقائي بعد الإجابة</span>
            </span>
            <span
              class={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                autoAdvance() ? "bg-main" : "bg-line-light dark:bg-line-dark"
              }`}
            >
              <span
                class={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                  autoAdvance() ? "-translate-x-1" : "-translate-x-4.5"
                }`}
              />
            </span>
          </button>

          {/* Current Question */}
          <p class="mb-1.5 text-[10px] font-bold tracking-wider text-ink-muted-light uppercase dark:text-ink-muted-dark">
            السؤال الحالي
          </p>
          <div class="mb-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={!props.hasCurrentQuestion}
              onClick={action(props.onSolveCurrent)}
              class="bg-true/10 text-true flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition-colors hover:bg-true/15 disabled:opacity-40"
            >
              <CheckCircle2 class="h-4 w-4" />
              <span>حل هذا السؤال</span>
            </button>
            <button
              type="button"
              disabled={!props.hasCurrentQuestion}
              onClick={action(props.onResetCurrent)}
              class="dark:bg-lighter-dark-2 flex items-center justify-center gap-2 rounded-xl bg-chip-light py-2.5 text-sm font-bold text-ink-soft-light transition-colors hover:opacity-90 disabled:opacity-40 dark:text-ink-soft-dark"
            >
              <RotateCcw class="h-4 w-4" />
              <span>تصفير / إعادة الحل</span>
            </button>
          </div>

          {/* All Visible Questions */}
          <p class="mb-1.5 text-[10px] font-bold tracking-wider text-ink-muted-light uppercase dark:text-ink-muted-dark">
            كل الأسئلة الظاهرة حالياً
          </p>
          <div class="flex flex-col gap-2">
            <button
              type="button"
              onClick={action(props.onSolveAll)}
              class="bg-true/10 text-true flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition-colors hover:bg-true/15"
            >
              <CheckCheck class="h-4 w-4" />
              <span>حل الكل</span>
            </button>
            <button
              type="button"
              onClick={action(props.onClearAll)}
              class="text-warn flex items-center justify-center gap-2 rounded-xl bg-red-50 py-2.5 text-sm font-bold transition-colors hover:bg-red-100/70 dark:bg-red-900/20 dark:hover:bg-red-900/30"
            >
              <Trash2 class="h-4 w-4" />
              <span>إلغاء حل الكل</span>
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}
