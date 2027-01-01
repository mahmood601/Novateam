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
const VERTICAL_WINDOW_RADIUS = 10;
const DEFAULT_VERTICAL_SLIDE_HEIGHT = 360;
// How long scroll syncing is ignored during a programmatic smooth scroll.
const SMOOTH_SCROLL_LOCK_MS = 700;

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
  // Keyed by question id so a filter change can't reuse another card's height.
  const heightCache = new Map<string, number>();
  let advanceTimer: number | undefined;
  let scrollRaf: number | undefined;
  let scrollLockUntil = 0;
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

  // The DOM children are the slides, always in the current question order.
  const slideAt = (idx: number) =>
    containerEl?.children[idx] as HTMLElement | undefined;

  // Measure the rendered window once, just before it shifts (not every frame).
  const rememberWindowHeights = () => {
    if (isHorizontal()) return;
    const start = Math.max(0, lastReportedIdx - VERTICAL_WINDOW_RADIUS);
    const end = Math.min(
      props.questions.length - 1,
      lastReportedIdx + VERTICAL_WINDOW_RADIUS,
    );
    for (let i = start; i <= end; i++) {
      const el = slideAt(i);
      if (!el?.firstElementChild) continue;
      const h = el.offsetHeight;
      if (h > 80) heightCache.set(props.questions[i].$id, h);
    }
  };

  const reportIndex = (idx: number) => {
    const len = props.questions.length;
    if (len === 0) return;
    const clamped = Math.min(len - 1, Math.max(0, idx));
    if (clamped !== lastReportedIdx) {
      rememberWindowHeights();
      lastReportedIdx = clamped;
      props.onIndexChange(clamped);
    }
  };

  const scrollToIndex = (idx: number, smooth = true) => {
    const container = containerEl;
    const slide = slideAt(idx);
    if (!container || !slide) return;

    scrollLockUntil = smooth ? performance.now() + SMOOTH_SCROLL_LOCK_MS : 0;

    const behavior: ScrollBehavior = smooth ? "smooth" : "auto";
    if (isHorizontal()) {
      const cRect = container.getBoundingClientRect();
      const sRect = slide.getBoundingClientRect();
      const targetLeft = container.scrollLeft + (sRect.left - cRect.left);
      container.scrollTo({
        left: targetLeft,
        behavior,
      });
    } else {
      container.scrollTo({
        top: slide.offsetTop,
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

  // Horizontal mode: native dir="rtl" + flex-row with getBoundingClientRect()
  // so slide indexing and snapping behave identically on Chrome, Safari, Android, and Telegram WebView.
  const syncHorizontalIndex = () => {
    const container = containerEl;
    const len = props.questions.length;
    if (!container || len === 0) return;

    const cRect = container.getBoundingClientRect();
    const centerX = cRect.left + cRect.width / 2;
    const containerWidth = cRect.width || 1;

    const estimated = Math.max(
      0,
      Math.min(
        len - 1,
        Math.round(Math.abs(container.scrollLeft) / containerWidth),
      ),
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
      const slide = slideAt(i);
      if (!slide) continue;
      const sRect = slide.getBoundingClientRect();
      const slideCenterX = sRect.left + sRect.width / 2;
      const dist = Math.abs(slideCenterX - centerX);
      if (dist < bestDist) {
        bestDist = dist;
        closestIdx = i;
      }
    }

    reportIndex(closestIdx);
  };

  // Vertical mode: binary search on offsetTop keeps scrollbar drags and fast flicks
  // instant even with 1,000+ questions while avoiding layout thrash on every frame.
  const syncVerticalIndex = () => {
    const container = containerEl;
    const len = props.questions.length;
    if (!container || len === 0) return;

    if (container.scrollTop <= 2) {
      reportIndex(0);
      return;
    }

    const targetY = container.scrollTop + container.clientHeight * 0.25;
    let lo = 0;
    let hi = len - 1;
    let best = lastReportedIdx;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const slide = slideAt(mid);
      if (!slide) break;
      const top = slide.offsetTop;
      const bottom = top + slide.offsetHeight;

      if (targetY < top) {
        hi = mid - 1;
      } else if (targetY >= bottom) {
        lo = mid + 1;
      } else {
        best = mid;
        break;
      }
      best = mid;
    }

    reportIndex(best);
  };

  const handleScroll = () => {
    if (scrollRaf !== undefined) return;
    scrollRaf = window.requestAnimationFrame(() => {
      scrollRaf = undefined;
      // Intermediate frames would flip the index back to the previous card.
      if (performance.now() < scrollLockUntil) return;
      if (isHorizontal()) {
        syncHorizontalIndex();
      } else {
        syncVerticalIndex();
      }
    });
  };

  // The user taking over ends any programmatic scroll.
  const handleUserScrollStart = () => {
    scrollLockUntil = 0;
    cancelAutoAdvance();
  };

  // Restore exact active question when mounting or switching axis mode.
  onSettled(() => {
    lastReportedIdx = props.activeIndex;
    const raf = window.requestAnimationFrame(() => {
      if (props.activeIndex > 0) scrollToIndex(props.activeIndex, false);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      cancelAutoAdvance();
      if (scrollRaf !== undefined) window.cancelAnimationFrame(scrollRaf);
    };
  });

  // Keyboard shortcuts: arrows to navigate, 1-9 to select an option.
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

  // Keep the reported index in range when the list shrinks.
  createEffect(
    () => props.questions.length,
    (len) => {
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
    const radius = isHorizontal()
      ? HORIZONTAL_WINDOW_RADIUS
      : VERTICAL_WINDOW_RADIUS;
    return Math.abs(idx - props.activeIndex) <= radius;
  };

  const canGoPrev = () => props.activeIndex > 0;
  const canGoNext = () => props.activeIndex < props.questions.length - 1;

  return (
    <div class="relative flex h-full w-full flex-1 overflow-hidden">
      <div
        ref={containerEl}
        dir={isHorizontal() ? "rtl" : "ltr"}
        onScroll={handleScroll}
        onTouchStart={handleUserScrollStart}
        onPointerDown={handleUserScrollStart}
        onWheel={handleUserScrollStart}
        style={{ "-webkit-overflow-scrolling": "touch" }}
        class={{
          "relative flex h-full w-full overscroll-contain": true,
          "flex-row snap-x snap-mandatory overflow-x-auto overflow-y-hidden":
            isHorizontal(),
          "flex-col overflow-x-hidden overflow-y-auto":
            !isHorizontal(),
        }}
      >
        <For each={props.questions} keyed={(q) => q.$id}>
          {(q, i) => {
            const answered = () => props.answeredMap[q().$id];
            const isActive = () => i() === props.activeIndex;
            const rendered = () => shouldRenderCard(i());
            const eagerImage = () =>
              isHorizontal()
                ? Math.abs(i() - props.activeIndex) <= 1
                : Math.abs(i() - props.activeIndex) <= 2;

            return (
              <div
                style={
                  !isHorizontal() && !rendered()
                    ? {
                        "min-height": `${
                          heightCache.get(q().$id) ?? DEFAULT_VERTICAL_SLIDE_HEIGHT
                        }px`,
                      }
                    : undefined
                }
                class={{
                  "w-full flex-shrink-0 pt-2": true,
                  "min-h-fit pb-3": !isHorizontal(),
                  "h-full snap-start snap-always overflow-y-auto overscroll-y-contain px-0.5 pb-10":
                    isHorizontal(),
                }}
              >
                <Show when={rendered()}>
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
          class="border-line-light bg-surface-light/90 text-ink-light hover:border-main hover:text-main dark:border-line-dark dark:bg-surface-dark/90 dark:text-ink-dark fixed right-2.5 bottom-24 z-20 hidden h-9 w-9 items-center justify-center rounded-full border shadow-md backdrop-blur-sm transition-colors disabled:opacity-30 sm:flex md:top-1/2 md:right-[max(0.75rem,calc(50%-26rem))] md:bottom-auto md:-translate-y-1/2"
        >
          <ChevronRight class="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={!canGoNext()}
          aria-label="السؤال التالي"
          title="السؤال التالي (←)"
          class="border-line-light bg-surface-light/90 text-ink-light hover:border-main hover:text-main dark:border-line-dark dark:bg-surface-dark/90 dark:text-ink-dark fixed bottom-24 left-2.5 z-20 hidden h-9 w-9 items-center justify-center rounded-full border shadow-md backdrop-blur-sm transition-colors disabled:opacity-30 sm:flex md:top-1/2 md:bottom-auto md:left-[max(0.75rem,calc(50%-26rem))] md:-translate-y-1/2"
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
