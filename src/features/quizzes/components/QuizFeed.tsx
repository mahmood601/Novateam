import {
  createEffect,
  For,
  onCleanup,
  onSettled,
  Show,
  untrack,
} from "solid-js";
import { ChevronLeft, ChevronRight } from "@lucide/solid";
import QuizBox from "./QuizBox";
import {
  autoAdvance,
  quizDisplayMode,
  type QuizDisplayMode,
} from "../utils/quizDisplayMode";
import type { QuizAnswerEntry } from "../utils/quizStore";
import type { Passage, Question } from "../services/local/indexeddb";
import { hapticNotification } from "../../shared/lib/telegram";

const AUTO_ADVANCE_DELAY = 650;
const HORIZONTAL_WINDOW_RADIUS = 3;

export type QuizFeedProps = {
  questions: Question[];
  passageMap: Map<string, Passage>;
  /** season/year id → name, built once by the page */
  sectionNames: Map<number, string>;
  answeredMap: Record<string, QuizAnswerEntry>;
  activeIndex: number;
  onSelect: (q: Question, optIdx: number, content: string) => void;
  onIndexChange: (idx: number) => void;
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable ||
    Boolean(target.closest("[role='dialog']"))
  );
}

function FeedAxis(props: QuizFeedProps & { axis: QuizDisplayMode }) {
  let containerEl: HTMLDivElement | undefined;
  let slideEls: (HTMLDivElement | undefined)[] = [];
  let observer: IntersectionObserver | undefined;
  let advanceTimer: number | undefined;
  let scrollRaf: number | undefined;
  let lastReportedIdx = untrack(() => props.activeIndex);

  const isHorizontal = () => props.axis === "horizontal";

  const cancelAutoAdvance = () => {
    if (advanceTimer !== undefined) {
      window.clearTimeout(advanceTimer);
      advanceTimer = undefined;
    }
  };

  const passageFor = (q: Question) =>
    q.passage_id ? (props.passageMap.get(q.passage_id) ?? null) : null;

  const reportIndex = (idx: number) => {
    const len = props.questions.length;
    if (len === 0) return;
    const clamped = Math.min(len - 1, Math.max(0, idx));
    if (clamped !== lastReportedIdx) {
      lastReportedIdx = clamped;
      props.onIndexChange(clamped);
    }
  };

  const scrollToIndex = (idx: number, smooth = true) => {
    const container = containerEl;
    const slide = slideEls[idx];
    if (!container || !slide) return;

    const behavior: ScrollBehavior = smooth ? "smooth" : "auto";
    if (isHorizontal()) {
      container.scrollTo({
        left: slide.offsetLeft - container.offsetLeft,
        behavior,
      });
    } else {
      container.scrollTo({
        top: slide.offsetTop - container.offsetTop,
        behavior,
      });
    }
  };

  const goPrev = () => {
    cancelAutoAdvance();
    const target = props.activeIndex - 1;
    if (target >= 0) {
      reportIndex(target);
      scrollToIndex(target, true);
    }
  };

  const goNext = () => {
    cancelAutoAdvance();
    const target = props.activeIndex + 1;
    if (target < props.questions.length) {
      reportIndex(target);
      scrollToIndex(target, true);
    }
  };

  // Horizontal mode: O(1) scroll math finds the centered slide reliably
  // even across fast flicks and flex-row-reverse RTL layouts.
  const syncHorizontalIndex = () => {
    const container = containerEl;
    const len = props.questions.length;
    if (!container || len === 0) return;

    const containerWidth = container.clientWidth || 1;
    const containerLeft = container.offsetLeft;
    const center = container.scrollLeft + containerWidth / 2;

    // Estimate index in O(1) and inspect only a small window around both
    // the estimated slide and lastReportedIdx instead of measuring all slides.
    const estimated = Math.max(
      0,
      Math.min(len - 1, Math.round(Math.abs(container.scrollLeft) / containerWidth)),
    );
    const radius = 3;
    const candidates = new Set<number>();
    for (const anchor of [lastReportedIdx, estimated]) {
      const start = Math.max(0, anchor - radius);
      const end = Math.min(len - 1, anchor + radius);
      for (let i = start; i <= end; i++) candidates.add(i);
    }

    let closestIdx = lastReportedIdx;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const i of candidates) {
      const slide = slideEls[i];
      if (!slide) continue;
      const slideCenter = slide.offsetLeft - containerLeft + slide.offsetWidth / 2;
      const dist = Math.abs(slideCenter - center);
      if (dist < bestDist) {
        bestDist = dist;
        closestIdx = i;
      }
    }

    reportIndex(closestIdx);
  };

  const handleScroll = () => {
    if (!isHorizontal()) return;
    if (scrollRaf !== undefined) return;
    scrollRaf = window.requestAnimationFrame(() => {
      scrollRaf = undefined;
      syncHorizontalIndex();
    });
  };

  const setupVerticalObserver = () => {
    observer?.disconnect();
    observer = undefined;
    if (isHorizontal() || !containerEl) return;

    observer = new IntersectionObserver(
      (entries) => {
        let best: { idx: number; ratio: number } | null = null;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idx = Number((entry.target as HTMLElement).dataset.idx);
          if (!Number.isFinite(idx)) continue;
          if (!best || entry.intersectionRatio > best.ratio) {
            best = { idx, ratio: entry.intersectionRatio };
          }
        }
        if (best) reportIndex(best.idx);
      },
      {
        root: containerEl,
        // Slightly favor the upper half of the viewport for tall cards.
        rootMargin: "-12% 0px -35% 0px",
        threshold: [0.15, 0.35, 0.6],
      },
    );

    const len = props.questions.length;
    for (let i = 0; i < len; i++) {
      const el = slideEls[i];
      if (el) observer.observe(el);
    }
  };

  // Restore exact active question when mounting or switching axis mode.
  onSettled(() => {
    if (!isHorizontal()) setupVerticalObserver();
    lastReportedIdx = props.activeIndex;
    const raf = window.requestAnimationFrame(() => {
      if (props.activeIndex > 0) scrollToIndex(props.activeIndex, false);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      cancelAutoAdvance();
      if (scrollRaf !== undefined) window.cancelAnimationFrame(scrollRaf);
      observer?.disconnect();
    };
  });

  // Keyboard shortcuts: arrows to navigate, 1-5 to select an option.
  onSettled(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (isEditableTarget(e.target)) return;

      if (isHorizontal()) {
        // RTL: ArrowLeft goes forward (next), ArrowRight goes backward (prev).
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          goNext();
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          goPrev();
          return;
        }
      } else {
        if (e.key === "ArrowDown" || e.key === "j") {
          e.preventDefault();
          goNext();
          return;
        }
        if (e.key === "ArrowUp" || e.key === "k") {
          e.preventDefault();
          goPrev();
          return;
        }
      }

      if (e.key >= "1" && e.key <= "9") {
        const optIdx = Number(e.key) - 1;
        const q = props.questions[props.activeIndex];
        if (!q || props.answeredMap[q.$id]) return;
        const optText = q.options?.[optIdx];
        if (optText) {
          e.preventDefault();
          handleSelect(q, optIdx, optText, props.activeIndex);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Keep slideEls trimmed and re-attach vertical observer only when length changes.
  createEffect(
    () => props.questions.length,
    (len) => {
      slideEls.length = len;
      if (!isHorizontal()) setupVerticalObserver();
      if (len > 0 && lastReportedIdx >= len) {
        lastReportedIdx = len - 1;
      }
    },
    { defer: true },
  );

  // Sync scroll position if activeIndex changes externally (e.g. filter change or auto-scroll to last solved question).
  createEffect(
    () => props.activeIndex,
    (idx) => {
      if (idx === lastReportedIdx) return;
      lastReportedIdx = idx;
      cancelAutoAdvance();
      const raf = window.requestAnimationFrame(() => {
        scrollToIndex(idx, false);
      });
      return () => window.cancelAnimationFrame(raf);
    },
    { defer: true },
  );

  onCleanup(() => {
    cancelAutoAdvance();
    observer?.disconnect();
    if (scrollRaf !== undefined) window.cancelAnimationFrame(scrollRaf);
  });

  const handleSelect = (
    q: Question,
    optIdx: number,
    content: string,
    idx: number,
  ) => {
    cancelAutoAdvance();
    const isCorrect = Number(q.correctIndex) === optIdx;
    hapticNotification(isCorrect ? "success" : "error");
    props.onSelect(q, optIdx, content);

    if (autoAdvance() && idx < props.questions.length - 1) {
      advanceTimer = window.setTimeout(() => {
        advanceTimer = undefined;
        // Only auto-advance if the user is still on the question they answered.
        if (props.activeIndex === idx) {
          reportIndex(idx + 1);
          scrollToIndex(idx + 1, true);
        }
      }, AUTO_ADVANCE_DELAY);
    }
  };

  const shouldRenderCard = (idx: number) => {
    if (!isHorizontal()) return true;
    return Math.abs(idx - props.activeIndex) <= HORIZONTAL_WINDOW_RADIUS;
  };

  const canGoPrev = () => props.activeIndex > 0;
  const canGoNext = () => props.activeIndex < props.questions.length - 1;

  return (
    <div class="relative flex h-full w-full flex-1 overflow-hidden">
      <div
        ref={containerEl}
        dir="ltr"
        onScroll={handleScroll}
        onTouchStart={cancelAutoAdvance}
        onWheel={cancelAutoAdvance}
        class={{
          "flex h-full w-full overscroll-contain": true,
          "flex-row-reverse snap-x snap-mandatory overflow-x-auto overflow-y-hidden scroll-smooth":
            isHorizontal(),
          "flex-col snap-y snap-proximity overflow-y-auto overflow-x-hidden":
            !isHorizontal(),
        }}
      >
        <For each={props.questions} keyed={(q) => q.$id}>
          {(q, i) => {
            const answered = () => props.answeredMap[q().$id];
            const isActive = () => i() === props.activeIndex;
            const eagerImage = () =>
              isHorizontal()
                ? Math.abs(i() - props.activeIndex) <= 1
                : isActive();

            return (
              <div
                ref={(el) => {
                  slideEls[i()] = el;
                }}
                data-idx={i()}
                style={
                  !isHorizontal()
                    ? {
                        "content-visibility": "auto",
                        "contain-intrinsic-size": "auto 360px",
                      }
                    : undefined
                }
                class={{
                  "w-full flex-shrink-0 snap-start pt-2 pb-10": true,
                  "min-h-fit": !isHorizontal(),
                  "h-full overflow-y-auto overscroll-y-contain px-0.5":
                    isHorizontal(),
                }}
              >
                <Show when={shouldRenderCard(i())}>
                  <QuizBox
                    question={q()}
                    index={i()}
                    selectedOption={answered()?.selectedIndex ?? 7}
                    isDisabled={Boolean(answered())}
                    isActive={isActive()}
                    eagerImage={eagerImage()}
                    onSelect={(qq, optIdx, content) =>
                      handleSelect(qq, optIdx, content, i())
                    }
                    passage={passageFor(q())}
                    seasonName={
                      q().season_id
                        ? props.sectionNames.get(q().season_id!)
                        : undefined
                    }
                    yearName={
                      q().year_id
                        ? props.sectionNames.get(q().year_id!)
                        : undefined
                    }
                  />
                </Show>
              </div>
            );
          }}
        </For>
      </div>

      {/* Horizontal mode: floating RTL-aware navigation controls */}
      <Show when={isHorizontal() && props.questions.length > 1}>
        <button
          type="button"
          onClick={goPrev}
          disabled={!canGoPrev()}
          aria-label="السؤال السابق"
          title="السؤال السابق (→)"
          class="border-line-light bg-surface-light/90 text-ink-light hover:border-main hover:text-main dark:border-line-dark dark:bg-surface-dark/90 dark:text-ink-dark fixed right-2.5 bottom-24 z-20 hidden h-9 w-9 items-center justify-center rounded-full border shadow-md backdrop-blur-sm transition-colors disabled:opacity-30 sm:flex md:right-[max(0.75rem,calc(50%-26rem))] md:top-1/2 md:bottom-auto md:-translate-y-1/2"
        >
          <ChevronRight class="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={!canGoNext()}
          aria-label="السؤال التالي"
          title="السؤال التالي (←)"
          class="border-line-light bg-surface-light/90 text-ink-light hover:border-main hover:text-main dark:border-line-dark dark:bg-surface-dark/90 dark:text-ink-dark fixed left-2.5 bottom-24 z-20 hidden h-9 w-9 items-center justify-center rounded-full border shadow-md backdrop-blur-sm transition-colors disabled:opacity-30 sm:flex md:left-[max(0.75rem,calc(50%-26rem))] md:top-1/2 md:bottom-auto md:-translate-y-1/2"
        >
          <ChevronLeft class="h-5 w-5" />
        </button>
      </Show>
    </div>
  );
}

export default function QuizFeed(props: QuizFeedProps) {
  return (
    <div class="relative flex h-full flex-1 flex-col overflow-hidden">
      <Show
        when={quizDisplayMode() === "vertical"}
        fallback={<FeedAxis {...props} axis="horizontal" />}
      >
        <FeedAxis {...props} axis="vertical" />
      </Show>
    </div>
  );
}
