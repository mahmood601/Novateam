import type { LectureTocEntry } from "./lectureContentHtml";

// Reading position = nearest h1/h2 at/above the viewport top + pixel offset
// into it. Heading-relative, so it survives font-size/image-load changes.
// `progress` stores the last saved scroll percentage (0–100).
export type SavedPosition = {
  id: string;
  offset: number;
  progress?: number;
};

const key = (subjectId: string, seasonId: number) =>
  `nova:lecture-pos:${subjectId}:${seasonId}`;

function clampPercent(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function loadPosition(
  subjectId: string,
  seasonId: number,
): SavedPosition | null {
  try {
    const raw = localStorage.getItem(key(subjectId, seasonId));
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (typeof v?.id !== "string" || typeof v?.offset !== "number") return null;
    return {
      id: v.id,
      offset: v.offset,
      progress: clampPercent(v.progress),
    };
  } catch {
    return null;
  }
}

export function loadProgress(
  subjectId: string,
  seasonId: number,
): number | null {
  const saved = loadPosition(subjectId, seasonId);
  return typeof saved?.progress === "number" ? saved.progress : null;
}

export function savePosition(
  subjectId: string,
  seasonId: number,
  pos: SavedPosition,
) {
  try {
    const prev = loadPosition(subjectId, seasonId);
    const currentProgress = clampPercent(pos.progress) ?? prev?.progress;

    const next: SavedPosition = {
      id: pos.id,
      offset: pos.offset,
      ...(currentProgress !== undefined ? { progress: currentProgress } : {}),
    };
    localStorage.setItem(key(subjectId, seasonId), JSON.stringify(next));
  } catch {
    /* storage full / blocked: ignore */
  }
}

export function clearPosition(subjectId: string, seasonId: number) {
  try {
    localStorage.removeItem(key(subjectId, seasonId));
  } catch {
    /* storage blocked: ignore */
  }
}

/** Current scroll progress percentage (0–100) for the lecture scroller. */
export function computeProgress(scroller: HTMLElement): number {
  const max = scroller.scrollHeight - scroller.clientHeight;
  if (max <= 0) return 100;
  return Math.max(
    0,
    Math.min(100, Math.round((scroller.scrollTop / max) * 100)),
  );
}

/** Current anchor of the scroller, or null if there are no headings. */
export function computePosition(
  scroller: HTMLElement,
  entries: LectureTocEntry[],
): SavedPosition | null {
  const top = scroller.getBoundingClientRect().top;
  let found: SavedPosition | null = null;
  for (const entry of entries) {
    const el = document.getElementById(entry.id);
    if (!el) continue;
    const rectTop = el.getBoundingClientRect().top;
    if (!found || rectTop - top <= 8) {
      found = { id: entry.id, offset: Math.round(top - rectTop) };
    }
    if (rectTop - top > 8) break;
  }
  return found;
}

/** Absolute scrollTop that corresponds to a saved position, or null. */
export function targetScrollTop(
  scroller: HTMLElement,
  pos: SavedPosition,
): number | null {
  if (!pos.id) return null;
  const el = document.getElementById(pos.id);
  if (!el) return null;
  return (
    scroller.scrollTop +
    el.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    pos.offset
  );
}