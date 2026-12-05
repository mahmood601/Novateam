/**
 * providers/gemini.ts
 * ───────────────────
 * استدعاء Gemini (وGemma عبر نفس الـ API) مباشرة بمفتاح المستخدم.
 */

import { httpError, type AIProvider, type ChatRequest } from "../types";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

// نماذج لا تصلح للمحادثة النصية (صور/صوت/تضمين...) نخفيها من القائمة
const NON_CHAT_MODEL =
  /tts|image|imagen|embedding|live|audio|robotics|computer-use|aqa|veo/i;

const isGemma = (model: string) => /^gemma/i.test(model);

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

export async function geminiChat(req: ChatRequest): Promise<string> {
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

export const geminiProvider: AIProvider = {
  id: "gemini",
  label: "Gemini",
  keyUrl: "https://aistudio.google.com/apikey",
  keyPlaceholder: "AIza...",
  listModels: listGeminiModels,
  chat: geminiChat,
};
