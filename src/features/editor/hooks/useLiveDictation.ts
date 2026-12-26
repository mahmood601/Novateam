import { createMemo, createSignal, onCleanup } from "solid-js";
import type { Editor } from "@tiptap/core";
import { toast } from "solid-sonner";
import { getApiKey } from "../../shared/services/ai";
import {
  startLiveTranscribe,
  type LiveTranscribeSession,
  type LiveTranscribeStatus,
} from "../../shared/services/ai/providers/geminiLiveTranscribe";

export function useLiveDictation(getEditor: () => Editor | undefined) {
  const [liveStatus, setLiveStatus] =
    createSignal<LiveTranscribeStatus>("stopped");
  const [liveInterim, setLiveInterim] = createSignal("");
  const [liveDraft, setLiveDraft] = createSignal("");
  const [liveLevel, setLiveLevel] = createSignal(0);
  const [livePanelOpen, setLivePanelOpen] = createSignal(false);

  let liveSession: LiveTranscribeSession | null = null;

  const liveTextareaValue = createMemo(() =>
    [liveDraft().trim(), liveInterim().trim()].filter(Boolean).join(" "),
  );

  const stopLiveDictation = () => {
    liveSession?.stop();
    liveSession = null;
    setLiveStatus("stopped");
    setLiveInterim("");
    setLiveLevel(0);
  };

  const closeLivePanel = () => {
    stopLiveDictation();
    setLiveDraft("");
    setLivePanelOpen(false);
  };

  const insertLiveDraft = () => {
    const combined = [liveDraft().trim(), liveInterim().trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (!combined) return;
    const editor = getEditor();
    if (!editor) {
      toast.error("المحرر غير جاهز بعد");
      return;
    }
    editor.chain().focus().insertContent(`${combined} `).run();
    stopLiveDictation();
    setLiveDraft("");
    setLivePanelOpen(false);
    toast.success("تم إدراج النص في المحرر");
  };

  const toggleLiveDictation = async () => {
    if (liveStatus() === "listening" || liveStatus() === "connecting") {
      stopLiveDictation();
      return;
    }
    const key = getApiKey("gemini");
    if (!key) {
      toast.error("أضف مفتاح Gemini في الإعدادات لاستخدام الإملاء اللحظي");
      return;
    }
    setLivePanelOpen(true);
    liveSession = await startLiveTranscribe({
      apiKey: key,
      mode: "SMART",
      languageCodes: ["ar-EG", "en-US"], // أو ["ar-EG", "en-US"] عند خلط المصطلحات الطبية
      onStatus: (status) => {
        setLiveStatus(status);
        if (status === "stopped" || status === "error") {
          liveSession = null;
          setLiveInterim("");
          setLiveLevel(0);
        }
      },
      onLevel: (level) => setLiveLevel(level),
      onInterim: (interim) => setLiveInterim(interim),
      onFinal: (finalText) => {
        const clean = finalText.trim();
        if (!clean) return;
        setLiveDraft((prev) =>
          prev.trim() ? `${prev.trim()} ${clean}` : clean,
        );
      },
      onError: (msg) => toast.error(msg),
    });
  };

  onCleanup(() => stopLiveDictation());

  return {
    liveStatus,
    liveInterim,
    setLiveInterim,
    liveDraft,
    setLiveDraft,
    liveLevel,
    livePanelOpen,
    liveTextareaValue,
    stopLiveDictation,
    closeLivePanel,
    insertLiveDraft,
    toggleLiveDictation,
  };
}
