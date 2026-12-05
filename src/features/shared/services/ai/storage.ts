/**
 * storage.ts
 * ──────────
 * المكان الوحيد الذي نقرأ منه ونكتب إلى localStorage الخاص بالذكاء الاصطناعي.
 * مفاتيح Gemini القديمة (gemini_api_key / gemini_model) بقيت كما هي، فلا
 * ينكسر ClassifierPage ولا يفقد المستخدمون مفاتيحهم المحفوظة.
 */

import type { AIProviderId } from "./types";

export const PROVIDER_IDS: AIProviderId[] = ["gemini", "groq"];

export const DEFAULT_MODELS: Record<AIProviderId, string> = {
  gemini: "gemini-3.5-flash-lite",
  groq: "llama-3.3-70b-versatile",
};

const LS = {
  provider: "ai_provider",
  key: { gemini: "gemini_api_key", groq: "groq_api_key" },
  model: { gemini: "gemini_model", groq: "groq_model" },
} as const;

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function write(k: string, v: string) {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    /* وضع خاص أو تخزين ممتلئ: نتجاهل */
  }
}

export const getApiKey = (id: AIProviderId) => read(LS.key[id])?.trim() ?? "";
export const setApiKey = (id: AIProviderId, key: string) =>
  write(LS.key[id], key.trim());

export const getModel = (id: AIProviderId) =>
  read(LS.model[id])?.trim() || DEFAULT_MODELS[id];
export const setModel = (id: AIProviderId, model: string) =>
  write(LS.model[id], model);

export function getActiveProviderId(): AIProviderId {
  const v = read(LS.provider);
  return v === "groq" || v === "gemini" ? v : "gemini";
}
export const setActiveProviderId = (id: AIProviderId) => write(LS.provider, id);

/**
 * المزود الذي سيُستخدم فعلاً بمفتاح المستخدم:
 * المختار إن كان له مفتاح، وإلا أي مزود له مفتاح، وإلا null.
 */
export function resolveUserProvider(): AIProviderId | null {
  const active = getActiveProviderId();
  if (getApiKey(active)) return active;
  return PROVIDER_IDS.find((id) => getApiKey(id)) ?? null;
}
