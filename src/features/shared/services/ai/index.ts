/**
 * ai/index.ts
 * ───────────
 * الواجهة العامة لطبقة الذكاء الاصطناعي بمفتاح المستخدم.
 *
 * sendWithUserKey لا تلمس Supabase ولا مفتاح نوفا إطلاقاً: إن لم يكن
 * للمستخدم مفتاح تُرجع no_key وتتوقف. هذه هي الدالة التي سيستعملها المحرر
 * (مع prompt خاص به)، بمعزل تام عن sendToGemini الخاصة بالأسئلة.
 */

import { geminiProvider } from "./providers/gemini";
import { groqProvider } from "./providers/groq";
import { getApiKey, getModel, resolveUserProvider } from "./storage";
import type { AIProvider, AIProviderId, AIResult, ChatMsg } from "./types";

export const PROVIDERS: Record<AIProviderId, AIProvider> = {
  gemini: geminiProvider,
  groq: groqProvider,
};

export interface SendOptions {
  system: string;
  user: string;
  history?: ChatMsg[];
  /** افتراضياً: المزود المختار في الإعدادات (أو أول مزود له مفتاح) */
  provider?: AIProviderId;
  signal?: AbortSignal;
}

export async function sendWithUserKey(opts: SendOptions): Promise<AIResult> {
  const id = opts.provider ?? resolveUserProvider();
  const apiKey = id ? getApiKey(id) : "";
  if (!id || !apiKey) {
    return {
      ok: false,
      reason: "no_key",
      message: "أضف مفتاح Gemini أو Groq من الإعدادات لاستخدام هذه الميزة",
    };
  }

  try {
    const text = await PROVIDERS[id].chat({
      apiKey,
      model: getModel(id),
      system: opts.system,
      history: opts.history ?? [],
      user: opts.user,
      signal: opts.signal,
    });
    return { ok: true, text };
  } catch (e: any) {
    if (e?.name === "AbortError")
      return { ok: false, reason: "aborted", message: "أُلغي الطلب" };
    return {
      ok: false,
      reason: "error",
      message: e?.message ?? "حدث خطأ غير معروف",
    };
  }
}

export * from "./types";
export * from "./storage";
