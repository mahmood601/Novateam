/**
 * LectureAiChat.tsx
 * ─────────────────
 * زر عائم صغير في صفحة المحاضرة يفتح محادثة مع الذكاء الاصطناعي حول ما
 * يقرؤه الطالب (شرح، تلخيص، أسئلة...). يعيد استخدام GeminiPanel نفسها
 * (نفس نظام مفتاح المستخدم ثم مفتاح نوفا)، ويضيف:
 *   - سياق من نص المحاضرة، بنطاق يختاره الطالب: القسم الحالي أو كاملة.
 *   - النص الذي حدّده الطالب قبل الضغط (إن وُجد) ليكون محور السؤال.
 *
 * حجم السياق: Gemini يتحمل نصاً طويلاً، أما Groq ومفتاح نوفا فنرسل لهما
 * أقل حتى لا نصطدم بحدود الـ tokens. الأرقام في CAPS قابلة للتعديل.
 */

import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { Sparkles, X } from "lucide-solid";
import GeminiPanel from "../../shared/components/GeminiPanel";
import { resolveUserProvider } from "../../shared/services/ai";
import {
  buildLectureContext,
  type LectureContext,
  type Scope,
} from "../lib/lectureAiContext";

// أقصى عدد أحرف للسياق حسب المزود والنطاق (تقدير متحفظ للعربية)
const CAPS = {
  gemini: { section: 20000, full: 60000 },
  other: { section: 8000, full: 12000 },
} as const;

const SELECTION_MAX = 2000;
const SELECTION_FRESH_MS = 20_000;

const SUGGESTIONS = [
  { label: "لخّص هذا الجزء", prompt: "لخّص هذا الجزء من المحاضرة في نقاط مركزة." },
  { label: "اشرح ببساطة", prompt: "اشرح هذا الجزء بأسلوب مبسط كأني أراه لأول مرة." },
  { label: "أهم ما يُحفظ", prompt: "ما أهم النقاط التي يجب حفظها من هذا الجزء؟" },
  {
    label: "اختبرني",
    prompt: "اطرح علي 5 أسئلة اختيار من متعدد من هذا الجزء، وأعطني الإجابات الصحيحة في النهاية.",
  },
];

export default function LectureAiChat(props: {
  subjectId: string;
  seasonId: number;
  lectureTitle: string;
}) {
  const [open, setOpen] = createSignal(false);
  const [scope, setScope] = createSignal<Scope>("section");
  const [selected, setSelected] = createSignal("");
  const [ctx, setCtx] = createSignal<LectureContext | null>(null);

  // آخر نص حدّده الطالب داخل المحاضرة (قد يضيع التحديد عند الضغط على الزر)
  let lastSel = "";
  let lastSelAt = 0;

  const body = () => document.querySelector("[data-lecture-body]");

  onMount(() => {
    const onSel = () => {
      const s = window.getSelection();
      const t = s?.toString().trim();
      const root = body();
      if (t && s?.anchorNode && root?.contains(s.anchorNode)) {
        lastSel = t.slice(0, SELECTION_MAX);
        lastSelAt = Date.now();
      }
    };
    document.addEventListener("selectionchange", onSel);
    onCleanup(() => document.removeEventListener("selectionchange", onSel));
  });

  const caps = () => (resolveUserProvider() === "gemini" ? CAPS.gemini : CAPS.other);

  const refresh = () => {
    const root = body();
    if (!root) return setCtx(null);
    setCtx(
      buildLectureContext(root, {
        scope: scope(),
        cap: caps()[scope()],
        scroller: document.querySelector(".lecture-content"),
      }),
    );
  };

  const openPanel = () => {
    // الكامل افتراضياً فقط مع مفتاح Gemini الخاص بالطالب
    setScope(resolveUserProvider() === "gemini" ? "full" : "section");
    setSelected(Date.now() - lastSelAt < SELECTION_FRESH_MS ? lastSel : "");
    refresh();
    setOpen(true);
  };

  const changeScope = (s: Scope) => {
    setScope(s);
    refresh();
  };

  const systemPrompt = () => {
    const c = ctx();
    const sel = selected();
    return `أنت Nova AI، مساعد تعليمي لطلاب الطب. تجيب عن أسئلة الطالب حول المحاضرة التي يقرؤها.

قواعد:
- اعتمد على نص المحاضرة أدناه أولاً. إن لم تجد الجواب فيه فقل ذلك صراحة، ثم أجب من معرفتك العامة مع التنبيه أنه من خارج المحاضرة.
- أجب بالعربية بإيجاز ووضوح، وأبقِ المصطلحات الطبية الإنكليزية كما هي.
- لا تخترع أرقاماً أو جرعات أو معلومات غير موجودة.

المحاضرة: ${props.lectureTitle}
${c?.title ? `القسم الحالي: ${c.title}` : ""}
${sel ? `\nالنص الذي حدّده الطالب (هو محور سؤاله):\n"""\n${sel}\n"""\n` : ""}
نص المحاضرة${scope() === "section" ? " (القسم الحالي)" : ""}:
"""
${c?.text || "(لا يتوفر نص المحاضرة)"}
"""`;
  };

  const chip = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs ${
      active ? "bg-main text-white" : "bg-chip-light dark:bg-surface-dark"
    }`;

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        title="اسأل الذكاء الاصطناعي عن المحاضرة"
        aria-label="اسأل الذكاء الاصطناعي عن المحاضرة"
        class="bg-main fixed bottom-20 left-4 z-[39] flex size-12 items-center justify-center rounded-full text-white shadow-lg transition hover:scale-105"
      >
        <Sparkles size={22} />
      </button>

      <GeminiPanel
        open={open()}
        onClose={() => setOpen(false)}
        resetKey={`${props.subjectId}:${props.seasonId}`}
        systemPrompt={systemPrompt}
        title="اسأل عن المحاضرة"
        emptyText="اسأل عن هذا الجزء من المحاضرة أو اختر أحد الأوامر"
        placeholder="اكتب سؤالك عن المحاضرة..."
        suggestions={SUGGESTIONS}
        extra={
          <div class="flex flex-col gap-2 border-b border-line-light px-4 py-2 text-xs dark:border-line-dark">
            <div class="flex flex-wrap items-center gap-2">
              <span class="opacity-60">السياق:</span>
              <button
                type="button"
                class={chip(scope() === "section")}
                onClick={() => changeScope("section")}
              >
                القسم الحالي
              </button>
              <button
                type="button"
                class={chip(scope() === "full")}
                onClick={() => changeScope("full")}
              >
                المحاضرة كاملة
              </button>
              <Show when={ctx()}>
                {(c) => (
                  <span class="opacity-60">
                    {c().title ? `${c().title} · ` : ""}
                    {c().text.length} حرفاً
                    {c().truncated ? " (اقتُطع لطوله)" : ""}
                  </span>
                )}
              </Show>
            </div>

            <Show when={selected()}>
              <div class="flex items-start gap-2 rounded-xl bg-chip-light p-2 dark:bg-surface-dark">
                <p class="line-clamp-2 flex-1">
                  <span class="opacity-60">النص المحدد: </span>
                  {selected()}
                </p>
                <button
                  type="button"
                  aria-label="إزالة النص المحدد"
                  class="shrink-0 p-1 opacity-60"
                  onClick={() => setSelected("")}
                >
                  <X size={14} />
                </button>
              </div>
            </Show>
          </div>
        }
      />
    </>
  );
}
