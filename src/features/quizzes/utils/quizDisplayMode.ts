import { createSignal } from "solid-js";

export type QuizDisplayMode = "horizontal" | "vertical";

const MODE_STORAGE_KEY = "quiz_display_mode";
const AUTO_ADVANCE_STORAGE_KEY = "quiz_auto_advance";

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

function readInitialMode(): QuizDisplayMode {
  const saved = readStorage(MODE_STORAGE_KEY);
  return saved === "horizontal" || saved === "vertical" ? saved : "vertical";
}

function readInitialAutoAdvance(): boolean {
  const saved = readStorage(AUTO_ADVANCE_STORAGE_KEY);
  return saved !== "false";
}

const [quizDisplayMode, setQuizDisplayModeRaw] =
  createSignal<QuizDisplayMode>(readInitialMode());

function setQuizDisplayMode(mode: QuizDisplayMode) {
  writeStorage(MODE_STORAGE_KEY, mode);
  setQuizDisplayModeRaw(mode);
}

const [autoAdvance, setAutoAdvanceRaw] = createSignal<boolean>(
  readInitialAutoAdvance(),
);

function setAutoAdvance(enabled: boolean) {
  writeStorage(AUTO_ADVANCE_STORAGE_KEY, String(enabled));
  setAutoAdvanceRaw(enabled);
}

export { quizDisplayMode, setQuizDisplayMode, autoAdvance, setAutoAdvance };
