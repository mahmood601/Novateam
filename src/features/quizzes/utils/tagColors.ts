// Deterministic, high-contrast color classes for quiz year/lecture tags.
// Palette is ordered for maximum hue contrast between consecutive items (cool <-> warm).
// Full Tailwind class strings are kept static so Tailwind v4 never purges them.

import { createSignal } from "solid-js";

const STORAGE_KEY = "quiz-colorful-tags";

const DEFAULT_YEAR_CLASS = "bg-secondary/15 text-secondary";
const DEFAULT_SEASON_CLASS =
  "bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark";

const TAG_PALETTE = [
  "bg-blue-500/12 text-blue-700 border border-blue-500/25 dark:bg-blue-400/15 dark:text-blue-300 dark:border-blue-400/30",
  "bg-amber-500/15 text-amber-800 border border-amber-500/30 dark:bg-amber-400/15 dark:text-amber-300 dark:border-amber-400/30",
  "bg-rose-500/12 text-rose-700 border border-rose-500/25 dark:bg-rose-400/15 dark:text-rose-300 dark:border-rose-400/30",
  "bg-emerald-500/12 text-emerald-700 border border-emerald-500/25 dark:bg-emerald-400/15 dark:text-emerald-300 dark:border-emerald-400/30",
  "bg-violet-500/12 text-violet-700 border border-violet-500/25 dark:bg-violet-400/15 dark:text-violet-300 dark:border-violet-400/30",
  "bg-orange-500/12 text-orange-800 border border-orange-500/25 dark:bg-orange-400/15 dark:text-orange-300 dark:border-orange-400/30",
  "bg-cyan-500/12 text-cyan-800 border border-cyan-500/25 dark:bg-cyan-400/15 dark:text-cyan-300 dark:border-cyan-400/30",
  "bg-fuchsia-500/12 text-fuchsia-700 border border-fuchsia-500/25 dark:bg-fuchsia-400/15 dark:text-fuchsia-300 dark:border-fuchsia-400/30",
  "bg-lime-500/15 text-lime-800 border border-lime-500/30 dark:bg-lime-400/15 dark:text-lime-300 dark:border-lime-400/30",
  "bg-indigo-500/12 text-indigo-700 border border-indigo-500/25 dark:bg-indigo-400/15 dark:text-indigo-300 dark:border-indigo-400/30",
  "bg-red-500/12 text-red-700 border border-red-500/25 dark:bg-red-400/15 dark:text-red-300 dark:border-red-400/30",
  "bg-teal-500/12 text-teal-800 border border-teal-500/25 dark:bg-teal-400/15 dark:text-teal-300 dark:border-teal-400/30",
] as const;

function readInitialEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

const [colorfulQuizTags, setColorfulQuizTagsSignal] = createSignal<boolean>(
  readInitialEnabled(),
);

export { colorfulQuizTags };

export function setColorfulQuizTags(enabled: boolean): void {
  setColorfulQuizTagsSignal(enabled);
  try {
    localStorage.setItem(STORAGE_KEY, String(enabled));
  } catch {
    /* keep session state if storage is blocked */
  }
}

function hashLabel(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Returns a consistent Tailwind badge class for a given year or lecture tag.
 * Passing `numericId` (year_id / season_id) ensures sequential lectures get
 * maximally distinct colors with zero collisions across the first 12 items.
 */
export function getQuizTagClass(
  label: string,
  kind: "year" | "season",
  numericId?: number | null,
): string {
  if (!colorfulQuizTags()) {
    return kind === "year" ? DEFAULT_YEAR_CLASS : DEFAULT_SEASON_CLASS;
  }
  const offset = kind === "year" ? 6 : 0;
  if (typeof numericId === "number" && Number.isFinite(numericId)) {
    const idx = (Math.abs(Math.floor(numericId)) + offset) % TAG_PALETTE.length;
    return TAG_PALETTE[idx];
  }
  const key = `${kind}:${label.trim().toLowerCase()}`;
  const idx = (hashLabel(key) + offset) % TAG_PALETTE.length;
  return TAG_PALETTE[idx];
}
