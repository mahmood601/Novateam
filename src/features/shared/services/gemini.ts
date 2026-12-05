/**
 * gemini.ts
 * ─────────
 * يدير إرسال الطلبات لـ Gemini عبر Supabase Edge Function آمنة
 * ❌ لا يوجد أي API Key هنا — كل المفاتيح على الـ Server
 */

import { supabase } from "./supabase";
import {
  DEFAULT_MODELS,
  resolveUserProvider,
  sendWithUserKey,
  type ChatMsg,
} from "./ai";
import { listGeminiModels as listGeminiModelsImpl } from "./ai/providers/gemini";

export type GeminiResult =
  | { ok: true; text: string }
  | {
      ok: false;
      reason: "no_key" | "nova_depleted" | "error";
      message: string;
      userLimit?: boolean;
    };

class NovaLimitError extends Error {}

// ─── استدعاء الـ Supabase Edge Function (المفتاح مخفي في السيرفر) ───────────

async function callGeminiViaEdge(
  systemContext: string,
  history: { role: string; parts: { text: string }[] }[],
  userText: string,
): Promise<string> {
  const { data, error } = await supabase.functions.invoke("gemini-proxy", {
    body: { systemContext, history, userText },
  });

  if (error) {
    const res = (error as any).context as Response | undefined;
    if (res?.status === 429) throw new NovaLimitError();
    const body = await res?.json().catch(() => null);
    throw new Error(body?.error ?? error.message ?? "حدث خطأ غير معروف");
  }

  if (error) {
    console.error("❌ Gemini Edge Error:", error);
    // FunctionsHttpError يحمل الرسالة الأصلية ضمن context.json() غالباً
    const message =
      (error as any)?.context?.error ?? error.message ?? "حدث خطأ غير معروف";
    throw new Error(message);
  }

  if (data?.error) {
    console.error("❌ Gemini Edge Error (payload):", data.error);
    throw new Error(data.error);
  }

  return data.text;
}

// ─── اختيار النموذج (يُحفظ محلياً) ───────────────────────────────────────────

export const GEMINI_MODEL_STORAGE_KEY = "gemini_model";
export const DEFAULT_GEMINI_MODEL = DEFAULT_MODELS.gemini;

export function getSelectedGeminiModel(): string {
  try {
    return (
      localStorage.getItem(GEMINI_MODEL_STORAGE_KEY) || DEFAULT_GEMINI_MODEL
    );
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

/** يجلب النماذج المتاحة لمفتاح المستخدم (التنفيذ الآن في ai/providers/gemini). */
export const listGeminiModels = listGeminiModelsImpl;

// ─── تحقق من الاستخدام اليومي لنوفا وزد العداد ──────────────────────────────

async function checkNovaUsage(): Promise<GeminiResult | null> {
  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError) console.error("❌ Supabase Auth Error:", authError);

    if (!user) {
      await new Promise((r) => setTimeout(r, 1000));
      const {
        data: { user: retryUser },
      } = await supabase.auth.getUser();
      if (!retryUser)
        return {
          ok: false,
          reason: "nova_depleted",
          message: "يجب تسجيل الدخول أولاً",
          userLimit: false,
        };
    }

    const { data } = await supabase
      .from("ai_usage")
      .select("usage_count, last_reset_date")
      .eq("user_id", user!.id)
      .single();

    const today = new Date().toISOString().split("T")[0];
    const isNewDay = !data || data?.last_reset_date !== today;
    const currentCount = isNewDay ? 0 : (data.usage_count ?? 0);

    if (currentCount >= 10) {
      return {
        ok: false,
        reason: "nova_depleted",
        message: "لقد استنفدت الحد اليومي من الاستخدام",
        userLimit: true,
      };
    }

    return null;
  } catch {
    return null;
  }
}

// ─── الدالة الرئيسية ──────────────────────────────────────────────────────────

export async function sendToGemini(
  systemContext: string,
  history: { role: string; parts: { text: string }[] }[],
  userText: string,
): Promise<GeminiResult> {
  // مفتاح المستخدم الخاص (Gemini أو Groq) — أولوية قصوى، ولا يمس مفتاح نوفا.
  const userProvider = resolveUserProvider();
  if (userProvider) {
    const chat: ChatMsg[] = history.map((m) => ({
      role: m.role === "model" ? "assistant" : "user",
      text: m.parts.map((p) => p.text).join(""),
    }));
    const r = await sendWithUserKey({
      provider: userProvider,
      system: systemContext,
      history: chat,
      user: userText,
    });
    return r.ok
      ? { ok: true, text: r.text }
      : { ok: false, reason: "error", message: `خطأ (مفتاحك): ${r.message}` };
  }

  // نوفا Key — عبر Edge Function آمنة
  const check = await checkNovaUsage();
  if (check !== null) return check;

  try {
    const text = await callGeminiViaEdge(systemContext, history, userText);

    return { ok: true, text };
  } catch (e: any) {
    if (e instanceof NovaLimitError)
      return {
        ok: false,
        reason: "nova_depleted",
        message: "لقد استنفدت الحد اليومي من الاستخدام",
        userLimit: true,
      };
    return {
      ok: false,
      reason: "error",
      message: `خطأ (النظام): ${e.message}`,
    };
  }
}
