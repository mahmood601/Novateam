/**
 * providers/gemini.ts
 * ───────────────────
 * استدعاء Gemini (وGemma عبر نفس الـ API) مباشرة بمفتاح المستخدم.
 * يتضمن:
 *  - تبديل تلقائي بين النماذج المجانية عند خطأ 429 (Fallback Chain).
 *  - دالة تصنيف مباشر عبر Decisions API (gemini-decision-2).
 *  - دالة تفريغ صوتي عبر Interactions API (gemini-transcribe-1).
 */

import { AIHttpError, httpError, type AIProvider, type ChatRequest } from "../types";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

// نماذج لا تصلح للمحادثة النصية (صور/صوت/تضمين/قرار/تفريغ...) نخفيها من القائمة
const NON_CHAT_MODEL =
  /tts|image|imagen|embedding|live|audio|robotics|computer-use|aqa|veo|transcribe|decision/i;

const isGemma = (model: string) => /^gemma/i.test(model);

/**
 * ترتيب التبديل التلقائي عند نفاد الحصة (HTTP 429) في الطبقة المجانية.
 * يبدأ بنماذج Flash Lite الأعلى حصة يومية (500/يوم) ثم النماذج الأحدث
 * ثم Gemma 4 للطلبات النصية القصيرة.
 */
export const GEMINI_FALLBACK_CHAIN: string[] = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-helium",
  "gemini-4-hydrogen",
  "gemma-4-31b-it",
];

/** تلميح الحصة المجانية اليومية لكل نموذج (تُعرض في الإعدادات بجانب الاسم). */
export function getGeminiQuotaHint(modelId: string): string | null {
  const id = modelId.toLowerCase();
  if (id.includes("3.5-flash-lite") || id.includes("3.1-flash-lite")) {
    return "مجاني: 500 طلب/يوم";
  }
  if (id.includes("gemma-4-31b") || id.includes("gemma-4-26b")) {
    return "مجاني: 14.4K طلب/يوم";
  }
  if (
    id.includes("helium") ||
    id.includes("hydrogen") ||
    id.includes("3.8-flash") ||
    id.includes("3.6-flash") ||
    id === "gemini-3-flash" ||
    id.includes("2.5-flash-lite")
  ) {
    return "مجاني: 20 طلب/يوم";
  }
  if (
    id.includes("4-neon") ||
    id.includes("4-carbon") ||
    id.includes("3.1-pro") ||
    id.includes("2-flash")
  ) {
    return "غير متاح مجاناً (0)";
  }
  return null;
}

/** يجلب النماذج المتاحة لمفتاح المستخدم (التي تدعم generateContent). */
export async function listGeminiModels(
  apiKey: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  do {
    const url =
      `${BASE}/models?pageSize=1000&key=${encodeURIComponent(apiKey)}` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const res = await fetch(url, { signal });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw httpError(res.status, data?.error?.message);
    for (const m of data?.models ?? []) {
      const id = String(m.name ?? "").replace(/^models\//, "");
      if (
        id &&
        m.supportedGenerationMethods?.includes("generateContent") &&
        !NON_CHAT_MODEL.test(id)
      ) {
        ids.push(id);
      }
    }
    pageToken = data?.nextPageToken ?? "";
  } while (pageToken);
  return ids.sort((a, b) => a.localeCompare(b));
}

type GeminiTurn = { role: "user" | "model"; parts: { text: string }[] };

/**
 * يبني جسم الطلب. مُصدَّرة ليسهل اختبارها.
 * Gemma قد لا تقبل system_instruction (Gemma 3 كانت ترفضه)، فنضع نص النظام
 * في بداية أول رسالة user. هذا يعمل مع كل الإصدارات.
 */
export function buildGeminiBody(req: ChatRequest) {
  const turns: GeminiTurn[] = [
    ...req.history.map((m) => ({
      role: (m.role === "assistant" ? "model" : "user") as "user" | "model",
      parts: [{ text: m.text }],
    })),
    { role: "user", parts: [{ text: req.user }] },
  ];

  if (!req.system) return { contents: turns };

  if (!isGemma(req.model)) {
    return {
      system_instruction: { parts: [{ text: req.system }] },
      contents: turns,
    };
  }

  if (turns[0].role === "user") {
    turns[0] = {
      role: "user",
      parts: [{ text: `${req.system}\n\n---\n\n${turns[0].parts[0].text}` }],
    };
  } else {
    turns.unshift({ role: "user", parts: [{ text: req.system }] });
  }
  return { contents: turns };
}

async function geminiChatSingle(req: ChatRequest): Promise<string> {
  const res = await fetch(
    `${BASE}/models/${encodeURIComponent(req.model)}:generateContent?key=${encodeURIComponent(req.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildGeminiBody(req)),
      signal: req.signal,
    },
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, data?.error?.message);

  const cand = data?.candidates?.[0];
  // نجمع كل الأجزاء النصية ونتجاهل أجزاء "التفكير" إن وُجدت
  const text = ((cand?.content?.parts ?? []) as any[])
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("");

  if (!text) {
    const block = data?.promptFeedback?.blockReason;
    if (block) throw new Error(`حُجب الطلب (${block})`);
    if (cand?.finishReason && cand.finishReason !== "STOP")
      throw new Error(`لم يُرجع النموذج نصاً (${cand.finishReason})`);
    throw new Error("لم يُرجع النموذج أي نص، حاول مجدداً");
  }
  return text;
}

/**
 * يستدعي نموذج Gemini المحدد؛ وإذا عاد خطأ نفاد الحصة (429) أو عدم توفر
 * النموذج (404) ينتقل تلقائياً للنموذج التالي في GEMINI_FALLBACK_CHAIN.
 */
export async function geminiChat(req: ChatRequest): Promise<string> {
  const candidates = [
    req.model,
    ...GEMINI_FALLBACK_CHAIN.filter((m) => m !== req.model),
  ];
  let lastError: unknown;

  for (const model of candidates) {
    try {
      return await geminiChatSingle({ ...req, model });
    } catch (e: any) {
      if (e?.name === "AbortError") throw e;
      lastError = e;
      const status = e instanceof AIHttpError ? e.status : undefined;
      if (status === 429 || status === 404) {
        continue;
      }
      throw e;
    }
  }

  throw lastError ?? new Error("تجاوزت حد الطلبات لكل النماذج المجانية");
}

// ─── Decisions API (تصنيف الأسئلة بـ gemini-decision-2) ──────────────────────

export interface DecisionChoiceOption {
  id: string;
  description: string;
}

export interface DecisionClassifyResult {
  choice: string;
  confidence: number;
  probabilities: Record<string, number>;
}

/**
 * يصنّف مدخلاً نصياً ضمن قائمة خيارات (حتى 255 خياراً) باستخدام Decisions API
 * بنموذج gemini-decision-2 (صفر رموز إخراج، 10K طلب مجاني يومياً).
 */
export async function geminiDecisionClassify(params: {
  apiKey: string;
  input: string;
  instructions: string;
  options: DecisionChoiceOption[];
  model?: "gemini-decision-2" | "gemini-decision-1";
  signal?: AbortSignal;
}): Promise<DecisionClassifyResult> {
  const model = params.model ?? "gemini-decision-2";
  const criteria: Record<string, string> = {};
  for (const opt of params.options.slice(0, 255)) {
    criteria[opt.id] = opt.description;
  }

  const res = await fetch(
    `${BASE}/decisions?key=${encodeURIComponent(params.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        input: params.input,
        questions: {
          lecture: {
            type: "choice",
            instructions: params.instructions,
            criteria,
          },
        },
      }),
      signal: params.signal,
    },
  );

  const data = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, data?.error?.message);

  const ans = data?.answers?.lecture;
  if (!ans || typeof ans.choice !== "string") {
    throw new Error("لم يُرجع نموذج Decision نتيجة تصنيف صالحة");
  }

  return {
    choice: ans.choice,
    confidence: Math.max(0, Math.min(1, Number(ans.confidence) || 0)),
    probabilities:
      ans.probabilities && typeof ans.probabilities === "object"
        ? ans.probabilities
        : {},
  };
}

// ─── Transcribe API (تحويل الصوت إلى كتابة بـ gemini-transcribe-1) ──────────

/**
 * يحوّل ملفاً صوتياً (base64) إلى نص نظيف عبر Interactions API
 * بنموذج gemini-transcribe-1 ووضع Smart (حذف الحشو + دعم تعديل نص موجود).
 */
export async function geminiTranscribeAudio(params: {
  apiKey: string;
  audioBase64: string;
  mimeType: string;
  mode?: "smart" | "verbatim";
  sourceText?: string;
  languageCodes?: string[];
  customVocabulary?: string[];
  signal?: AbortSignal;
}): Promise<string> {
  const mode = params.mode ?? "smart";
  const transcriptionConfig: Record<string, unknown> = {
    mode:
      mode === "smart" && params.sourceText
        ? { type: "smart", source_text: params.sourceText.slice(0, 60000) }
        : mode,
  };
  if (params.languageCodes?.length) {
    transcriptionConfig.language_codes = params.languageCodes;
  }
  if (params.customVocabulary?.length) {
    transcriptionConfig.custom_vocabulary = params.customVocabulary.slice(0, 1000);
  }

  const res = await fetch(
    `${BASE}/interactions?key=${encodeURIComponent(params.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gemini-transcribe-1",
        input: [
          {
            type: "audio",
            data: params.audioBase64,
            mime_type: params.mimeType,
          },
        ],
        generation_config: {
          transcription_config: transcriptionConfig,
        },
      }),
      signal: params.signal,
    },
  );

  const data = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, data?.error?.message);

  const text =
    typeof data?.output_text === "string"
      ? data.output_text
      : (data?.steps?.[0]?.content ?? [])
          .filter((p: any) => typeof p?.text === "string")
          .map((p: any) => p.text)
          .join("");

  if (!text.trim()) {
    throw new Error("لم يتم التعرّف على كلام واضح في التسجيل");
  }
  return text.trim();
}

export const geminiProvider: AIProvider = {
  id: "gemini",
  label: "Gemini",
  keyUrl: "https://aistudio.google.com/apikey",
  keyPlaceholder: "AIza...",
  listModels: listGeminiModels,
  chat: geminiChat,
};
