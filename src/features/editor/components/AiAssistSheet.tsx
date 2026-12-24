// AI assist sheet for the editor: take the selected text, apply a preset (or a
// free instruction) with the user's OWN key, preview the result, then replace
// the selection / insert below it. Logic lives in ../lib/aiAssist.ts; this
// file is only the UI, in the same dock style as the other sheets.

import { createSignal, For, Match, onCleanup, onSettled, Show, Switch } from "solid-js";
import type { Editor } from "@tiptap/core";
import { Mic, Sparkles, Square, X } from "@lucide/solid";
import { toast } from "solid-sonner";
import Markdown from "../../shared/components/Markdown";
import {
  PROVIDERS,
  getApiKey,
  getModel,
  resolveUserProvider,
} from "../../shared/services/ai";
import { geminiTranscribeAudio } from "../../shared/services/ai/providers/gemini";
import {
  AI_PRESETS,
  MAX_SELECTION_CHARS,
  applyResult,
  captureTarget,
  previewMarkdown,
  runAssist,
  type AiTarget,
} from "../lib/aiAssist";

type Phase = "choose" | "loading" | "result";

export default function AiAssistSheet(props: {
  editor: () => Editor | undefined;
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  // يُلتقط المحدد لحظة فتح اللوحة؛ بعدها قد تتحرك الـ selection (مثلاً عند
  // الكتابة في حقل التعليمة)، لكن الهدف ثابت.
  const [target, setTarget] = createSignal<AiTarget | null>(null);
  const [phase, setPhase] = createSignal<Phase>("choose");
  const [result, setResult] = createSignal("");
  const [error, setError] = createSignal("");
  const [custom, setCustom] = createSignal("");
  const [recording, setRecording] = createSignal(false);
  const [transcribing, setTranscribing] = createSignal(false);
  let abort: AbortController | undefined;
  let mediaRecorder: MediaRecorder | undefined;
  let audioStream: MediaStream | undefined;
  let audioChunks: BlobPart[] = [];

  const stopTracks = () => {
    audioStream?.getTracks().forEach((track) => track.stop());
    audioStream = undefined;
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result ?? "");
        const comma = res.indexOf(",");
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      };
      reader.onerror = () => reject(new Error("تعذّرت قراءة التسجيل الصوتي"));
      reader.readAsDataURL(blob);
    });

  const toggleVoiceInput = async () => {
    if (recording()) {
      mediaRecorder?.stop();
      setRecording(false);
      return;
    }
    const geminiKey = getApiKey("gemini");
    if (!geminiKey) {
      setError("أضف مفتاح Gemini في الإعدادات لاستخدام الإملاء الصوتي.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("المتصفح لا يدعم تسجيل الصوت.");
      return;
    }
    setError("");
    try {
      audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      mediaRecorder = preferredMime
        ? new MediaRecorder(audioStream, { mimeType: preferredMime })
        : new MediaRecorder(audioStream);
      audioChunks = [];
      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunks.push(ev.data);
      };
      mediaRecorder.onstop = async () => {
        const mimeType = mediaRecorder?.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(audioChunks, { type: mimeType });
        stopTracks();
        if (blob.size === 0) return;
        setTranscribing(true);
        try {
          const base64 = await blobToBase64(blob);
          const cleanMime = mimeType.split(";")[0] || "audio/webm";
          const textOut = await geminiTranscribeAudio({
            apiKey: geminiKey,
            audioBase64: base64,
            mimeType: cleanMime,
            mode: "smart",
            languageCodes: ["ar-EG", "en-US"],
          });
          setCustom((prev) => (prev.trim() ? `${prev.trim()} ${textOut}` : textOut));
        } catch (err: any) {
          setError(err?.message || "تعذّر تحويل الصوت إلى نص");
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorder.start();
      setRecording(true);
    } catch {
      stopTracks();
      setError("لم يُمنح إذن الميكروفون.");
    }
  };

  const provider = resolveUserProvider();
  const providerLabel = () =>
    provider ? `${PROVIDERS[provider].label} · ${getModel(provider)}` : "";

  onSettled(() => {
    const e = props.editor();
    if (e) setTarget(captureTarget(e));
  });
  onCleanup(() => {
    abort?.abort();
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
    stopTracks();
  });

  const tooLong = () => (target()?.plain.length ?? 0) > MAX_SELECTION_CHARS;
  const hasMedia = () => /!\[|```|\$\$/.test(target()?.markdown ?? "");

  const run = async (instruction: string) => {
    const t = target();
    if (!t || phase() === "loading") return;
    const extra = custom().trim();
    const full =
      extra && instruction !== extra
        ? `${instruction}\nملاحظة إضافية من المستخدم: ${extra}`
        : instruction;

    abort?.abort();
    abort = new AbortController();
    setError("");
    setPhase("loading");

    const r = await runAssist(t, full, abort.signal);
    if (!r.ok) {
      if (r.reason !== "aborted") setError(r.message);
      setPhase("choose");
      return;
    }
    setResult(r.text);
    setPhase("result");
  };

  const cancel = () => {
    abort?.abort();
    setPhase("choose");
  };

  const apply = (mode: "replace" | "below") => {
    const e = props.editor();
    const t = target();
    if (!e || !t) return;
    const outcome = applyResult(e, t, result(), mode);
    if (outcome === "ok") {
      toast.success(mode === "replace" ? "تم الاستبدال" : "تم الإدراج");
      props.onClose();
    } else if (outcome === "stale") {
      setError("تغيّر النص المحدد أثناء المعالجة. حدده من جديد وأعد المحاولة.");
      setPhase("choose");
    } else {
      toast.error("تعذّر إدخال الناتج في المحرر");
    }
  };

  const chip =
    "min-h-9 rounded-xl bg-chip-light dark:bg-chip-dark text-ink-light dark:text-ink-dark hover:bg-main/10 hover:text-main px-3 text-xs font-bold transition-all active:scale-95 disabled:opacity-40";
  const primary =
    "bg-main min-h-10 rounded-xl px-4 text-xs font-bold text-white shadow-sm transition-all active:scale-95 disabled:opacity-40";
  const secondary =
    "min-h-10 rounded-xl bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark px-4 text-xs font-bold transition-all active:scale-95";

  return (
    <div class="flex min-h-0 flex-col gap-2.5 overflow-y-auto p-3" dir="rtl">
      <div class="border-line-light dark:border-line-dark flex items-center justify-between border-b px-1 pb-2">
        <span class="text-ink-light dark:text-ink-dark flex items-center gap-2 text-sm font-black">
          <span class="bg-main/10 text-main flex size-7 items-center justify-center rounded-lg">
            <Sparkles size={15} />
          </span>
          مساعد الكتابة
        </span>
        <div class="flex items-center gap-2">
          <Show when={providerLabel()}>
            <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2 py-0.5 text-[10px] font-bold" dir="ltr">
              {providerLabel()}
            </span>
          </Show>
          <button
            type="button"
            class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:scale-95"
            aria-label="إغلاق"
            onClick={props.onClose}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* لا مفتاح: هذه الميزة بمفتاح المستخدم فقط */}
      <Show
        when={provider}
        fallback={
          <div class="flex flex-col items-start gap-2 px-3 py-2 text-sm">
            <p>
              هذه الميزة تعمل بمفتاحك الخاص (Gemini أو Groq) ولا تستهلك رصيد
              نوفا. أضف مفتاحاً من الإعدادات.
            </p>
            <button type="button" class={primary} onClick={props.onOpenSettings}>
              فتح الإعدادات
            </button>
          </div>
        }
      >
        <Show
          when={target()}
          fallback={
            <p class="px-3 py-2 text-sm">
              حدّد نصاً داخل المحرر أولاً (فقرة أو أكثر) ثم افتح المساعد.
            </p>
          }
        >
          {(t) => (
            <Switch>
              <Match when={phase() === "loading"}>
                <div class="flex items-center justify-between gap-2 px-3 py-4 text-sm">
                  <span>جاري المعالجة...</span>
                  <button type="button" class={secondary} onClick={cancel}>
                    إلغاء
                  </button>
                </div>
              </Match>

              <Match when={phase() === "result"}>
                <div class="flex flex-col gap-2 px-2">
                  <div class="bg-darker-light-1 dark:bg-lighter-dark-2 max-h-[22dvh] overflow-y-auto rounded-lg p-3 text-sm">
                    <Markdown text={previewMarkdown(result())} />
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" class={primary} onClick={() => apply("replace")}>
                      استبدال المحدد
                    </button>
                    <button type="button" class={secondary} onClick={() => apply("below")}>
                      إدراج تحته
                    </button>
                    <button type="button" class={secondary} onClick={() => setPhase("choose")}>
                      تعديل التعليمة
                    </button>
                  </div>
                  <p class="text-xs opacity-60">
                    راجع الناتج طبياً قبل الاعتماد. يمكن التراجع بخطوة واحدة.
                  </p>
                </div>
              </Match>

              <Match when={phase() === "choose"}>
                <div class="flex flex-col gap-2 px-2">
                  <p class="text-xs opacity-60">
                    المحدد: {t().plain.length} حرفاً
                    <Show when={hasMedia()}>
                      {" "}
                      (يحتوي صوراً أو مخططات أو معادلات، راجعها بعد التنفيذ)
                    </Show>
                  </p>

                  <Show when={tooLong()}>
                    <p class="text-sm text-red-500">
                      النص أطول من {MAX_SELECTION_CHARS} حرف. حدد جزءاً أقصر.
                    </p>
                  </Show>

                  <Show when={error()}>
                    <p class="text-sm text-red-500">{error()}</p>
                  </Show>

                  <div class="flex flex-wrap gap-2">
                    <For each={AI_PRESETS}>
                      {(p) => (
                        <button
                          type="button"
                          class={chip}
                          disabled={tooLong()}
                          onClick={() => void run(p.instruction)}
                        >
                          {p.label}
                        </button>
                      )}
                    </For>
                  </div>

                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      class={`flex size-10 shrink-0 items-center justify-center rounded-xl transition disabled:opacity-40 ${
                        recording()
                          ? "bg-main text-white ring-2 ring-main/35 animate-pulse"
                          : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                      }`}
                      title={recording() ? "إيقاف التسجيل" : "إملاء صوتي (Gemini Transcribe 1)"}
                      aria-label={recording() ? "إيقاف التسجيل" : "إملاء صوتي"}
                      disabled={transcribing() || !getApiKey("gemini")}
                      onClick={() => void toggleVoiceInput()}
                    >
                      {recording() ? <Square size={18} /> : <Mic size={18} />}
                    </button>
                    <input
                      type="text"
                      class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark focus:border-main min-h-10 w-full rounded-xl border px-3 text-sm font-medium outline-none transition-colors"
                      placeholder={
                        recording()
                          ? "جارٍ التسجيل... اضغط إيقاف عند الانتهاء"
                          : transcribing()
                            ? "جارٍ تحويل الصوت إلى نص..."
                            : "أو اكتب تعليمتك (أو أمْلِها صوتياً)"
                      }
                      enterkeyhint="send"
                      value={custom()}
                      onInput={(e) => setCustom(e.currentTarget.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && custom().trim() && !tooLong()) {
                          e.preventDefault();
                          void run(custom().trim());
                        }
                      }}
                    />
                    <button
                      type="button"
                      class={primary}
                      disabled={!custom().trim() || tooLong()}
                      onClick={() => void run(custom().trim())}
                    >
                      تنفيذ
                    </button>
                  </div>
                </div>
              </Match>
            </Switch>
          )}
        </Show>
      </Show>
    </div>
  );
}
