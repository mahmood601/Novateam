// Shared by the print page (LecturePrint.tsx) and the editor's A4 mode
// (a4Preview.ts), so both paginate with EXACTLY the same rules.

/** Manual page break: `:::pagebreak :::` renders as <div class="nova-page-break">. */
export const PAGE_BREAK_CSS = `.nova-page-break {
  break-after: page;
  height: 0;
  margin: 0;
  padding: 0;
  border: 0;
}`;

/** Same stylesheet the print page uses. */
export const PAGED_PRINT_CSS_URL = new URL("/print/paged-print.css", import.meta.url).href;

/**
 * Paged.js only starts a new page on the element carrying
 * data-previous-break-after (normally stamped from the CSS rule). Stamp it
 * ourselves so manual page breaks don't depend on CSS parsing succeeding.
 */
export function stampPageBreaks(root: ParentNode) {
  root.querySelectorAll<HTMLElement>(".nova-page-break").forEach((el) => {
    el.setAttribute("data-break-after", "page");
    el.nextElementSibling?.setAttribute("data-previous-break-after", "page");
  });
}


/**
 * Summary cover — an EXTRA stylesheet, injected only when the summary cover is
 * chosen. The base template (/print/paged-print.css) is left untouched: this only
 * adds rules scoped to `.cover-summary`, and reuses the base classes
 * (.header-box, .logos-box, .nova-logo, .team-box, .tartous-logo) as they are.
 */
export const SUMMARY_COVER_CSS = `
.cover.cover-summary {
  justify-content: flex-start;
  align-items: center;
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}
.cover-summary .sum-top {
  width: 100%;
  height: 112mm;
  background: #d6ebff;
  border-radius: 0 0 60mm 60mm;
  display: flex;
  justify-content: center;
  padding-top: 18mm;
}
.cover-summary .sum-top .header-box { top: 0; }
.cover-summary .sum-title {
  position: relative;
  z-index: 10;
  width: 15cm;
  margin-top: -12mm;
  background: linear-gradient(to right, #ec008c, #991f60);
  color: #fff;
  border-radius: 10pt;
  padding: 14pt 18pt;
  text-align: center;
  font-size: 30pt;
  font-family: "NovaHeading", sans-serif;
}
.cover-summary .sum-lecture {
  margin-top: 16mm;
  width: 16cm;
  text-align: center;
  color: #991f60;
  font-size: 26pt;
  font-family: "OoredooArabic-Heavy", sans-serif;
}
.cover-summary .sum-lecture small {
  display: block;
  font-size: 15pt;
  color: #000;
  margin-bottom: 4pt;
}
.cover-summary .sum-card {
  margin-top: auto;
  margin-bottom: 25mm;
  width: 15cm;
  border: 3pt solid #991f60;
  border-radius: 14pt;
  padding: 12pt 18pt;
  display: flex;
  flex-direction: column;
  gap: 8pt;
  font-family: "OoredooArabic-Heavy", sans-serif;
  font-size: 15pt;
  color: #000;
}
.cover-summary .sum-row {
  display: flex;
  justify-content: space-between;
  gap: 12pt;
}
.cover-summary .sum-row > span { color: #991f60; }
`;


/**
 * Print fixes — an EXTRA stylesheet always injected after the base template
 * (paged-print.css itself stays untouched).
 *
 * 1) print-color-adjust: the base template only sets it on `.paged-output *`
 *    (a class the container never had), so browser print dropped every
 *    background → white numbers on coloured shapes (cover page count, card
 *    numbers…) vanished. Applying it to all Paged.js pages fixes it.
 * 2) cover page count: it was the first flex item, i.e. on the right,
 *    hidden under the white info card. Pin it to the left side of the box.
 */
export const NOVA_PRINT_FIXES_CSS = `
.pagedjs_pages,
.pagedjs_pages * {
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}
.footer-box .footer-pages-number {
  position: absolute;
  left: 0;
  top: 0;
  height: 100%;
  width: 4cm;
}
`;

/**
 * Fallback used only if the first layout pass lost the end of the lecture:
 * lets tall rows / shapes split across pages instead of stalling pagination.
 */
export const RELAXED_BREAKS_CSS = `
.lecture-body tr,
.lecture-body td,
.lecture-body th,
.lecture-body [class^="nova-"],
.lecture-body [class*=" nova-"] {
  break-inside: auto !important;
  page-break-inside: auto !important;
}
`;
