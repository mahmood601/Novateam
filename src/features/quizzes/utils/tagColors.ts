// Deterministic, high-contrast color classes for quiz year/lecture tags.
// Full Tailwind class strings are kept static so Tailwind v4 never purges them.

import { createSignal } from "solid-js";

const STORAGE_KEY = "quiz-colorful-tags";

const DEFAULT_YEAR_CLASS = "bg-secondary/15 text-secondary";
const DEFAULT_SEASON_CLASS =
  "bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark";

const TAG_PALETTE = [
  "bg-blue-500/12 text-blue-700 border border-blue-500/20 dark:bg-blue-400/15 dark:text-blue-300 dark:border-blue-400/25",
  "bg-emerald-500/12 text-emerald-700 border border-emerald-500/20 dark:bg-emerald-400/15 dark:text-emerald-300 dark:border-emerald-400/25",
  "bg-amber-500/15 text-amber-800 border border-amber-500/25 dark:bg-amber-400/15 dark:text-amber-300 dark:border-amber-400/25",
  "bg-violet-500/12 text-violet-700 border border-violet-500/20 dark:bg-violet-400/15 dark:text-violet-300 dark:border-violet-400/25",
  "bg-rose-500/12 text-rose-700 border border-rose-500/20 dark:bg-rose-400/15 dark:text-rose-300 dark:border-rose-400/25",
  "bg-cyan-500/12 text-cyan-800 border border-cyan-500/20 dark:bg-cyan-400/15 dark:text-cyan-300 dark:border-cyan-400/25",
  "bg-orange-500/12 text-orange-800 border border-orange-500/20 dark:bg-orange-400/15 dark:text-orange-300 dark:border-orange-400/25",
  "bg-indigo-500/12 text-indigo-700 border border-indigo-500/20 dark:bg-indigo-400/15 dark:text-indigo-300 dark:border-indigo-400/25",
  "bg-teal-500/12 text-teal-800 border border-teal-500/20 dark:bg-teal-400/15 dark:text-teal-300 dark:border-teal-400/25",
  "bg-pink-500/12 text-pink-700 border border-pink-500/20 dark:bg-pink-400/15 dark:text-pink-300 dark:border-pink-400/25",
  "bg-lime-500/15 text-lime-800 border border-lime-500/25 dark:bg-lime-400/15 dark:text-lime-300 dark:border-lime-400/25",
  "bg-sky-500/12 text-sky-800 border border-sky-500/20 dark:bg-sky-400/15 dark:text-sky-300 dark:border-sky-400/25",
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
 * Returns a consistent Tailwind badge class for a given year or lecture label.
 * When disabled in Color Settings, falls back to the neutral default badge style.
 */
export function getQuizTagClass(label: string, kind: "year" | "season"): string {
  if (!colorfulQuizTags()) {
    return kind === "year" ? DEFAULT_YEAR_CLASS : DEFAULT_SEASON_CLASS;
  }
  const key = `${kind}:${label.trim().toLowerCase()}`;
  const idx = hashLabel(key) % TAG_PALETTE.length;
  return TAG_PALETTE[idx];
}
