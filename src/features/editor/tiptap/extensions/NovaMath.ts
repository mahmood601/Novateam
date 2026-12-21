// Math formulas (LaTeX → KaTeX) for the lecture editor.
//
// Why this file exists, in three parts:
//
// 1) `NovaInlineMath` / `NovaBlockMath` — Tiptap's official math nodes,
//    configured for this app (KaTeX options, click-to-edit hook).
//
// 2) `addNovaMath(html)` — the extension's `renderHTML` only writes an EMPTY
//    <span data-type="inline-math" data-latex="..."> (the formula is drawn by a
//    node view, which only exists inside a live editor). Reading mode, print
//    and the A4 preview all start from `editor.getHTML()`, so without this
//    step they would show blank gaps. Same family as addNovaStepNumbers: a
//    small pass over the generated HTML before it is displayed.
//
// 3) `renderMathPreview` — live preview used by the "edit formula" sheet.
//
// KaTeX CSS (and its fonts) is imported HERE, so every screen that shows
// formulas gets it just by importing this module.
import "katex/dist/katex.min.css";
import "./NovaMath.css";
import katex, { type KatexOptions } from "katex";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";

/** Shortcuts available in every formula: \R → ℝ, \N → ℕ ... */
const MACROS: Record<string, string> = {
  "\\R": "\\mathbb{R}",
  "\\N": "\\mathbb{N}",
  "\\Z": "\\mathbb{Z}",
  "\\Q": "\\mathbb{Q}",
  "\\C": "\\mathbb{C}",
};

const baseOptions = (displayMode: boolean): KatexOptions => ({
  displayMode,
  // A bad formula is drawn as red source text instead of throwing and
  // breaking the whole document.
  throwOnError: false,
  // "html" only: the default also emits MathML, which would be stripped by
  // sanitizeHtml (its profile has no MathML) and leave the TeX source visible
  // next to the formula. A screen-reader label is added in addNovaMath instead.
  output: "html",
  // Arabic letters inside a formula are allowed (KaTeX would only warn).
  strict: "ignore",
  // Never allow \href / \includegraphics / \url from pasted or AI-made text.
  trust: false,
  // KaTeX mutates `macros` when a formula uses \gdef, so each render gets its own copy.
  macros: { ...MACROS },
});

// ── 1) The Tiptap extension ──────────────────────────────────────────

export type MathEditRequest = {
  kind: "inline" | "block";
  latex: string;
  /** Document position of the clicked math node. */
  pos: number;
};

let editHandler: ((req: MathEditRequest) => void) | null = null;

/**
 * The extension list is a module-level constant, but the edit dialog belongs
 * to the editor component. The component registers itself here; the returned
 * function unregisters it (call it from onCleanup).
 */
export function setMathEditHandler(fn: (req: MathEditRequest) => void): () => void {
  editHandler = fn;
  return () => {
    if (editHandler === fn) editHandler = null;
  };
}

// InlineMath / BlockMath are configured one by one (instead of the bundled
// `Mathematics`, which gives BOTH nodes the same katexOptions) because the
// block formula needs `displayMode: true` and the inline one must not have it.
// The stock Markdown reader for `$...$` grabs ANY pair of dollar signs, so plain
// text such as "تكلفة $5 ثم $9" became broken formulas on import. These are the
// Pandoc rules instead: the opening `$` must be followed by a non-space, the
// closing `$` must be preceded by a non-space and must not be followed by a
// digit. Prices stay text; `$x^2$` and `$\\frac{a}{b}$` are still formulas.
const SafeInlineMath = InlineMath.extend({
  markdownTokenizer: {
    name: "inlineMath",
    level: "inline" as const,
    start: (src: string) => src.indexOf("$"),
    tokenize: (src: string) => {
      const match = src.match(/^\$(?=[^\s$])([^$\n]*?[^\s$])\$(?![\d$])/);
      if (!match) return undefined;
      return { type: "inlineMath", raw: match[0], latex: match[1].trim() };
    },
  },
});

const SafeBlockMath = BlockMath.extend({
  group: "block",
  markdownTokenizer: {
    name: "blockMath",
    level: "block" as const,
    start: (src: string) => src.indexOf("$$"),
    tokenize: (src: string) => {
      const multi = src.match(/^\$\$[ \t]*\n([\s\S]+?)\n[ \t]*\$\$(?:[ \t]*\n|$)/);
      const single = !multi
        ? src.match(/^\$\$([^$\n]+?)\$\$(?:[ \t]*\n|$)/)
        : null;
      const match = multi ?? single;
      if (!match) return undefined;
      return {
        type: "blockMath",
        raw: match[0],
        latex: match[1].trim(),
      };
    },
  },
});

export const NovaInlineMath = SafeInlineMath.configure({
  katexOptions: baseOptions(false),
  onClick: (node, pos) =>
    editHandler?.({ kind: "inline", latex: String(node.attrs.latex ?? ""), pos }),
});

export const NovaBlockMath = SafeBlockMath.configure({
  katexOptions: baseOptions(true),
  onClick: (node, pos) =>
    editHandler?.({ kind: "block", latex: String(node.attrs.latex ?? ""), pos }),
});

// ── 2) Reading / print / A4: turn data-latex into real formulas ──────

function renderInto(el: HTMLElement, block: boolean) {
  const latex = el.getAttribute("data-latex") ?? "";
  el.classList.add("tiptap-mathematics-render");
  // output:"html" has no MathML, so give assistive tech the source instead.
  el.setAttribute("role", "math");
  el.setAttribute("aria-label", latex);
  try {
    el.innerHTML = katex.renderToString(latex, baseOptions(block));
    el.classList.remove("math-error");
  } catch {
    el.textContent = latex;
    el.classList.add("math-error");
  }
}

/** Fills every empty math placeholder in `html` with its rendered formula. */
export function addNovaMath(html: string): string {
  // Fast path: most lectures have no formulas, skip the extra HTML parse.
  if (!html.includes("-math")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc
    .querySelectorAll<HTMLElement>('[data-type="inline-math"], [data-type="block-math"]')
    .forEach((el) => renderInto(el, el.getAttribute("data-type") === "block-math"));
  return doc.body.innerHTML;
}

// ── 3) Live preview inside the edit sheet ────────────────────────────

/** KaTeX output for the preview box ("" for an empty formula). Safe to use as innerHTML. */
export function renderMathPreview(latex: string, block: boolean): string {
  if (!latex.trim()) return "";
  try {
    return katex.renderToString(latex, baseOptions(block));
  } catch {
    return "";
  }
}