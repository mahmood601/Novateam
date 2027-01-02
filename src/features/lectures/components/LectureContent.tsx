import {
  createEffect,
  createMemo,
  createSignal,
  Loading,
  Show,
} from "solid-js";
import type { JSONContent } from "@tiptap/core";
import {
  getLectureContentCached,
  hasFreshHtml,
  saveLectureHtml,
} from "../services/local/indexeddb/lectures";
import {
  jsonToLectureHtml,
  annotateHeadingsWithIds,
  type LectureTocEntry,
} from "../lib/lectureContentHtml";
import { cacheLectureImages } from "../services/imageCache";
import { applyDarkColorsDom } from "@/features/editor/lib/darkColors";
import { highlightInLecture } from "../lib/lectureHighlight";
import LectureRender from "../../shared/components/LectureRender/LectureRender";
import LectureNotes from "./LectureNotes";
import { sanitizeHtml } from "@/features/shared/lib/sanitizeHtml";
import type { CachedLectureContent } from "../types/cached-lecture";

type SummaryMode = "full" | "compact" | "balanced";
type SummaryStats = { kept: number; total: number; nonHeadingKept: number };

const EMPHASIS_SELECTOR =
  'mark, strong, b, span[style*="background"], span[style*="background-color"], span[data-color]';

function getHeadingLevel(el: Element): number {
  const m = el.tagName.match(/^H([1-6])$/i);
  return m ? Number(m[1]) : 0;
}

function isAlwaysCompactBlock(el: Element): boolean {
  if (el.tagName === "TABLE" || el.tagName === "BLOCKQUOTE") return true;
  if (el.classList.contains("tableWrapper")) return true;
  if (
    el.classList.contains("nova-summary") ||
    el.classList.contains("nova-note") ||
    el.classList.contains("nova-compare")
  ) {
    return true;
  }
  if (el.tagName !== "P" && el.querySelector("table")) return true;
  return false;
}

function isBalancedExtraBlock(el: Element): boolean {
  if (
    el.classList.contains("nova-cards") ||
    el.classList.contains("nova-box") ||
    el.classList.contains("nova-steps") ||
    el.classList.contains("nova-chips") ||
    el.classList.contains("nova-diagram") ||
    el.getAttribute("data-type") === "diagram" ||
    el.getAttribute("data-type") === "mermaid"
  ) {
    return true;
  }
  if (el.tagName === "P" && el.querySelector(EMPHASIS_SELECTOR)) return true;
  return false;
}

function applyAutoSummary(rootEl: HTMLElement, mode: SummaryMode): SummaryStats {
  const contentRoot =
    (rootEl.querySelector(":scope > .nova-tiptap-content") as HTMLElement | null) ??
    rootEl;
  const children = Array.from(contentRoot.children);

  // Clear previous summary annotations
  for (const prev of contentRoot.querySelectorAll("[data-summary-state]")) {
    prev.removeAttribute("data-summary-state");
  }
  for (const prev of contentRoot.querySelectorAll("[data-summary-li]")) {
    prev.removeAttribute("data-summary-li");
  }

  if (mode === "full") {
    rootEl.removeAttribute("data-summary-mode");
    return { kept: children.length, total: children.length, nonHeadingKept: children.length };
  }

  rootEl.setAttribute("data-summary-mode", mode);

  const keepFlags = new Array<boolean>(children.length).fill(false);
  const headingLevels = children.map(getHeadingLevel);
  let nonHeadingKept = 0;

  children.forEach((child, idx) => {
    const level = headingLevels[idx];
    if (level > 0) return;

    let keep = isAlwaysCompactBlock(child);

    if (!keep && mode === "balanced") {
      if (child.tagName === "UL" || child.tagName === "OL") {
        const items = Array.from(child.children).filter((c) => c.tagName === "LI");
        let keptAnyLi = false;
        for (const li of items) {
          if (li.querySelector(EMPHASIS_SELECTOR)) {
            li.setAttribute("data-summary-li", "keep");
            keptAnyLi = true;
          } else {
            li.setAttribute("data-summary-li", "hide");
          }
        }
        keep = keptAnyLi;
      } else {
        keep = isBalancedExtraBlock(child);
      }
    }

    keepFlags[idx] = keep;
    if (keep) nonHeadingKept += 1;
  });

  // Reverse pass: keep headings only when they have at least one kept block beneath them (always keep H1)
  for (let i = 0; i < children.length; i++) {
    const level = headingLevels[i];
    if (level === 0) continue;
    if (level === 1) {
      keepFlags[i] = true;
      continue;
    }
    let hasKeptDescendant = false;
    for (let j = i + 1; j < children.length; j++) {
      const nextLevel = headingLevels[j];
      if (nextLevel > 0 && nextLevel <= level) break;
      if (nextLevel === 0 && keepFlags[j]) {
        hasKeptDescendant = true;
        break;
      }
    }
    keepFlags[i] = hasKeptDescendant;
  }

  let kept = 0;
  children.forEach((child, idx) => {
    if (keepFlags[idx]) {
      child.setAttribute("data-summary-state", "keep");
      kept += 1;
    } else {
      child.setAttribute("data-summary-state", "hide");
    }
  });

  return { kept, total: children.length, nonHeadingKept };
}

interface Props {
  subjectId: string;
  seasonId: number;
  onToc?: (toc: LectureTocEntry[]) => void;
  // Set when arriving from a search result — the exact text to jump to
  // and highlight once the content is rendered. Left undefined for a
  // normal (non-search) visit.
  highlightQuery?: string;
}

function LectureSkeleton() {
  return (
    <div
      class="flex flex-col gap-5 py-6 animate-pulse"
      role="status"
      aria-label="جاري تحميل المحاضرة"
    >
      <div class="h-8 w-3/4 rounded-lg bg-current opacity-10" />
      <div class="flex flex-col gap-2.5">
        <div class="h-4 w-full rounded bg-current opacity-10" />
        <div class="h-4 w-11/12 rounded bg-current opacity-10" />
        <div class="h-4 w-4/5 rounded bg-current opacity-10" />
      </div>
      <div class="h-24 w-full rounded-xl bg-current opacity-10" />
      <div class="h-6 w-2/5 rounded-lg bg-current opacity-10 mt-2" />
      <div class="flex flex-col gap-2.5">
        <div class="h-4 w-full rounded bg-current opacity-10" />
        <div class="h-4 w-10/12 rounded bg-current opacity-10" />
        <div class="h-4 w-5/6 rounded bg-current opacity-10" />
        <div class="h-4 w-2/3 rounded bg-current opacity-10" />
      </div>
    </div>
  );
}

export default function LectureContent(props: Props) {
  const [containerEl, setContainerEl] = createSignal<
    HTMLDivElement | undefined
  >();
  // يزيد كل ما أُعيد حقن الـHTML، ليعرف مكوّن الملاحظات أنه لازم يعيد قراءة الفقرات.
  const [renderTick, setRenderTick] = createSignal(0);
  const [summaryMode, setSummaryMode] = createSignal<SummaryMode>("full");
  const [summaryStats, setSummaryStats] = createSignal<SummaryStats>({
    kept: 0,
    total: 0,
    nonHeadingKept: 0,
  });

  // المصدر التفاعلي: [subjectId, seasonId] — أي تغيير فيهم (تبديل محاضرة
  // من الـSidebar بدون remount كامل للصفحة) بيعيد الجلب تلقائياً.
  const [recordOverride, setRecordOverride] = createSignal<
    CachedLectureContent | null | undefined
  >();
  const recordMemo = createMemo(() =>
    getLectureContentCached(props.subjectId, props.seasonId, setRecordOverride),
  );
  const record = () => {
    const updated = recordOverride();
    return updated === undefined ? recordMemo() : updated;
  };

  const notFound = () => !record();

  // The reading HTML. Normally it comes straight from the local cache
  // (no Tiptap at all). Only when this device has never built it — or the
  // lecture changed — is it built once, off a visible "building" state, and
  // stored for every later open.
  const [html, setHtml] = createSignal("");
  const [building, setBuilding] = createSignal(false);
  const [buildError, setBuildError] = createSignal(false);
  const [retry, setRetry] = createSignal(0);
  let buildRun = 0;

  // Switching lecture: forget the old HTML immediately.
  createEffect(
    () => [props.subjectId, props.seasonId] as const,
    () => {
      setHtml("");
      setRecordOverride(undefined);
    },
    { defer: true },
  );

  // Tracks the record itself (identity changes on a lecture switch and on a
  // real server update, but NOT on an unchanged background revalidation).
  createEffect(
    () => [record(), retry()] as const,
    ([rec]) => {
      if (rec === undefined) return; // still loading
      const run = ++buildRun;
      setBuildError(false);

      if (!rec) {
        setBuilding(false);
        setHtml("");
        return;
      }
      if (hasFreshHtml(rec)) {
        setBuilding(false);
        setHtml(rec.html!);
        return;
      }

      // Drop the previous lecture's HTML so it can never flash in the
      // new container while this one is being built.
      setHtml("");
      setBuilding(true);
      jsonToLectureHtml((rec.content as JSONContent | null) ?? null)
        .then((built) => {
          if (run !== buildRun) return; // a newer lecture/version took over
          setHtml(built);
          setBuilding(false);
          void saveLectureHtml(rec, built);
        })
        .catch(() => {
          if (run !== buildRun) return;
          setBuilding(false);
          setBuildError(true);
        });
    },
  );

  // حقن الـHTML يدوياً (بدل خاصية innerHTML التفاعلية بسولد) عشان نضمن إن
  // توليد id العناوين وكاش الصور يصير فوراً بعد الحقن الفعلي، بدون سباق
  // توقيت بين effect منفصل جوا LectureRender وeffect هون.
  createEffect(
    () => {
      const el = containerEl();
      const rendered = html();
      if (!el) return null;
      if (!rendered && (building() || buildError())) return null;
      return { el, rendered };
    },
    (data) => {
      if (!data) return;

      const { el, rendered } = data;
      let cancelled = false;

      el.innerHTML = sanitizeHtml(rendered);
      applyDarkColorsDom(el);

      const toc = annotateHeadingsWithIds(el);
      props.onToc?.(toc);

      void cacheLectureImages(el);
      if (el.querySelector('[data-type="diagram"], [data-type="mermaid"]')) {
        void import("@/features/editor/lib/diagram-renderer").then((m) => {
          if (!cancelled && el.isConnected) {
            return m.renderAllDiagramsInContainer(el);
          }
        });
      }

      setRenderTick((t) => t + 1);

      return () => {
        cancelled = true;
      };
    },
  );

  createEffect(
    () => ({
      el: containerEl(),
      mode: summaryMode(),
      tick: renderTick(),
    }),
    ({ el, mode }) => {
      if (!el) return;
      const stats = applyAutoSummary(el, mode);
      setSummaryStats(stats);
    },
  );

  createEffect(
    () => ({
      el: containerEl(),
      query: props.highlightQuery,
      tick: renderTick(),
    }),
    ({ el, query }) => {
      if (!el || !query) return;
      const rafId = requestAnimationFrame(() => {
        if (el.isConnected) highlightInLecture(el, query);
      });
      return () => cancelAnimationFrame(rafId);
    },
  );

  return (
    <div class="min-h-[calc(100dvh-16rem)]">
      <Loading
        on={`${props.subjectId}-${props.seasonId}`}
        fallback={<LectureSkeleton />}
      >
        <Show
          when={!notFound()}
          fallback={
            <div class="flex min-h-[calc(100dvh-14rem)] items-center justify-center p-6 text-center text-sm opacity-60">
              لا توجد محاضرة منشورة بعد لهذا الفصل
            </div>
          }
        >
          <div class="nova-notes-root">
            <Show when={building()}>
              <div
                class="flex min-h-[calc(100dvh-14rem)] flex-col items-center justify-center gap-3 p-8 text-center"
                role="status"
                aria-live="polite"
              >
                <div class="border-main h-8 w-8 animate-spin rounded-full border-4 border-t-transparent" />
                <p class="text-sm opacity-70">
                  جاري تجهيز المحاضرة لأول مرة على جهازك…
                </p>
                <p class="text-xs opacity-50">لن يتكرر هذا في المرات القادمة</p>
              </div>
            </Show>
            <Show when={buildError()}>
              <div class="flex min-h-[calc(100dvh-14rem)] flex-col items-center justify-center gap-3 p-8 text-center">
                <p class="text-sm opacity-70">تعذّر تجهيز المحاضرة</p>
                <button
                  type="button"
                  class="bg-main rounded-md px-4 py-2 text-white"
                  onClick={() => setRetry((n) => n + 1)}
                >
                  إعادة المحاولة
                </button>
              </div>
            </Show>
            <Show when={html() && !building() && !buildError()}>
              <div class="lecture-summary-bar" role="group" aria-label="وضع عرض المحاضرة">
                <div class="lecture-summary-bar__modes">
                  <button
                    type="button"
                    class={`lecture-summary-bar__btn ${summaryMode() === "full" ? "is-active" : ""}`}
                    aria-pressed={summaryMode() === "full"}
                    onClick={() => setSummaryMode("full")}
                  >
                    الشرح الكامل
                  </button>
                  <button
                    type="button"
                    class={`lecture-summary-bar__btn ${summaryMode() === "balanced" ? "is-active" : ""}`}
                    aria-pressed={summaryMode() === "balanced"}
                    onClick={() => setSummaryMode("balanced")}
                  >
                    ملخص متوازن
                  </button>
                  <button
                    type="button"
                    class={`lecture-summary-bar__btn ${summaryMode() === "compact" ? "is-active" : ""}`}
                    aria-pressed={summaryMode() === "compact"}
                    onClick={() => setSummaryMode("compact")}
                  >
                    ملخص مضغوط
                  </button>
                </div>
                <Show when={summaryMode() !== "full" && summaryStats().total > 0}>
                  <span class="lecture-summary-bar__meta">
                    يعرض {summaryStats().kept} من {summaryStats().total} عنصر
                  </span>
                </Show>
              </div>
              <Show when={summaryMode() !== "full" && summaryStats().total > 0 && summaryStats().nonHeadingKept === 0}>
                <div class="lecture-summary-empty">
                  لم يُعثر على عناصر مطابقة لهذا المستوى في هذه المحاضرة.
                  <Show when={summaryMode() === "compact"}>
                    {" "}جرّب «ملخص متوازن» أو «الشرح الكامل».
                  </Show>
                </div>
              </Show>
            </Show>
            <LectureRender
              html=""
              ref={(el) => {
                el.setAttribute("data-lecture-body", "");
                setContainerEl(el);
              }}
            />
            <LectureNotes
              container={containerEl()}
              tick={renderTick()}
              subjectId={props.subjectId}
              seasonId={props.seasonId}
            />
          </div>
        </Show>
      </Loading>
    </div>
  );
}
