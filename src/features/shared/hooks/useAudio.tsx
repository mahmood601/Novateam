import { createSignal } from "solid-js";

const success = "/success.mp3";
const wrong = "/wrong.mp3";

// Keep one media element per sound. Replacing `src` on a single shared
// element while a previous play() is pending can abort that request.
const successAudio = new Audio(success);
const wrongAudio = new Audio(wrong);
successAudio.preload = "auto";
wrongAudio.preload = "auto";

const readAudioPreference = (): boolean => {
  try {
    return localStorage.getItem("audioEnabled") !== "false";
  } catch {
    return true;
  }
};

const [audioEnabled, setAudioRaw] = createSignal<boolean>(readAudioPreference());

function setAudio(val: boolean) {
  setAudioRaw(val);
  try {
    localStorage.setItem("audioEnabled", String(val));
  } catch {
    // Ignore storage errors in strict privacy modes / WebViews.
  }
}

export function useAudio() {
  function playSound(isCorrect: boolean) {
    if (!audioEnabled()) return;

    const audio = isCorrect ? successAudio : wrongAudio;

    // Restart the selected sound if it is already playing.
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      // Some browsers reject seeking until media metadata is available.
    }

    // play() may reject when playback is interrupted (e.g. rapid answers,
    // navigation, or browser media policy). Handle it to avoid an
    // unhandled AbortError while preserving other useful diagnostics.
    void audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.warn("Quiz audio playback failed:", error);
    });
  }
  return { audioEnabled, setAudio, playSound };
}
