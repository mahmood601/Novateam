import { createSignal, For, Show } from "solid-js";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileText,
  Lightbulb,
  Maximize2,
  XCircle,
} from "@lucide/solid";
import ImageLightbox from "./ImageLightbox";

export default function QuizBox(props: any) {
  const [lightboxOpen, setLightboxOpen] = createSignal(false);

  const validOptions = () =>
    (props.question?.options ?? []).filter((opt: any) => Boolean(opt));

  return (
    <article
      dir="rtl"
      class="mt-3 rounded-2xl border border-line-light bg-surface-light p-4 shadow-sm sm:p-6 dark:border-line-dark dark:bg-surface-dark"
    >
      {/* Metadata Badges: Season / Year / Weak attempts */}
      <Show when={props.currentQuestion}>
        <div class="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          <Show when={props.yearName}>
            <span class="bg-secondary/15 text-secondary rounded-full px-2.5 py-0.5 font-bold">
              {props.yearName}
            </span>
          </Show>

          <Show when={props.seasonName}>
            <span class="bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark rounded-full px-2.5 py-0.5 font-semibold">
              {props.seasonName}
            </span>
          </Show>

          {/* <Show when={props.weakAttempts}>
            <span class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              <AlertTriangle class="h-3 w-3" />
              أخطأت {props.weakAttempts}{" "}
              {props.weakAttempts === 1 ? "مرة" : "مرات"}
            </span>
          </Show> */}
        </div>
      </Show>

      {/* Passage / Clinical Case */}
      <Show when={props.passage}>
        <details class="group mb-4 overflow-hidden rounded-xl border border-secondary/35 bg-secondary/10 dark:border-secondary/30 dark:bg-secondary/10">
          <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-bold text-secondary select-none">
            <span class="inline-flex items-center gap-1.5">
              <FileText class="h-3.5 w-3.5" />
              اضغط لقراءة النص / الحالة السريرية
            </span>
            <ChevronDown class="h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div class="border-t border-secondary/20 px-3.5 py-3 text-sm leading-relaxed text-ink-light dark:text-ink-soft-dark">
            <p dir="auto" class="whitespace-pre-wrap">
              {props.passage.content}
            </p>
          </div>
        </details>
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
          {props.currentQuestion?.question}
        </p>
      </div>

      {/* Question Image */}
      <Show when={props.currentQuestion?.image_url}>
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          class="group relative mb-4 w-full overflow-hidden rounded-xl border border-line-light bg-base-light transition hover:border-main dark:border-line-dark dark:bg-base-dark"
        >
          <img
            src={props.currentQuestion.image_url}
            alt="صورة السؤال"
            loading="lazy"
            decoding="async"
            class="max-h-56 w-full object-contain"
          />
          <span class="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm transition group-hover:bg-main">
            <Maximize2 class="h-3 w-3" />
            تكبير
          </span>
        </button>
      </Show>

      {/* Lightbox */}
      <Show when={lightboxOpen()}>
        <ImageLightbox
          src={props.currentQuestion.image_url}
          onClose={() => setLightboxOpen(false)}
        />
      </Show>

      {/* Options */}
      <ul
        class={`space-y-2.5 ${props.isDisabled ? "pointer-events-none" : ""}`}
      >
        <For each={validOptions()}>
          {(opt: string, i) => {
            const isCorrect = () => props.question?.correctIndex == i();
            const isSelected = () => props.selectedOption === i();
            const showAsCorrect = () => props.isDisabled && isCorrect();
            const showAsWrong = () =>
              props.isDisabled && isSelected() && !isCorrect();

            return (
              <li>
                <button
                  type="button"
                  onClick={() => props.onSelect(props.question, i(), opt)}
                  class={`flex w-full items-start gap-3 rounded-xl border-2 px-3.5 py-3 text-right transition-all duration-150 ${
                    showAsCorrect()
                      ? "border-true bg-true/12 text-ink-light font-semibold dark:bg-true/15 dark:text-ink-dark"
                      : showAsWrong()
                        ? "border-warn bg-warn/10 text-warn dark:bg-warn/15"
                        : "border-line-light bg-base-light/60 text-ink-light hover:border-main/50 hover:bg-main/5 active:scale-[0.99] dark:border-line-dark dark:bg-lighter-dark-1 dark:text-ink-soft-dark dark:hover:border-main/50"
                  }`}
                >
                  <span
                    class={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition ${
                      showAsCorrect()
                        ? "bg-true text-white"
                        : showAsWrong()
                          ? "bg-warn text-white"
                          : "border border-line-light bg-surface-light text-ink-soft-light dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark"
                    }`}
                  >
                    {i() + 1}
                  </span>

                  <span dir="auto" class="flex-1 text-sm leading-relaxed">
                    {opt}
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
      <Show when={props.isDisabled && props.explanation}>
        <div class="mt-4 flex items-start gap-2.5 rounded-xl border border-main/25 bg-main/5 p-3.5 text-sm leading-relaxed dark:border-main/30 dark:bg-main/10">
          <Lightbulb class="text-main mt-0.5 h-4.5 w-4.5 shrink-0" />
          <div class="flex-1">
            <p class="text-main mb-1 text-[11px] font-bold">التفسير</p>
            <p
              dir="auto"
              class="whitespace-pre-wrap text-ink-light dark:text-ink-soft-dark"
            >
              {props.explanation}
            </p>
          </div>
        </div>
      </Show>
    </article>
  );
}