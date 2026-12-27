// Diagrams are rendered with Pele (https://github.com/obsidianmd/pele):
// zero-dependency, Mermaid-syntax text -> themeable SVG, synchronous render.
// The file name/exports are kept so every caller (editor, A4 preview,
// print, lecture view) keeps working unchanged.
//
// Colors: Pele paints charts with --pele-series-1..8. We feed those from the
// 7 Nova heading colors, starting with the color of the section the diagram
// belongs to (see diagramSeriesOrder), so charts match their section.
import { mount, render } from "pele";
import type { NovaColor } from "../types/novaAst";
import { NOVA_COLOR_HEX, diagramSeriesOrder } from "./novaColors";

function escapeHtml(s: string) {
  return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
}

/**
 * Escapes a value that goes inside a double-quoted HTML attribute. The theme's
 * --pele-font contains "double quotes" ("Hacen Tunisia", ...): without this the
 * style="..." attribute ended right there and every --pele-series-* /
 * --pele-base-* after it was thrown away (charts fell back to Pele's default
 * #4c78a8 blue).
 */
function escapeAttr(s: string) {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}


/** Inline CSS variables for one diagram. `accent` = color of the section it sits in. */
function peleTheme(accent?: NovaColor | null, forPrint = false): string {
  // Always the LIGHT values (print-safe). Dark mode is applied live by CSS in
  // paged-print.css (.dark .pele), from the palette tokens + the --pele-base-* hues.
  const vars: Record<string, string> = {
    "--pele-bg": "transparent",
    "--pele-fg": "#0f172a",
    "--pele-muted": "#64748b",
    "--pele-line": "#475569",
    "--pele-surface": "#ffffff",
    "--pele-surface-alt": "#f1f5f9",
    "--pele-border": "#cbd5e1",
    "--pele-accent": NOVA_COLOR_HEX[accent ?? "blue"],
    "--pele-base-accent": NOVA_COLOR_HEX[accent ?? "blue"],
    // Keep diagram text metrics stable regardless of user-selected app font.
    "--pele-font": '"Hacen Tunisia", "OoredooArabic-Heavy", "NovaHeading", "Readex Pro Variable", sans-serif',
    "--pele-radius": "10px",
  };
  // Series 1 = the color of the section the diagram sits in; series 2-7 = the
  // other Nova colors in an easy-to-tell-apart order; series 8 wraps to 1.
  const order = diagramSeriesOrder(accent);
  for (let i = 0; i < 8; i++) {
    vars[`--pele-series-${i + 1}`] = NOVA_COLOR_HEX[order[i % order.length]];
    vars[`--pele-base-${i + 1}`] = vars[`--pele-series-${i + 1}`];
  }
  if (forPrint) vars["--pele-bg"] = "#ffffff";
  return Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";");
}

/** Section color = data-color of the closest previous level-1 heading. */
export function sectionColorOf(el: Element): NovaColor | null {
  let node: Element | null = el;
  while (node) {
    let sib = node.previousElementSibling;
    while (sib) {
      if (sib.tagName === "H1" && sib.getAttribute("data-color")) {
        return sib.getAttribute("data-color") as NovaColor;
      }
      sib = sib.previousElementSibling;
    }
    node = node.parentElement;
  }
  return null;
}

export async function renderDiagramToSvg(
  code: string,
  forPrint = false,
  accent?: NovaColor | null,
): Promise<string> {
  const src = code.trim();
  if (src === "") return "";

  try {
    // Pele's render() returns an object ({ svg, ... }), not a string.
    const result: unknown = render(src, {
      ...(forPrint
        ? {}
        : {
            responsive: true,
            maxWidth: Math.max(240, window.innerWidth - 48),
            autoDirection: true,
            directionBreakpoint: 640,
          }),
      padding: 24,
    });
    const svg =
      typeof result === "string" ? result : (result as { svg?: string })?.svg;
    if (!svg) throw new Error("empty diagram");
    return `<div class="pele${forPrint ? " pele-print" : ""}" style="${escapeAttr(peleTheme(accent, forPrint))}">${svg}</div>`;
  } catch {
    return `<pre style="
            color: var(--destructive);
            background: color-mix(in srgb, var(--destructive) 12%, var(--card));
            padding: 12px;
            border-radius: 6px;
            font-size: 13px;
            white-space: pre-wrap;
            overflow-x: auto;
          ">${escapeHtml(code)}</pre>`;
  }
}

// Shared bounded LRU caches across editor A4 breaks, A4 preview, and print
// so long editing sessions don't accumulate unlimited SVG strings in RAM.
const MAX_SVG_CACHE_ENTRIES = 60;
const MAX_SIZE_CACHE_ENTRIES = 120;
const svgCache = new Map<string, string>();
const sizeCache = new Map<string, { w: number; h: number }>();

function lruGet<V>(cache: Map<string, V>, key: string): V | undefined {
  const hit = cache.get(key);
  if (hit === undefined) return undefined;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function lruSet<V>(cache: Map<string, V>, key: string, value: V, maxEntries: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxEntries) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function cacheKey(code: string, forPrint: boolean, accent?: NovaColor | null): string {
  return `${forPrint ? "p" : "s"}|${accent ?? ""}|${code.trim()}`;
}

function extractSvgSize(svgHtml: string): { w: number; h: number } | null {
  const vb = svgHtml.match(/viewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (vb) {
    const w = parseFloat(vb[1]);
    const h = parseFloat(vb[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return { w, h };
  }
  const wm = svgHtml.match(/\bwidth=["']([\d.]+)(?:px)?["']/i);
  const hm = svgHtml.match(/\bheight=["']([\d.]+)(?:px)?["']/i);
  if (wm && hm) {
    const w = parseFloat(wm[1]);
    const h = parseFloat(hm[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return { w, h };
  }
  return null;
}

export function clearDiagramCache(): void {
  svgCache.clear();
  sizeCache.clear();
}

export async function renderDiagramToSvgCached(
  code: string,
  forPrint = false,
  accent?: NovaColor | null,
): Promise<string> {
  const key = cacheKey(code, forPrint, accent);
  const hit = lruGet(svgCache, key);
  if (hit !== undefined) return hit;
  const html = await renderDiagramToSvg(code, forPrint, accent);
  lruSet(svgCache, key, html, MAX_SVG_CACHE_ENTRIES);
  const sz = extractSvgSize(html);
  if (sz) lruSet(sizeCache, key, sz, MAX_SIZE_CACHE_ENTRIES);
  return html;
}

/**
 * Lightweight placeholder box preserving the diagram's real aspect ratio so
 * Paged.js can paginate accurately on low-end phones without walking heavy SVGs.
 */
export async function renderDiagramPlaceholder(
  code: string,
  forPrint = true,
  accent?: NovaColor | null,
  maxHeightPx?: number | null,
): Promise<string> {
  const key = cacheKey(code, forPrint, accent);
  let sz = lruGet(sizeCache, key);
  if (!sz) {
    const html = await renderDiagramToSvgCached(code, forPrint, accent);
    sz = lruGet(sizeCache, key) ?? extractSvgSize(html) ?? { w: 600, h: 260 };
  }
  const aspect = `${sz.w} / ${sz.h}`;
  const maxH = maxHeightPx && Number.isFinite(maxHeightPx) && maxHeightPx > 0
    ? `max-height:${maxHeightPx}px;`
    : "max-height:23cm;";
  const borderColor = NOVA_COLOR_HEX[accent ?? "blue"];
  return `<div class="diagram-placeholder" style="width:100%;aspect-ratio:${aspect};${maxH}border:1.5px dashed ${borderColor};border-radius:10px;background:#f8fafc;display:flex;align-items:center;justify-content:center;color:#475569;font-size:12pt;font-family:'OoredooArabic-Heavy',sans-serif;box-sizing:border-box;">مخطط (وضع سريع)</div>`;
}

export async function renderAllDiagramsInContainer(
  container: HTMLElement,
  forPrint = false,
  options?: { placeholder?: boolean },
) {
  const elements = container.querySelectorAll<HTMLElement>('[data-type="diagram"], [data-type="mermaid"]');
  const usePlaceholder = Boolean(options?.placeholder);

  for (const element of elements) {
    const code =
      element.getAttribute("data-content") || element.textContent || "";
    if (code.trim() === "") continue;

    if (forPrint) {
      const accent = sectionColorOf(element);
      if (usePlaceholder) {
        const mhRaw = Number(element.getAttribute("data-max-height"));
        const maxH = Number.isFinite(mhRaw) && mhRaw > 0 ? mhRaw : null;
        element.innerHTML = await renderDiagramPlaceholder(code, true, accent, maxH);
      } else {
        element.innerHTML = await renderDiagramToSvgCached(code, true, accent);
      }
    } else {
      element.innerHTML = `<div class="pele" dir="rtl" style="${escapeAttr(peleTheme(sectionColorOf(element)))}"></div>`;
      const pele = element.querySelector<HTMLElement>(".pele");
      if (pele) {
        mount(pele, code, { zoom: false, padding: 24 });
      }
    }
    element.classList.add("diagram-rendered");
  }
}
