/**
 * types.ts
 * ────────
 * العقد المشترك بين كل مزودي الذكاء الاصطناعي.
 * كل مزود (Gemini، Groq...) يحوّل هذه الصيغة الموحدة إلى صيغته الخاصة
 * داخلياً، فلا يحتاج باقي التطبيق أن يعرف الفروق بينهم.
 */

export type AIProviderId = "gemini" | "groq";

/** صيغة موحدة للسجل: assistant (وليس model كما في Gemini). */
export type ChatMsg = { role: "user" | "assistant"; text: string };

export interface ChatRequest {
  apiKey: string;
  model: string;
  system: string;
  history: ChatMsg[];
  user: string;
  signal?: AbortSignal;
}

export interface AIProvider {
  id: AIProviderId;
  label: string;
  /** صفحة الحصول على مفتاح مجاني */
  keyUrl: string;
  keyPlaceholder: string;
  listModels(apiKey: string, signal?: AbortSignal): Promise<string[]>;
  chat(req: ChatRequest): Promise<string>;
}

export type AIResult =
  | { ok: true; text: string }
  | { ok: false; reason: "no_key" | "aborted" | "error"; message: string };

// ─── أخطاء HTTP برسائل عربية مفهومة ─────────────────────────────────────────

export class AIHttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function httpError(status: number, raw?: string): AIHttpError {
  const detail = (raw ?? "").trim().slice(0, 200);
  let friendly: string;
  if (/api key not valid|invalid api key/i.test(detail) || status === 401) {
    friendly = "المفتاح غير صالح";
  } else if (status === 403) {
    friendly = "المفتاح لا يملك صلاحية لهذا النموذج";
  } else if (status === 404) {
    friendly = "النموذج غير متاح لمفتاحك، اختر نموذجاً آخر من الإعدادات";
  } else if (status === 429) {
    friendly = "تجاوزت حد الطلبات لهذا النموذج، انتظر قليلاً أو اختر نموذجاً آخر";
  } else {
    friendly = `خطأ من الخادم (${status})`;
  }
  return new AIHttpError(status, detail ? `${friendly}: ${detail}` : friendly);
}
