import { Show, createEffect, createSignal } from "solid-js";
import { X } from "@lucide/solid";
import type { LectureTocEntry } from "../lib/lectureContentHtml";
import {
  computePosition,
  computeProgress,
  loadPosition,
  savePosition,
  targetScrollTop,
  type SavedPosition,
} from "../lib/lectureResume";

interface Props {
  subjectId: string;
  seasonId: number;
  entries: LectureTocEntry[];
}

const MIN_SAVE_SCROLL = 50; // don't record "I just opened it"
const MIN_JUMP = 200; // don't offer a resume that is basically here already

// Saves the last reading position and scroll percentage (debounced), and offers
// a "continue where you stopped" chip on open. While the chip is visible, live
// scroll saves are paused until the user either scrolls past the saved spot,
// dismisses the chip, or leaves the page after scrolling.
export default function LectureResumeBar(props: Props) {
  const [pending, setPending] = createSignal<SavedPosition | null>(null);
  const [label, setLabel] = createSignal("");

  createEffect(
    () => [props.subjectId, props.seasonId, props.entries] as const,
    ([subjectId, seasonId, entries]) => {
      setPending(null);
      const scroller = document.querySelector<HTMLElement>(".lecture-content");
      if (!scroller) return;

      const saved = loadPosition(subjectId, seasonId);
      if (saved && saved.id && entries.length > 0) {
        const target = targetScrollTop(scroller, saved);
        if (target !== null && target - scroller.scrollTop > MIN_JUMP) {
          setPending(saved);
          setLabel(entries.find((e) => e.id === saved.id)?.text ?? "");
        }
      }

      let timer: ReturnType<typeof setTimeout> | undefined;
      let userScrolled = false;

      const flush = (force = false) => {
        if (timer) clearTimeout(timer);
        timer = undefined;

        const isBlockedByChip = Boolean(pending()) && !force;
        if (isBlockedByChip || scroller.scrollTop < MIN_SAVE_SCROLL) return;

        const progress = computeProgress(scroller);
        const pos =
          entries.length > 0 ? computePosition(scroller, entries) : null;
        if (pos) {
          savePosition(subjectId, seasonId, { ...pos, progress });
        } else {
          // Even without h1/h2 headings, preserve scroll progress percentage.
          savePosition(subjectId, seasonId, {
            id: saved?.id ?? "",
            offset: saved?.offset ?? 0,
            progress,
          });
        }
      };

      const onScroll = () => {
        if (scroller.scrollTop >= MIN_SAVE_SCROLL) {
          userScrolled = true;
        }
        const p = pending();
        if (p) {
          // User scrolled past the saved spot on their own: drop the chip.
          const t = targetScrollTop(scroller, p);
          if (t === null || scroller.scrollTop >= t - 20) setPending(null);
          return;
        }
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => flush(false), 300);
      };

      const onHide = () => {
        if (document.visibilityState === "hidden") flush(userScrolled);
      };
      const onPageHide = () => flush(userScrolled);

      scroller.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("visibilitychange", onHide);
      window.addEventListener("pagehide", onPageHide);
      return () => {
        flush(userScrolled);
        scroller.removeEventListener("scroll", onScroll);
        document.removeEventListener("visibilitychange", onHide);
        window.removeEventListener("pagehide", onPageHide);
      };
    },
  );

  const resume = () => {
    const p = pending();
    const scroller = document.querySelector<HTMLElement>(".lecture-content");
    if (!p || !scroller) return;
    const t = targetScrollTop(scroller, p);
    setPending(null);
    if (t !== null) scroller.scrollTo({ top: t, behavior: "smooth" });
  };

  return (
    <Show when={pending()}>
      <div class="lecture-resume" dir="rtl" role="status">
        <button type="button" class="lecture-resume__go" onClick={resume}>
          <span class="lecture-resume__title">
            متابعة القراءة{label() ? `: ${label()}` : ""}
          </span>
        </button>
        <button
          type="button"
          class="lecture-resume__close"
          aria-label="إغلاق"
          onClick={() => setPending(null)}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </Show>
  );
}
