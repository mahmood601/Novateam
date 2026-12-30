import { createMemo, createSignal, For, Show } from "solid-js";
import {
  CheckCircle2,
  ChevronDown,
  FileText,
  Lightbulb,
  Maximize2,
  XCircle,
} from "@lucide/solid";
import type { Passage, Question } from "../services/local/indexeddb";
import ImageLightbox from "./ImageLightbox";
import { getQuizTagClass } from "../utils/tagColors";

export type QuizBoxProps = {
  question: Question;
  index: number;
  selectedOption: number;
  isDisabled: boolean;
  isActive?: boolean;
  eagerImage?: boolean;
  passage?: Passage | null;
  seasonName?: string;
  yearName?: string;
  onSelect: (question: Question, optIdx: number, content: string) => void;
};

export default function QuizBox(props: QuizBoxProps) {
  const [lightboxOpen, setLightboxOpen] = createSignal(false);

  const validOptions = createMemo(() => {
    const raw = props.question.options ?? [];
    const items: { index: number; text: string }[] = [];
    for (let idx = 0; idx < raw.length; idx++) {
      const text = raw[idx];
      if (text) items.push({ index: idx, text });
    }
    return items;
  });

  const hasMeta = () => Boolean(props.yearName || props.seasonName);

  return (
    <article
      dir="rtl"
      style={{ contain: "layout style" }}
      class={`mt-3 rounded-2xl border bg-surface-light p-4 shadow-sm transition-colors duration-150 sm:p-6 dark:bg-surface-dark ${
        props.isActive
          ? "border-main/25 dark:border-main/30"
          : "border-line-light dark:border-line-dark"
      }`}
    >
      {/* Metadata Badges: Year / Season */}
      <Show when={hasMeta()}>
        <div class="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          <Show when={props.yearName}>
            <span class={`rounded-full px-2.5 py-0.5 font-bold ${getQuizTagClass(props.yearName!, "year", props.question.year_id)}`}>
              <bdi dir="auto">{props.yearName}</bdi>
            </span>
          </Show>

          <Show when={props.seasonName}>
            <span class={`rounded-full px-2.5 py-0.5 font-semibold ${getQuizTagClass(props.seasonName!, "season", props.question.season_id)}`}>
              <bdi dir="auto">{props.seasonName}</bdi>
            </span>
          </Show>
        </div>
      </Show>

      {/* Passage / Clinical Case */}
      <Show when={props.passage}>
        {(passage) => (
          <details class="group mb-4 overflow-hidden rounded-xl border border-secondary/35 bg-secondary/10 dark:border-secondary/30 dark:bg-secondary/10">
            <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-bold text-secondary select-none">
              <span class="inline-flex items-center gap-1.5">
                <FileText class="h-3.5 w-3.5 shrink-0" />
                اضغط لقراءة النص / الحالة السريرية
              </span>
              <ChevronDown class="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <div class="border-t border-secondary/20 px-3.5 py-3 text-sm leading-relaxed text-ink-light dark:text-ink-soft-dark">
              <p dir="auto" class="whitespace-pre-wrap">
                {passage().content}
              </p>
            </div>
          </details>
        )}
      </Show>

      {/* Question Text */}
      <div class="mb-4 flex items-start gap-2.5">
        <span class="bg-main/10 text-main mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-lg px-1.5 text-xs font-bold tabular-nums">
          {props.index + 1}
        </span>
        <p
          dir="auto"
          class="flex-1 text-[15px] leading-relaxed font-bold text-ink-light sm:text-base dark:text-ink-dark"
        >
          {props.question.question}
        </p>
      </div>

      {/* Question Image */}
      <Show when={props.question.image_url}>
        {(imgUrl) => (
          <>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="تكبير صورة السؤال"
              class="group relative mb-4 w-full overflow-hidden rounded-xl border border-line-light bg-base-light transition-colors hover:border-main dark:border-line-dark dark:bg-base-dark"
            >
              <img
                src={imgUrl()}
                alt="صورة السؤال"
                loading={props.eagerImage ? "eager" : "lazy"}
                decoding="async"
                class="max-h-56 w-full object-contain"
              />
              <span class="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm transition-colors group-hover:bg-main">
                <Maximize2 class="h-3 w-3" />
                تكبير
              </span>
            </button>

            <Show when={lightboxOpen()}>
              <ImageLightbox
                src={imgUrl()}
                onClose={() => setLightboxOpen(false)}
              />
            </Show>
          </>
        )}
      </Show>

      {/* Options */}
      <ul
        role="group"
        aria-label={`خيارات السؤال ${props.index + 1}`}
        class={`space-y-2.5 ${props.isDisabled ? "pointer-events-none" : ""}`}
      >
        <For each={validOptions()} keyed={(opt) => opt.index}>
          {(opt) => {
            const isCorrect = () =>
              Number(props.question.correctIndex) === opt().index;
            const isSelected = () => props.selectedOption === opt().index;
            const showAsCorrect = () => props.isDisabled && isCorrect();
            const showAsWrong = () =>
              props.isDisabled && isSelected() && !isCorrect();

            return (
              <li>
                <button
                  type="button"
                  aria-pressed={isSelected()}
                  disabled={props.isDisabled}
                  onClick={() =>
                    props.onSelect(props.question, opt().index, opt().text)
                  }
                  class={`flex w-full items-start gap-3 rounded-xl border-2 px-3.5 py-3 text-right transition-colors duration-150 ${
                    showAsCorrect()
                      ? "border-true bg-true/12 text-ink-light font-semibold dark:bg-true/15 dark:text-ink-dark"
                      : showAsWrong()
                        ? "border-warn bg-warn/10 text-ink-light font-semibold dark:bg-warn/15 dark:text-ink-dark"
                        : "border-line-light bg-base-light/60 text-ink-light hover:border-main/50 hover:bg-main/5 active:scale-[0.995] dark:border-line-dark dark:bg-lighter-dark-1 dark:text-ink-soft-dark dark:hover:border-main/50"
                  }`}
                >
                  <span
                    class={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition-colors ${
                      showAsCorrect()
                        ? "bg-true text-white"
                        : showAsWrong()
                          ? "bg-warn text-white"
                          : "border border-line-light bg-surface-light text-ink-soft-light dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark"
                    }`}
                  >
                    {opt().index + 1}
                  </span>

                  <span dir="auto" class="flex-1 text-sm leading-relaxed">
                    {opt().text}
                  </span>

                  <Show when={showAsCorrect()}>
                    <CheckCircle2 class="text-true mt-0.5 h-5 w-5 shrink-0" />
                  </Show>
                  <Show when={showAsWrong()}>
                    <XCircle class="text-warn mt-0.5 h-5 w-5 shrink-0" />
                  </Show>
                </button>
              </li>
            );
          }}
        </For>
      </ul>

      {/* Explanation */}
      <Show when={props.isDisabled && props.question.explanation}>
        <div class="mt-4 flex items-start gap-2.5 rounded-xl border border-main/25 bg-main/5 p-3.5 text-sm leading-relaxed animate-[fadeIn_.2s_ease-out] dark:border-main/30 dark:bg-main/10">
          <Lightbulb class="text-main mt-0.5 h-4.5 w-4.5 shrink-0" />
          <div class="flex-1">
            <p class="text-main mb-1 text-[11px] font-bold">التفسير</p>
            <p
              dir="auto"
              class="whitespace-pre-wrap text-ink-light dark:text-ink-soft-dark"
            >
              {props.question.explanation}
            </p>
          </div>
        </div>
      </Show>
    </article>
  );
}