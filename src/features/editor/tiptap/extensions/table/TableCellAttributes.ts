// Adds per-cell formatting to TableCell/TableHeader: text alignment (horizontal),
// vertical alignment, background, borders, minimum height and inner margins
// (padding). Every attribute renders as plain CSS on the <td>/<th> itself, so
// they survive HTML export, print/pagination, and round-trip cleanly through
// parseHTML.

import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";

export type CellTextAlign = "left" | "center" | "right" | "justify";
export type CellVerticalAlign = "top" | "middle" | "bottom";
export type CellBorderStyle = "none" | "solid" | "dashed" | "dotted" | "double";
export type CellBorderWidth = "thin" | "medium" | "thick";

const BORDER_WIDTH_PX: Record<CellBorderWidth, string> = {
  thin: "1px",
  medium: "2px",
  thick: "4px",
};
const PX_TO_BORDER_WIDTH: Record<string, CellBorderWidth> = {
  "1px": "thin",
  "2px": "medium",
  "4px": "thick",
};

// Reads one CSS property of an element's inline style. Falls back to the raw
// `style` attribute because a value that references a custom property, e.g.
// `var(--nova-bg-light, #D1D5DB)` ("section color" fills, see
// lib/sectionColors.ts), is not guaranteed to survive in `element.style`.
function inlineStyleProp(element: HTMLElement, prop: string): string | null {
  const viaCssom = element.style.getPropertyValue(prop).trim();
  if (viaCssom) return viaCssom;
  const raw = element.getAttribute("style");
  if (!raw) return null;
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, "i").exec(raw);
  return m ? m[1].trim() : null;
}

const alignmentAttributes = {
  textAlign: {
    default: null as CellTextAlign | null,
    parseHTML: (element: HTMLElement) =>
      (element.style.textAlign as CellTextAlign) || null,
    renderHTML: (attributes: { textAlign?: CellTextAlign | null }) => {
      if (!attributes.textAlign) return {};
      return { style: `text-align: ${attributes.textAlign}` };
    },
  },
  verticalAlign: {
    default: null as CellVerticalAlign | null,
    parseHTML: (element: HTMLElement) =>
      (element.style.verticalAlign as CellVerticalAlign) || null,
    renderHTML: (attributes: { verticalAlign?: CellVerticalAlign | null }) => {
      if (!attributes.verticalAlign) return {};
      return { style: `vertical-align: ${attributes.verticalAlign}` };
    },
  },
};

// Cell background color and border style/color. `null` for both border
// attributes falls back to the theme's default 1px border (set in
// editor.css) — only an explicit value overrides it, same "unset = default"
// convention the color pickers in FormatSheet already use elsewhere.
const styleAttributes = {
  backgroundColor: {
    default: null as string | null,
    parseHTML: (element: HTMLElement) => inlineStyleProp(element, "background-color"),
    renderHTML: (attributes: { backgroundColor?: string | null }) => {
      if (!attributes.backgroundColor) return {};
      return { style: `background-color: ${attributes.backgroundColor}` };
    },
  },
  borderStyle: {
    default: null as CellBorderStyle | null,
    parseHTML: (element: HTMLElement) =>
      (element.style.borderStyle as CellBorderStyle) || null,
    renderHTML: (attributes: { borderStyle?: CellBorderStyle | null }) => {
      if (!attributes.borderStyle) return {};
      return { style: `border-style: ${attributes.borderStyle}` };
    },
  },
  // Owns the `border-width` CSS property exclusively (borderStyle no
  // longer touches it) so the two never fight over the same declaration
  // when Tiptap merges each attribute's rendered style string. Falls
  // back to 3px for "double" automatically since a 1px double border is
  // visually indistinguishable from solid — an explicit width always
  // wins over that fallback.
  borderWidth: {
    default: null as CellBorderWidth | null,
    parseHTML: (element: HTMLElement) =>
      PX_TO_BORDER_WIDTH[element.style.borderWidth] ?? null,
    renderHTML: (attributes: {
      borderWidth?: CellBorderWidth | null;
      borderStyle?: CellBorderStyle | null;
    }) => {
      if (attributes.borderWidth) {
        return { style: `border-width: ${BORDER_WIDTH_PX[attributes.borderWidth]}` };
      }
      if (attributes.borderStyle === "double") {
        return { style: "border-width: 3px" };
      }
      return {};
    },
  },
  borderColor: {
    default: null as string | null,
    parseHTML: (element: HTMLElement) => inlineStyleProp(element, "border-color"),
    renderHTML: (attributes: { borderColor?: string | null }) => {
      if (!attributes.borderColor) return {};
      return { style: `border-color: ${attributes.borderColor}` };
    },
  },
};

// ─────────────────────────────────────────────────────────────────────
// Cell size: minimum height + inner margins (Word: Cell Margins)
// ─────────────────────────────────────────────────────────────────────
// Values are stored as plain numbers of CSS pixels (`null` = "not set", so the
// theme's default `padding: 6px 10px` and the content's natural height apply).
// A <td> treats `height` as a MINIMUM: the row still grows to fit its content,
// which is exactly Word's "At least" row-height rule and never clips text.

/** Smallest / largest value the UI offers. Pasted HTML is clamped to the same range. */
export const CELL_HEIGHT_RANGE = { min: 0, max: 600 } as const;
export const CELL_PADDING_RANGE = { min: 0, max: 80 } as const;

/** The theme's built-in padding (paged-print.css `padding: 6px 10px`), used by the UI as the starting point. */
export const CELL_DEFAULT_PADDING = { vertical: 6, horizontal: 10 } as const;

export type CellPaddingKey =
  | "paddingTop"
  | "paddingRight"
  | "paddingBottom"
  | "paddingLeft";

const PADDING_CSS: Record<CellPaddingKey, string> = {
  paddingTop: "padding-top",
  paddingRight: "padding-right",
  paddingBottom: "padding-bottom",
  paddingLeft: "padding-left",
};

/** "12px" -> 12, "9pt" -> 12, anything else (em, %, var(), calc()...) -> null. */
function parsePx(raw: string | null, range: { min: number; max: number }): number | null {
  if (!raw) return null;
  const m = /^(-?\d+(?:\.\d+)?)(px|pt)?$/i.exec(raw.trim());
  if (!m) return null;
  if (!m[2] && parseFloat(m[1]) !== 0) return null; // a bare number is only valid CSS for 0
  const n = parseFloat(m[1]) * (m[2]?.toLowerCase() === "pt" ? 96 / 72 : 1);
  if (!Number.isFinite(n)) return null;
  return Math.min(range.max, Math.max(range.min, Math.round(n * 10) / 10));
}

/** Builds one numeric px attribute that owns exactly one CSS property. */
function pxAttribute(
  name: string,
  cssProp: string,
  range: { min: number; max: number },
) {
  return {
    default: null as number | null,
    parseHTML: (element: HTMLElement) =>
      parsePx(inlineStyleProp(element, cssProp), range),
    renderHTML: (attributes: Record<string, unknown>) => {
      const v = attributes[name];
      if (typeof v !== "number" || !Number.isFinite(v)) return {};
      const clamped = Math.min(range.max, Math.max(range.min, v));
      return { style: `${cssProp}: ${clamped}px` };
    },
  };
}

// One attribute per CSS property (never the `padding` shorthand), so the four
// sides stay independent and never fight over one declaration when Tiptap
// merges each attribute's rendered style string.
const sizeAttributes = {
  cellHeight: pxAttribute("cellHeight", "height", CELL_HEIGHT_RANGE),
  paddingTop: pxAttribute("paddingTop", PADDING_CSS.paddingTop, CELL_PADDING_RANGE),
  paddingRight: pxAttribute("paddingRight", PADDING_CSS.paddingRight, CELL_PADDING_RANGE),
  paddingBottom: pxAttribute("paddingBottom", PADDING_CSS.paddingBottom, CELL_PADDING_RANGE),
  paddingLeft: pxAttribute("paddingLeft", PADDING_CSS.paddingLeft, CELL_PADDING_RANGE),
};

export const NovaTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...alignmentAttributes,
      ...styleAttributes,
      ...sizeAttributes,
    };
  },
});

export const NovaTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...alignmentAttributes,
      ...styleAttributes,
      ...sizeAttributes,
    };
  },
});
