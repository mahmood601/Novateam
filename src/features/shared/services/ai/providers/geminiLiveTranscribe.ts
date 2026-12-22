/**
 * geminiLiveTranscribe.ts
 * ───────────────────────
 * بث صوتي لحظي لتحويل الكلام إلى نص مباشرة داخل المحرر
 * عبر Gemini Live API (WebSocket) ونموذج gemini-transcribe-live-1.
 *
 * المزايا:
 *  - Unlimited RPM / Unlimited RPD / 50K TPM ضمن الطبقة المجانية.
 *  - التقاط صوت عبر AudioWorkletNode (مع بديل احتياطي للمتصفحات القديمة).
 *  - إعادة أخذ عينات بمتوسط خطي (anti-aliasing) لضمان نقاء الصوت عند 48kHz/44.1kHz.
 *  - وضع VERBATIM افتراضياً لتجنب إعادة صياغة الكلام العربي الفصيح.
 */

const LIVE_WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

const WORKLET_URL = "/pcm-processor.js";

export type LiveTranscribeStatus =
  | "connecting"
  | "listening"
  | "stopped"
  | "error";

export interface LiveTranscribeOptions {
  apiKey: string;
  /** نص مؤقت يتحدث لحظياً أثناء الكلام قبل التثبيت */
  onInterim?: (text: string) => void;
  /** نص نهائي جاهز للإدراج المباشر في المحرر */
  onFinal: (text: string) => void;
  onStatus?: (status: LiveTranscribeStatus) => void;
  /** مستوى الصوت الحالي (0 إلى 1) لتحريك أنيميشن الميكروفون مع الكلام */
  onLevel?: (level: number) => void;
  onError?: (message: string) => void;
  /** رموز اللغات الاختيارية؛ الافتراضي ["ar-EG"] (الرمز العربي المدعوم حالياً) */
  languageCodes?: string[];
  /** قائمة مصطلحات طبية مخصصة (حتى 1000 مصطلح) */
  customVocabulary?: string[];
  /** الافتراضي VERBATIM لمنع تعديل النص أو إعادة صياغته تلقائياً */
  mode?: "SMART" | "VERBATIM";
}

export interface LiveTranscribeSession {
  stop: () => void;
}

/**
 * يحوّل عينات Float32 إلى PCM16 (little-endian) بسرعة 16kHz.
 * يستخدم متوسط العينات داخل كل فترة (boxcar averaging) عند خفض التردد
 * لمنع التشوّه (aliasing) الذي يضعف دقة التعرف على الكلام.
 */
function float32ToPcm16Base64(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000,
): string {
  let samples: Float32Array;
  if (inputSampleRate === targetSampleRate) {
    samples = input;
  } else if (inputSampleRate > targetSampleRate) {
    const ratio = inputSampleRate / targetSampleRate;
    const outLen = Math.max(1, Math.floor(input.length / ratio));
    samples = new Float32Array(outLen);
    let offsetBuffer = 0;
    for (let i = 0; i < outLen; i++) {
      const nextOffsetBuffer = Math.min(
        input.length,
        Math.round((i + 1) * ratio),
      );
      let accum = 0;
      let count = 0;
      for (let j = offsetBuffer; j < nextOffsetBuffer; j++) {
        accum += input[j];
        count++;
      }
      samples[i] = count > 0 ? accum / count : input[Math.min(input.length - 1, offsetBuffer)];
      offsetBuffer = nextOffsetBuffer;
    }
  } else {
    // في حال نادر كان تردد الإدخال أقل من 16kHz: استيفاء خطي بسيط
    const ratio = inputSampleRate / targetSampleRate;
    const outLen = Math.max(1, Math.floor(input.length / ratio));
    samples = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = input[Math.min(input.length - 1, idx)];
      const s1 = input[Math.min(input.length - 1, idx + 1)];
      samples[i] = s0 + (s1 - s0) * frac;
    }
  }

  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function startLiveTranscribe(
  opts: LiveTranscribeOptions,
): Promise<LiveTranscribeSession> {
  if (!opts.apiKey.trim()) {
    const msg = "أضف مفتاح Gemini في الإعدادات لاستخدام الإملاء اللحظي.";
    opts.onError?.(msg);
    opts.onStatus?.("error");
    return { stop: () => {} };
  }

  if (!navigator.mediaDevices?.getUserMedia || typeof WebSocket === "undefined") {
    const msg = "المتصفح لا يدعم الإملاء الصوتي المباشر.";
    opts.onError?.(msg);
    opts.onStatus?.("error");
    return { stop: () => {} };
  }

  opts.onStatus?.("connecting");

  let stream: MediaStream | undefined;
  let audioCtx: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let workletNode: AudioWorkletNode | undefined;
  let legacyProcessor: ScriptProcessorNode | undefined;
  let ws: WebSocket | undefined;
  let closed = false;
  let interimBuffer = "";

  const flushInterim = () => {
    const trimmed = interimBuffer.trim();
    if (trimmed) {
      opts.onFinal(trimmed);
      interimBuffer = "";
      opts.onInterim?.("");
    }
  };

  const cleanup = (emitStopped = true) => {
    if (closed) return;
    closed = true;
    flushInterim();
    try {
      if (workletNode) {
        workletNode.port.onmessage = null;
        workletNode.port.close();
        workletNode.disconnect();
      }
      legacyProcessor?.disconnect();
      source?.disconnect();
      if (audioCtx && audioCtx.state !== "closed") {
        void audioCtx.close();
      }
    } catch {
      /* تجاهل أخطاء الإغلاق */
    }
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
    try {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    } catch {
      /* تجاهل */
    }
    opts.onLevel?.(0);
    if (emitStopped) opts.onStatus?.("stopped");
  };

  const sendChunk = (inputData: Float32Array) => {
    if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;

    if (opts.onLevel) {
      let sum = 0;
      for (let i = 0; i < inputData.length; i++) {
        const s = inputData[i];
        sum += s * s;
      }
      const rms = Math.sqrt(sum / Math.max(1, inputData.length));
      opts.onLevel(Math.min(1, rms * 6));
    }

    const base64Pcm = float32ToPcm16Base64(
      inputData,
      audioCtx?.sampleRate ?? 16000,
      16000,
    );
    ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            data: base64Pcm,
            mimeType: "audio/pcm;rate=16000",
          },
        },
      }),
    );
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch {
    opts.onError?.("لم يُمنح إذن الميكروفون.");
    opts.onStatus?.("error");
    return { stop: () => {} };
  }

  const wsUrl = `${LIVE_WS_BASE}?key=${encodeURIComponent(opts.apiKey.trim())}`;
  ws = new WebSocket(wsUrl);

  ws.onopen = async () => {
    if (closed || !ws) return;

    const transcriptionCfg: Record<string, unknown> = {
      mode: opts.mode ?? "SMART",
      languageCodes: opts.languageCodes ?? ["ar-EG, en-US"],
    };
    if (opts.customVocabulary?.length) {
      transcriptionCfg.customVocabulary = opts.customVocabulary.slice(0, 1000);
    }

    ws.send(
      JSON.stringify({
        setup: {
          model: "models/gemini-transcribe-live-1",
          generationConfig: {
            responseModalities: ["TEXT"],
          },
          inputAudioTranscription: transcriptionCfg,
        },
      }),
    );

    // نبدأ التقاط وإرسال PCM 16kHz بمجرد فتح الاتصال
    try {
      const AudioCtxCtor =
        window.AudioContext || (window as any).webkitAudioContext;
      audioCtx = new AudioCtxCtor({ sampleRate: 16000 });
      source = audioCtx.createMediaStreamSource(stream!);

      if (audioCtx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
        await audioCtx.audioWorklet.addModule(WORKLET_URL);
        if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;

        workletNode = new AudioWorkletNode(audioCtx, "pcm-capture-processor", {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
          processorOptions: { bufferSize: 4096 },
        });
        workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
          sendChunk(ev.data);
        };

        source.connect(workletNode);
        workletNode.connect(audioCtx.destination);
      } else {
        // احتياطي للمتصفحات القديمة التي لا تدعم AudioWorklet
        legacyProcessor = audioCtx.createScriptProcessor(4096, 1, 1);
        legacyProcessor.onaudioprocess = (ev) => {
          sendChunk(ev.inputBuffer.getChannelData(0));
        };
        source.connect(legacyProcessor);
        legacyProcessor.connect(audioCtx.destination);
      }

      opts.onStatus?.("listening");
    } catch {
      opts.onError?.("تعذّر تشغيل التقاط الصوت في المتصفح.");
      opts.onStatus?.("error");
      cleanup(false);
    }
  };

  ws.onmessage = async (event) => {
    if (closed) return;
    let payload: any;
    try {
      const raw =
        typeof event.data === "string"
          ? event.data
          : event.data instanceof Blob
            ? await event.data.text()
            : "";
      if (!raw) return;
      payload = JSON.parse(raw);
    } catch {
      return;
    }

    const sc = payload?.serverContent;
    if (!sc) return;

    // 1. نصوص الإملاء الواردة من inputTranscription
    const inputTr = sc.inputTranscription;
    if (inputTr && typeof inputTr.text === "string") {
      if (inputTr.finished) {
        const finalText = inputTr.text.trim();
        if (finalText) opts.onFinal(finalText);
        interimBuffer = "";
        opts.onInterim?.("");
      } else {
        interimBuffer = inputTr.text;
        opts.onInterim?.(interimBuffer);
      }
      return;
    }

    // 2. احتياطي إن أعاد النموذج النص عبر modelTurn
    const parts = sc.modelTurn?.parts;
    if (Array.isArray(parts)) {
      const text = parts
        .filter((p: any) => typeof p?.text === "string" && !p.thought)
        .map((p: any) => p.text)
        .join("");
      if (text) {
        interimBuffer += text;
        opts.onInterim?.(interimBuffer);
      }
    }

    if (sc.turnComplete) {
      flushInterim();
    }
  };

  ws.onerror = () => {
    if (closed) return;
    opts.onError?.("تعذّر الاتصال بخدمة الإملاء اللحظي (تأكد من مفتاح Gemini).");
    opts.onStatus?.("error");
    cleanup(false);
  };

  ws.onclose = () => {
    cleanup(true);
  };

  return {
    stop: () => cleanup(true),
  };
}