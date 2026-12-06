/**
 * lectureAiContext.ts
 * ───────────────────
 * يحوّل المحاضرة المعروضة (DOM) إلى نص نظيف يُرسل للنموذج كسياق.
 *
 * لماذا من الـ DOM وليس من JSON المحاضرة؟ لأن الصفحة تعرض أصلاً HTML جاهزاً
 * من الكاش المحلي، فلا نحتاج Tiptap ولا شبكة، ويطابق السياقُ ما يراه الطالب.
 *
 * الخطوات:
 *   1) domToBlocks      : المحاضرة -> قائمة كتل (عناوين وفقرات وعناصر قوائم)
 *   2) currentHeading   : أي عنوان يقرؤه الطالب الآن (بحسب التمرير)
 *   3) buildLectureContext : "القسم الحالي" أو "المحاضرة كاملة" مع سقف للحجم
 */

export type Scope = "section" | "full";

export type Block = {
  /** 1..6 للعنوان، 0 لغيره */
  level: number;
  text: string;
  /** عنصر العنوان (للعناوين فقط) لنقيس موضعه عند التمرير */
  el: Element | null;
};

export type LectureContext = {
  /** عنوان القسم الحالي إن وُجد */
  title: string;
  text: string;
  truncated: boolean;
  /** طول النص قبل الاقتطاع */
  totalChars: number;
};

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "SVG", "CANVAS", "BUTTON", "NOSCRIPT"]);
const BLOCK_TAGS = new Set([
  "P", "LI", "TR", "BLOCKQUOTE", "PRE", "DIV", "UL", "OL", "TABLE",
  "FIGCAPTION", "SECTION", "ARTICLE", "TBODY", "THEAD",
]);

function shouldSkip(el: Element): boolean {
  if (SKIP_TAGS.has(el.tagName.toUpperCase())) return true;
  // KaTeX يكتب المعادلة مرتين (MathML + HTML): نكتفي بإهمال نسخة العرض
  if (el.classList.contains("katex-html")) return true;
  // المخططات رسوم لا نصّ مفيد فيها
  const type = el.getAttribute("data-type");
  return type === "diagram" || type === "mermaid";
}

export function domToBlocks(root: Element): Block[] {
  const blocks: Block[] = [];
  let buf = "";

  const flush = () => {
    const t = buf
      .replace(/[ \t\u00a0]+/g, " ")
      .replace(/ ?\n ?/g, "\n")
      .replace(/\n{2,}/g, "\n")
      .trim();
    if (t) blocks.push({ level: 0, text: t, el: null });
    buf = "";
  };

  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      buf += node.textContent ?? "";
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (shouldSkip(el)) return;
    const tag = el.tagName.toUpperCase();

    const heading = /^H([1-6])$/.exec(tag);
    if (heading) {
      flush();
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) blocks.push({ level: Number(heading[1]), text, el });
      return;
    }
    if (tag === "BR") {
      buf += "\n";
      return;
    }
    if (tag === "TD" || tag === "TH") {
      el.childNodes.forEach(walk);
      buf += " | ";
      return;
    }

    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) flush();
    if (tag === "LI") buf += "- ";
    el.childNodes.forEach(walk);
    if (isBlock) flush();
  };

  walk(root);
  flush();
  return blocks;
}

export function blocksToText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.level ? `${"#".repeat(b.level)} ${b.text}` : b.text))
    .join("\n");
}

/**
 * فهرس العنوان الذي يقرؤه الطالب الآن: آخر عنوان وصل رأسه إلى أعلى
 * منطقة التمرير (أو تجاوزها). -1 إن لم توجد عناوين.
 */
export function currentHeadingIndex(
  blocks: Block[],
  scroller: Element | null,
  offsetPx = 100,
): number {
  const top = scroller?.getBoundingClientRect().top ?? 0;
  let found = -1;
  for (let i = 0; i < blocks.length; i++) {
    const el = blocks[i].el;
    if (!el) continue;
    if (found === -1) found = i; // على الأقل أول عنوان
    if (el.getBoundingClientRect().top - top <= offsetPx) found = i;
    else break;
  }
  return found;
}

function cut(text: string, cap: number): { text: string; truncated: boolean } {
  if (text.length <= cap) return { text, truncated: false };
  const slice = text.slice(0, cap);
  const nl = slice.lastIndexOf("\n");
  return { text: nl > cap * 0.7 ? slice.slice(0, nl) : slice, truncated: true };
}

export function buildLectureContext(
  root: Element,
  opts: { scope: Scope; cap: number; scroller?: Element | null },
): LectureContext {
  const blocks = domToBlocks(root);
  const idx = currentHeadingIndex(blocks, opts.scroller ?? null);
  const title = idx >= 0 ? blocks[idx].text : "";

  let chosen = blocks;
  if (opts.scope === "section" && idx >= 0) {
    // من العنوان الحالي حتى العنوان التالي من نفس المستوى أو أعلى
    const level = blocks[idx].level;
    let end = blocks.length;
    for (let i = idx + 1; i < blocks.length; i++) {
      if (blocks[i].level && blocks[i].level <= level) {
        end = i;
        break;
      }
    }
    chosen = blocks.slice(idx, end);
  }

  const full = blocksToText(chosen);
  const { text, truncated } = cut(full, opts.cap);
  return { title, text, truncated, totalChars: full.length };
}
