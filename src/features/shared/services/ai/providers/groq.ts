/**
 * providers/groq.ts
 * ─────────────────
 * Groq يتحدث بصيغة OpenAI: نص النظام رسالة بدور system، ودور الرد assistant.
 */

import { httpError, type AIProvider, type ChatRequest } from "../types";

const BASE = "https://api.groq.com/openai/v1";

// نماذج الصوت والحماية لا تصلح للمحادثة
const NON_CHAT_MODEL = /whisper|tts|playai|orpheus|guard|embed|moderation/i;

export async function listGroqModels(
  apiKey: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const res = await fetch(`${BASE}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, data?.error?.message);

  return ((data?.data ?? []) as any[])
    .filter((m) => m?.id && m.active !== false && !NON_CHAT_MODEL.test(m.id))
    .map((m) => String(m.id))
    .sort((a, b) => a.localeCompare(b));
}

export function buildGroqMessages(req: ChatRequest) {
  return [
    ...(req.system ? [{ role: "system", content: req.system }] : []),
    ...req.history.map((m) => ({ role: m.role, content: m.text })),
    { role: "user", content: req.user },
  ];
}

export async function groqChat(req: ChatRequest): Promise<string> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${req.apiKey}`,
    },
    body: JSON.stringify({ model: req.model, messages: buildGroqMessages(req) }),
    signal: req.signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, data?.error?.message);

  const raw = data?.choices?.[0]?.message?.content;
  // بعض نماذج الاستدلال تُدرج تفكيرها داخل <think>...</think>
  const text =
    typeof raw === "string"
      ? raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
      : "";
  if (!text) throw new Error("لم يُرجع النموذج أي نص، حاول مجدداً");
  return text;
}

export const groqProvider: AIProvider = {
  id: "groq",
  label: "Groq",
  keyUrl: "https://console.groq.com/keys",
  keyPlaceholder: "gsk_...",
  listModels: listGroqModels,
  chat: groqChat,
};
