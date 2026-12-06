/**
 * GeminiPanel.tsx
 * ───────────────
 * نافذة محادثة مع Gemini مع نظام fallback (مفتاح المستخدم → مفتاح نوفا → رسالة نفاد)
 */

import { createEffect, createSignal, For, on, Show, type JSX } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { sendToGemini } from "../services/gemini";
import { resolveUserProvider } from "../services/ai";
import Markdown from "./Markdown";

type Message = {
  role: "user" | "model";
  text: string;
  depleted?: boolean;
};

export default function GeminiPanel(props: {
  open: boolean;
  onClose: () => void;
  /** وضع الأسئلة (الافتراضي). */
  question?: any;
  passage?: string;
  /**
   * اختيارية: لاستخدام اللوحة في مكان آخر (المحاضرات). إن وُجدت systemPrompt
   * حلّت محل سياق السؤال، وتُستدعى عند كل إرسال فتأخذ آخر سياق.
   */
  systemPrompt?: () => string;
  /** يعيد تفريغ المحادثة عند تغيّر قيمته (افتراضياً: معرّف السؤال). */
  resetKey?: unknown;
  title?: string;
  emptyText?: string;
  placeholder?: string;
  /** أزرار تُرسل نصّها مباشرة من شاشة البداية. */
  suggestions?: { label: string; prompt: string }[];
  /** عناصر إضافية تحت الرأس (مثل اختيار نطاق السياق). */
  extra?: JSX.Element;
}) {
  const navigate = useNavigate();
  const [messages, setMessages] = createSignal<Message[]>([]);
  const [input, setInput] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [depleted, setDepleted] = createSignal(false);
  const [isUserLimit, setIsUserLimit] = createSignal(false);

  const hasUserKey = () => resolveUserProvider() !== null;

  const systemContext = () =>
    props.systemPrompt
      ? props.systemPrompt()
      : `أنت Nova AI مساعد طبي تعليمي متخصص. المستخدم يدرس هذا السؤال:
${props.passage? `النص: ${props.passage ?? ""}` : ""}
السؤال: ${props.question?.question ?? ""}
الخيارات: ${props.question?.options?.join(" | ") ?? ""}
الإجابة الصحيحة: الخيار رقم ${(props.question?.correctIndex?.[0] ?? 0) + 1}
الشرح: ${props.question?.explanation ?? "لا يوجد شرح"}

أجب بالعربية بشكل مختصر وواضح.`.trim();

  const send = async (override?: string) => {
    const text = (override ?? input()).trim();
    if (!text || loading() || depleted()) return;

    // 1. استخراج السجل *قبل* إضافة الرسالة الجديدة للواجهة
    const history = messages().map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));

    // 2. تحديث الواجهة (UI) وإفراغ حقل الإدخال
    setMessages((prev) => [...prev, { role: "user", text }]);
    setInput("");
    setLoading(true);

    // 3. إرسال الطلب (الآن history لا يحتوي على الرسالة الحالية المكررة)
    const result = await sendToGemini(systemContext(), history, text);

    if (result.ok) {
      setMessages((prev) => [...prev, { role: "model", text: result.text }]);
    } else if (result.reason === "nova_depleted") {
      // تحقق من السبب
      if (result.userLimit) {
        setIsUserLimit(true);
      }
      const msg = result.userLimit
        ? "وصلت لحدك اليومي (10 طلب) — أضف مفتاحك الخاص للاستمرار"
        : result.message || "نفد رصيد Nova AI، أضف مفتاحك الخاص للاستمرار";

      setMessages((prev) => [
        ...prev,
        { role: "model", text: msg, depleted: true },
      ]);
    } else {
      // عرض رسالة الخطأ القادمة من الدالة بدلاً من رسالة عامة لتسهيل تتبع المشاكل مستقبلاً
      setMessages((prev) => [
        ...prev,
        { role: "model", text: result.message || "حدث خطأ، حاول مجدداً" },
      ]);
    }

    setLoading(false);
  };

  createEffect(
    on(
      () => props.resetKey ?? props.question?.$id,
      () => {
        setMessages([]);
        setInput("");
        setDepleted(false);
      },
      { defer: true },
    ),
  );

  return (
    <Show when={props.open}>
      {/* Overlay */}
      <div
        class="fixed inset-0 z-[300] bg-black/40 backdrop-blur-sm"
        onClick={props.onClose}
      />

      {/* Panel */}
      <div
        class="fixed right-0 bottom-0 left-0 z-[301] flex flex-col rounded-t-3xl bg-surface-light shadow-2xl dark:bg-base-dark"
        style={{ "max-height": "75dvh" }}
        dir="rtl"
      >
        {/* Header */}
        <div class="flex items-center justify-between border-b border-line-light px-5 py-4 dark:border-line-dark">
          <div class="flex items-center gap-2">
            <span class="text-xl">✨</span>
            <h3 class="font-bold">{props.title ?? "مساعد Nova AI"}</h3>
            <Show when={hasUserKey()}>
              <span class="rounded-full bg-green-100 px-2 py-0.5 text-[10px] text-green-600 dark:bg-green-900/30 dark:text-green-400">
                مفتاحك الخاص
              </span>
            </Show>
          </div>
          <button
            onClick={props.onClose}
            class="text-ink-muted-light hover:text-ink-soft-light dark:hover:text-ink-dark"
          >
            ✕
          </button>
        </div>

        {props.extra}

        {/* Chat */}
        <div class="flex-1 space-y-3 overflow-y-auto p-4">
          <Show when={messages().length === 0}>
            <div class="rounded-2xl bg-base-light p-4 text-center text-sm text-ink-soft-light dark:bg-surface-dark">
              {props.emptyText ?? "اسأل عن هذا السؤال أو اطلب شرحاً للإجابة"}
            </div>
            <Show when={props.suggestions?.length}>
              <div class="flex flex-wrap justify-center gap-2">
                <For each={props.suggestions}>
                  {(s) => (
                    <button
                      type="button"
                      disabled={loading()}
                      onClick={() => void send(s.prompt)}
                      class="rounded-full bg-chip-light px-3 py-1.5 text-xs disabled:opacity-40 dark:bg-surface-dark"
                    >
                      {s.label}
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </Show>

          <For each={messages()}>
            {(msg) => (
              <div
                class={`flex flex-col gap-2 ${msg.role === "user" ? "items-start" : "items-end"}`}
              >
                <div
                  class={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-main rounded-br-sm text-white"
                      : msg.depleted
                        ? "rounded-bl-sm bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400"
                        : "rounded-bl-sm bg-chip-light dark:bg-surface-dark"
                  }`}
                >
                  <Markdown text={msg.text} />
                </div>

                {/* زر التحويل عند نفاد الرصيد */}
                <Show when={msg.depleted && isUserLimit()}>
                  <div class="flex max-w-[85%] flex-col items-end gap-2">
                    <p class="text-center text-xs text-ink-muted-light">
                      احصل على مفتاحك المجاني من Google AI Studio واستمر بدون
                      قيود
                    </p>
                    <button
                      onClick={() => {
                        props.onClose();
                        navigate("/settings");
                      }}
                      class="bg-main rounded-full px-4 py-2 text-sm text-white"
                    >
                      أضف مفتاحك الخاص ←
                    </button>
                  </div>
                </Show>
              </div>
            )}
          </For>

          <Show when={loading()}>
            <div class="flex justify-end">
              <div class="rounded-2xl bg-chip-light px-4 py-3 dark:bg-surface-dark">
                <span class="gemini-dots">
                  <span />
                  <span />
                  <span />
                </span>
              </div>
            </div>
          </Show>
        </div>

        {/* Input */}
        <div class="flex gap-2 border-t border-line-light p-3 dark:border-line-dark">
          <Show
            when={!depleted()}
            fallback={
              <p class="flex-1 py-2 text-center text-xs text-ink-muted-light">
                أضف مفتاحك للاستمرار
              </p>
            }
          >
            <button
              onClick={() => void send()}
              disabled={loading() || !input().trim()}
              class="bg-main flex-shrink-0 rounded-full px-4 py-2 text-sm text-white disabled:opacity-40"
            >
              إرسال
            </button>
            <input
              value={input()}
              onInput={(e) => setInput(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && void send()}
              placeholder={props.placeholder ?? "اكتب سؤالك..."}
              class="flex-1 rounded-full bg-chip-light px-4 py-2 text-sm outline-none dark:bg-surface-dark"
              dir="rtl"
            />
          </Show>
        </div>
      </div>
    </Show>
  );
}
