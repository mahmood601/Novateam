/**
 * aiAssist.ts
 * ───────────
 * منطق مساعد الذكاء الاصطناعي داخل المحرر (بلا واجهة).
 *
 * الفكرة بثلاث خطوات:
 *   1) captureTarget : نلتقط النص المحدد "كما هو" بصيغة Markdown (مع حدوده).
 *   2) runAssist     : نرسله مع تعليمة إلى النموذج ونستلم Markdown.
 *   3) applyResult   : ندخل الناتج مكان المحدد (أو تحته) بخطوة تراجع واحدة.
 *
 * مهم: هذا الملف يستخدم sendWithUserKey فقط، أي مفتاح المستخدم وحده، ولا
 * علاقة له بـ sendToGemini ولا بمفتاح نوفا ولا ببرومبت الأسئلة.
 * البرومبت أدناه خاص بالمحرر.
 */

import type { Editor, JSONContent } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
// يحمّل أنواع editor.markdown وخيار contentType (تعريفات @tiptap/markdown)
import type {} from "@tiptap/markdown";
import { sendWithUserKey, type AIResult } from "../../shared/services/ai";

// ─────────────────────────────────────────────────────────────────────
// البرومبت الخاص بالمحرر
// ─────────────────────────────────────────────────────────────────────

/**
 * الأشكال التي يفهمها المحرر داخل Markdown. أضف هنا أي شكل جديد (مثل
 * بنية compare الداخلية) بعد أن تتأكد منها، وسيعرفه النموذج فوراً.
 */
export const SHAPES_SPEC = `
الأشكال (كتلة تبدأ بسطر ":::الاسم عنوان" وتنتهي بسطر ":::" وحده):
- خطوات متسلسلة:
:::steps العنوان
- الخطوة الأولى
- الخطوة الثانية
:::
- بطاقات (عناصر متوازية، cols من 1 إلى 3):
:::cards cols=2 العنوان
- عنصر
- عنصر
:::
- نقاط مختصرة:
:::chips العنوان
- نقطة
- نقطة
:::
- مقارنة: إطار بعنوان يحوي جدول Markdown واحداً (الصف الأول رأس الجدول):
:::compare العنوان
| الصفة | العنصر الأول | العنصر الثاني |
|---|---|---|
| صفة | قيمة | قيمة |
:::
- حالة سريرية:
:::case العنوان
نص الحالة
:::
- ملخص:
:::summary العنوان
نقاط أو فقرة موجزة
:::
- ملاحظات بارزة، والنوع واحد من: note, info, tip, important, warning, danger.
  العنوان إلزامي دائماً:
:::important العنوان
نص الملاحظة
:::
`.trim();

export const EDITOR_SYSTEM_PROMPT = `أنت مساعد تنسيق داخل محرر محاضرات طبية. مهمتك الوحيدة تنفيذ التعليمة على النص الذي يعطيه المستخدم وإرجاع النتيجة بصيغة Markdown فقط.

قواعد صارمة، لا تخالفها أبداً:
1. لا تضف أي معلومة غير موجودة في النص، ولا تحذف معلومة، ولا تغيّر رقماً أو جرعة أو نسبة أو اسم مرض أو دواء. إن طُلب التلخيص فاحذف التفاصيل الثانوية فقط ولا تخترع شيئاً.
2. اكتب بنفس لغة النص. أبقِ المصطلحات الإنكليزية كما هي ولا تترجمها.
3. أعد Markdown فقط: بلا مقدمة ولا خاتمة ولا شرح، ولا تحيط الناتج بعلامات \`\`\`.
4. أي صورة أو معادلة أو مخطط (سطر يبدأ بـ ![ أو $$ أو \`\`\`) انسخه حرفياً كما هو.
5. إن تعذّر تنفيذ التعليمة دون كسر القواعد السابقة فأعد النص الأصلي كما هو.

الصيغ التي يفهمها المحرر (استعمل هذه فقط):
- عناوين من # إلى ######، **عريض**، *مائل*، قوائم نقطية (-) ومرقمة (1.)، جداول Markdown.
${SHAPES_SPEC}`;

// ─────────────────────────────────────────────────────────────────────
// الأوامر الجاهزة
// ─────────────────────────────────────────────────────────────────────

export type AiPreset = { id: string; label: string; instruction: string };

export const AI_PRESETS: AiPreset[] = [
  {
    id: "steps",
    label: "خطوات مرقمة",
    instruction:
      "حوّل النص إلى خطوات متسلسلة داخل شكل :::steps بعنوان قصير مناسب، باستخدام قائمة نقطية مسطّحة (- ) كل خطوة فيها جملة موجزة لأن المحرر يرقّم الخطوات تلقائياً.",
  },
  {
    id: "table",
    label: "مقارنة",
    instruction:
      "حوّل النص إلى مقارنة داخل شكل :::compare بعنوان قصير مناسب، يحوي جدول Markdown: العمود الأول للصفات، ولكل عنصر مقارَن عمود. ضع كل معلومة في خليتها الصحيحة.",
  },
  {
    id: "bullets",
    label: "قائمة نقطية",
    instruction: "حوّل النص إلى قائمة نقطية موجزة وواضحة.",
  },
  {
    id: "cards",
    label: "بطاقات",
    instruction:
      "حوّل النص إلى بطاقات داخل شكل :::cards بعنوان مناسب، كل عنصر متوازٍ في بطاقة.",
  },
  {
    id: "callout",
    label: "ملاحظة بارزة",
    instruction:
      "اعرض النص داخل ملاحظة بارزة، واختر النوع الأنسب (note, info, tip, important, warning, danger) مع عنوان قصير.",
  },
  {
    id: "summarize",
    label: "لخّص",
    instruction:
      "لخّص النص باختصار شديد مع الحفاظ على كل المعلومات الأساسية، بشكل نقاط.",
  },
  {
    id: "fix",
    label: "تصحيح لغوي",
    instruction:
      "صحّح الأخطاء الإملائية والنحوية وعلامات الترقيم فقط، دون تغيير المعنى ولا إعادة الصياغة ولا الترتيب.",
  },
];

// ─────────────────────────────────────────────────────────────────────
// 1) التقاط المحدد
// ─────────────────────────────────────────────────────────────────────

export const MAX_SELECTION_CHARS = 12000;

const LIST_TYPES = new Set(["bulletList", "orderedList", "taskList"]);

export type AiTarget = {
  /** حدود الاستبدال (قد تُوسَّع لتغطي الكتل كاملة). */
  from: number;
  to: number;
  /** صحيح إذا كان المحدد كتلة أو أكثر كاملة (فنستبدلها كلها بنظافة). */
  wholeBlocks: boolean;
  markdown: string;
  /** نص المحدد العادي، لنتأكد قبل التطبيق أنه لم يتغير. */
  plain: string;
};

function toMarkdown(
  editor: Editor,
  from: number,
  to: number,
  listWrapper: string | null,
): string {
  const slice = editor.state.doc.slice(from, to);
  let content = (slice.content.toJSON() ?? []) as JSONContent[];
  if (!content.length) return "";
  // تحديد داخل فقرة واحدة يعطي نصاً بلا فقرة تحيط به
  if (content[0].type === "text") {
    content = [{ type: "paragraph", content }];
  }
  // عناصر قائمة بلا قائمة تحيط بها
  if (listWrapper && content[0].type === "listItem") {
    content = [{ type: listWrapper, content }];
  }
  const manager = editor.markdown;
  if (!manager) return editor.state.doc.textBetween(from, to, "\n\n");
  return manager.serialize({ type: "doc", content }).trim();
}

/**
 * يلتقط النص المحدد. يُرجع null إذا لم يكن هناك تحديد نصي
 * (خلايا جدول أو صورة أو شكل محدد كعقدة لا تُعالَج هنا).
 */
export function captureTarget(editor: Editor): AiTarget | null {
  const sel = editor.state.selection;
  if (!(sel instanceof TextSelection) || sel.empty) return null;

  const { doc } = editor.state;
  const { $from, $to } = sel;
  let from = sel.from;
  let to = sel.to;
  let wholeBlocks = false;
  let listWrapper: string | null = null;

  const coversWholeTextblocks =
    $from.parent.isTextblock &&
    $to.parent.isTextblock &&
    $from.parentOffset === 0 &&
    $to.parentOffset === $to.parent.content.size;

  if (coversWholeTextblocks) {
    const range = $from.blockRange($to);
    if (range) {
      const d = range.depth;
      const direct = $from.depth === d + 1 && $to.depth === d + 1;
      const listItems =
        LIST_TYPES.has($from.node(d).type.name) &&
        $from.depth === d + 2 &&
        $to.depth === d + 2;
      if (direct || listItems) {
        // حدود الكتل: من بداية أولها إلى نهاية آخرها (عناصر القائمة
        // المحددة فقط، لا القائمة كلها)
        from = $from.before(d + 1);
        to = $to.after(d + 1);
        wholeBlocks = true;
        if (listItems) listWrapper = $from.node(d).type.name;
      }
    }
  }

  const plain = doc.textBetween(from, to, "\n");
  if (!plain.trim()) return null;
  return {
    from,
    to,
    wholeBlocks,
    markdown: toMarkdown(editor, from, to, listWrapper),
    plain,
  };
}

// ─────────────────────────────────────────────────────────────────────
// 2) التنفيذ
// ─────────────────────────────────────────────────────────────────────

/** يزيل سياج ```markdown الذي يلفّ الناتج كله إن أضافه النموذج. */
export function cleanModelOutput(text: string): string {
  let out = text.trim();
  const fenced = /^```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n```$/i.exec(out);
  if (fenced) out = fenced[1].trim();
  return out;
}

export async function runAssist(
  target: AiTarget,
  instruction: string,
  signal?: AbortSignal,
): Promise<AIResult> {
  const user = `التعليمة: ${instruction.trim()}

النص (Markdown):
<<<
${target.markdown}
>>>`;

  const r = await sendWithUserKey({
    system: EDITOR_SYSTEM_PROMPT,
    user,
    signal,
  });
  if (!r.ok) return r;
  const text = cleanModelOutput(r.text);
  if (!text)
    return { ok: false, reason: "error", message: "رجع النموذج نصاً فارغاً" };
  return { ok: true, text };
}

// ─────────────────────────────────────────────────────────────────────
// 3) التطبيق
// ─────────────────────────────────────────────────────────────────────

export type ApplyMode = "replace" | "below";

/**
 * يدخل الناتج. خطوة واحدة في سجل التراجع (Ctrl+Z يعيد الأصل).
 * "stale" = تغيّر النص المحدد أثناء انتظار النموذج، فلا نكتب فوق شيء مختلف.
 */
export function applyResult(
  editor: Editor,
  target: AiTarget,
  markdown: string,
  mode: ApplyMode,
): "ok" | "stale" | "failed" {
  const { doc } = editor.state;
  if (
    target.to > doc.content.size ||
    doc.textBetween(target.from, target.to, "\n") !== target.plain
  ) {
    return "stale";
  }

  const chain = editor.chain().focus();
  if (mode === "replace") {
    // تحديد جزء من جملة والناتج فقرة واحدة: ندخله كنص داخل الجملة نفسها،
    // وإلا انقسمت الفقرة الأصلية إلى ثلاث.
    const blocks = target.wholeBlocks
      ? []
      : (editor.markdown?.parse(markdown).content ?? []);
    if (
      blocks.length === 1 &&
      blocks[0].type === "paragraph" &&
      blocks[0].content?.length
    ) {
      chain.insertContentAt(
        { from: target.from, to: target.to },
        blocks[0].content,
      );
    } else {
      chain.insertContentAt({ from: target.from, to: target.to }, markdown, {
        contentType: "markdown",
      });
    }
  } else {
    const at = target.wholeBlocks
      ? target.to
      : (() => {
          const $to = doc.resolve(target.to);
          return $to.parent.isTextblock ? $to.after($to.depth) : target.to;
        })();
    chain.insertContentAt(at, markdown, { contentType: "markdown" });
  }

  try {
    return chain.run() ? "ok" : "failed";
  } catch {
    return "failed";
  }
}

/**
 * نص المعاينة: Markdown العادي يُعرض كما هو، أما أسطر ":::" الخاصة
 * بالأشكال فنحوّلها إلى عنوان عريض كي لا تظهر كرموز غريبة.
 */
export function previewMarkdown(md: string): string {
  return md
    .replace(/^:::[ \t]*$/gm, "")
    .replace(
      /^:::[a-z]+(?:[ \t]+\{[^}\n]*\})?(?:[ \t]+cols=\d)?[ \t]*(.*)$/gm,
      (_m, title: string) => (title.trim() ? `**${title.trim()}**\n` : ""),
    );
}
