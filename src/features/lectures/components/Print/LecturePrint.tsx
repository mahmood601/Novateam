// features/lectures/components/Print/LecturePrint.tsx

import { onSettled, onCleanup, createSignal, createEffect, Show } from "solid-js";
import { Editor, JSONContent } from "@tiptap/core";

import { renderAllDiagramsInContainer } from "@/features/editor/lib/diagram-renderer";
import { addNovaCardNumbers } from "@/features/editor/tiptap/extensions/NovaCards";
import { addNovaStepNumbers } from "@/features/editor/tiptap/extensions/NovaShapes";
import { addNovaMath } from "@/features/editor/tiptap/extensions/NovaMath";
import { extensionsArr } from "@/features/editor/tiptap/extensions/extensionsArr";
import {
  PAGE_BREAK_CSS,
  NOVA_PRINT_FIXES_CSS,
  PAGED_PRINT_CSS_URL,
  RELAXED_BREAKS_CSS,
  SUMMARY_COVER_CSS,
  restoreSplitTableColgroups,
  stampPageBreaks,
} from "@/features/editor/lib/pagedShared";
import {
  buildFrontMatterHtml,
  buildTocFromContent,
  type CoverKind,
} from "@/features/editor/lib/printFrontMatter";
import { escapeHtml, sanitizeHtml } from "@/features/shared/lib/sanitizeHtml";

interface Props {
  subjectName: string;
  subjectId: string;
  lectureTitle: string;
  doctorName: string;
  year: string;
  semester: string;
  lectureNumber?: string;
  content: JSONContent | null;
  /** غلاف المحاضرة (القالب الأساسي) أو غلاف الملخص. الافتراضي: المحاضرة. */
  cover?: CoverKind;
  /** داخل مركز الطباعة الموحّد: زر الطباعة والسكرول من الصفحة الأم */
  embedded?: boolean;
}

function migrateLegacyDiagramNodes<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => migrateLegacyDiagramNodes(item)) as T;
  }

  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      next[key] = migrateLegacyDiagramNodes(child);
    }
    if (next.type === "mermaid") {
      next.type = "diagram";
    }
    return next as T;
  }

  return value;
}

// Same source of truth as the review editor (TiptapReviewEditor.tsx):
// this MUST use the exact same extension set, or print output can
// silently diverge from what the team actually reviewed.
async function jsonToPrintHtml(content: JSONContent | null): Promise<string> {
  const printExts = extensionsArr.slice(0, -1); // drop Markdown extension, not needed for print
  const normalizedContent = content
    ? migrateLegacyDiagramNodes(content)
    : content;
  const editor = new Editor({
    extensions: [...printExts],
    content: normalizedContent,
    contentType: "json",
  });

  const html = addNovaMath(addNovaStepNumbers(addNovaCardNumbers(await editor.getHTML())));

  editor.destroy();

  return html;
}

export default function LecturePrint(props: Props) {
  const [ready, setReady] = createSignal(false);
  const [progress, setProgress] = createSignal(0);
  const [statusText, setStatusText] = createSignal("جارٍ تحضير المحاضرة...");
  const [pagesBuilt, setPagesBuilt] = createSignal(0);
  const [buildError, setBuildError] = createSignal<string | null>(null);
  // عدد الصفحات المعروضة إن لم نجد نهاية المحاضرة بعد التصفيح (اقتصاص محتمل)
  const [truncatedAt, setTruncatedAt] = createSignal<number | null>(null);
  const [printing, setPrinting] = createSignal(false);

  let outputEl: HTMLDivElement | undefined;
  let pagedInstance: any = null; // last Previewer, so we can clean up its styles
  let naturalPageWidth = 0; // يُعاد قياسه بعد كل إعادة رندر لأن الـDOM بينبنى من جديد كامل
  let cancelled = false;
  let renderSeq = 0;

  // نص المحتوى (بعد توليد الـTOC ورسم المخططات) — ثابت، لا يُعاد حسابه عند تعديل الغلاف/الوصف/اسم الدكتور
  let cachedContentWithIds = "";
  let cachedTocRows = "";

  // القيم القابلة للتعديل من داخل المعاينة نفسها — بدون أي عمود
  // جديد بقاعدة البيانات: نفس فكرة contenteditable الموجودة أصلاً
  // لاسم الدكتور، موسّعة لصندوق الوصف كمان.
  const [doctorName, setDoctorName] = createSignal(props.doctorName);
  const [description, setDescription] = createSignal("");

  const setStage = (pct: number, text: string) => {
    if (!cancelled) {
      setProgress(pct);
      setStatusText(text);
    }
  };

  const destroyPagedInstance = () => {
    try {
      pagedInstance?.polisher?.destroy();
    } catch {}
    pagedInstance = null;
  };

  // ============================================
  // إعادة رندر كاملة عبر Paged.js
  // ============================================
  async function renderDocument() {
    const seq = ++renderSeq;
    const isStale = () => cancelled || seq !== renderSeq;

    try {
      setBuildError(null);
      setReady(false);
      setPagesBuilt(0);
      setStage(55, "تجهيز الصفحة...");

      const fullHtml = buildDocument(
        props,
        cachedContentWithIds,
        cachedTocRows,
        doctorName(),
        description(),
        props.cover ?? "lecture",
      );

      const parsedDocument = new DOMParser().parseFromString(fullHtml, "text/html");
      const fragment = document.createDocumentFragment();
      while (parsedDocument.body.firstChild) {
        fragment.appendChild(parsedDocument.body.firstChild);
      }

      stampPageBreaks(fragment);

      // لتفادي تعلّق Paged.js وإعادة التصفيح مرتين على المحاضرات الطويلة،
      // نسمح مسبقاً للجداول الطويلة جداً بالتقسيم بين الصفحات.
      fragment.querySelectorAll<HTMLTableElement>(".lecture-body table").forEach((tbl) => {
        if (tbl.rows.length > 12) {
          tbl.style.breakInside = "auto";
          tbl.style.pageBreakInside = "auto";
        }
      });

      setStage(60, "تحميل محرك الطباعة...");
      const { Previewer } = await import("pagedjs");
      if (isStale()) return;

      // نسخة نظيفة للمحاولة الثانية (Paged.js يستهلك الـfragment الذي يُعطى له)
      const pristine = fragment.cloneNode(true) as DocumentFragment;

      // بصمة نهاية المحاضرة: آخر نص في المصدر يجب أن يظهر في المعاينة
      const norm = (t: string) => t.replace(/[\s\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, "");
      const srcText = norm(fragment.querySelector(".lecture-body")?.textContent ?? "");
      const tail = srcText.length >= 12 ? srcText.slice(-25) : "";
      const isComplete = () => !tail || norm(outputEl?.textContent ?? "").includes(tail);

      const layout = async (frag: DocumentFragment, relaxed: boolean) => {
        destroyPagedInstance();
        if (outputEl) outputEl.innerHTML = ""; // رندر نظيف قبل كل إعادة تصفيح

        setPagesBuilt(0);
        setStage(
          relaxed ? 72 : 65,
          relaxed ? "إعادة تصفيح الصفحات لتجنّب الاقتصاص..." : "تصفيح الصفحات...",
        );

        const paged = new Previewer();
        pagedInstance = paged;

        // تتبّع الصفحات المبنية فعلياً أثناء عمل Paged.js (إن دعمها الإصدار الحالي)
        paged.chunker?.on?.("page", () => {
          if (isStale()) return;
          setPagesBuilt((n) => {
            const next = n + 1;
            const nextPct = Math.min(95, 65 + Math.round((next / (next + 3)) * 30));
            setProgress((p) => Math.max(p, nextPct));
            setStatusText(`تصفيح الصفحات... (تم بناء ${next} صفحة)`);
            return next;
          });
        });

        const result = await paged.preview(
          frag,
          [
            PAGED_PRINT_CSS_URL,
            { "nova-page-break.css": PAGE_BREAK_CSS } as any,
            {
              "nova-print-fixes.css":
                NOVA_PRINT_FIXES_CSS + (relaxed ? RELAXED_BREAKS_CSS : ""),
            } as any,
            // غلاف الملخص: stylesheet إضافي فقط عند اختياره، القالب الأساسي لا يتغيّر
            ...((props.cover ?? "lecture") === "summary"
              ? [{ "nova-summary-cover.css": SUMMARY_COVER_CSS } as any]
              : []),
          ],
          outputEl,
        );

        if (isStale()) {
          try {
            paged?.polisher?.destroy();
          } catch {}
          if (pagedInstance === paged) pagedInstance = null;
          return null;
        }

        return result;
      };

      let flow = await layout(fragment, false);
      if (!flow || isStale()) return;

      if (!isComplete()) {
        // المحاولة الثانية: السماح بتقطيع الجداول/الأشكال الطويلة بدل أن يتوقف التصفيح
        flow = await layout(pristine.cloneNode(true) as DocumentFragment, true);
        if (!flow || isStale()) return;
      }

      setTruncatedAt(isComplete() ? null : flow.total);

      if (outputEl) restoreSplitTableColgroups(outputEl);

      const pageCount = flow.total;
      outputEl?.querySelectorAll(".footer-pages-count").forEach((el) => {
        el.textContent = pageCount.toString();
      });

      attachEditableHandlers();

      setStage(100, "جاهز للطباعة");
      setReady(true);
      naturalPageWidth = 0; // الـDOM اتبنى من جديد كامل، لازم نعيد القياس
      requestAnimationFrame(applyResponsiveScale);
    } catch (err) {
      if (!isStale()) {
        setBuildError(
          err instanceof Error ? err.message : "تعذّر تحضير المحاضرة للطباعة",
        );
      }
    }
  }

  // نربط onblur لكل حقل قابل للتعديل بعد كل رندر (العناصر نفسها
  // بتنعمل من جديد كل مرة، فلازم نعيد ربط الأحداث في كل مرة).
  function attachEditableHandlers() {
    const doctorEl = outputEl?.querySelector<HTMLElement>('[data-field="doctorName"]');
    const descEl = outputEl?.querySelector<HTMLElement>('[data-field="description"]');

    doctorEl?.addEventListener("blur", () => {
      const text = doctorEl.textContent?.trim() ?? "";
      if (text === doctorName()) return;
      setDoctorName(text);
      // حدّث اسم الدكتور مباشرة داخل الغلاف والتذييلات بدون إعادة تصفيح الـ 100 صفحة
      outputEl?.querySelectorAll<HTMLElement>('[data-field="doctorName"]').forEach((el) => {
        if (el !== doctorEl) el.textContent = text;
      });
      const footerText = `${props.lectureNumber || ""}. ${props.lectureTitle} - د. ${text} – السنة ${props.year}ة الفصل ${props.semester}`;
      outputEl?.querySelectorAll<HTMLElement>(".running-footer .info-bar, .pagedjs_page .info-bar").forEach((el) => {
        el.textContent = footerText;
      });
    });

    descEl?.addEventListener("blur", () => {
      const text = descEl.textContent?.trim() ?? "";
      if (text === description()) return;
      setDescription(text);
      // حدّث الوصف مباشرة في الـ DOM بدون إعادة تصفيح كامل للمحاضرة
      outputEl?.querySelectorAll<HTMLElement>('[data-field="description"]').forEach((el) => {
        if (el !== descEl) el.textContent = text;
      });
    });
  }

  // ============================================
  // تصغير الصفحة لتملأ الشاشات الصغيرة — بدون تكبيرها أبداً فوق حجم
  // A4 الحقيقي بالشاشات الكبيرة (max scale = 1).
  // ============================================
  function applyResponsiveScale() {
    if (!outputEl) return;
    const pagesEl = outputEl.querySelector<HTMLElement>(".pagedjs_pages");
    const pageEl = outputEl.querySelector<HTMLElement>(".pagedjs_page");
    if (!pagesEl || !pageEl) return;

    pagesEl.style.transform = "none";
    pagesEl.style.marginBottom = "0";

    if (!naturalPageWidth) {
      pagesEl.style.zoom = "1";
      naturalPageWidth = pageEl.getBoundingClientRect().width;
    }
    if (!naturalPageWidth) return;

    const scale = Math.min(1, outputEl.clientWidth / naturalPageWidth);
    pagesEl.style.zoom = String(scale);
    pagesEl.style.marginInline = "auto";
  }

  let printMql: MediaQueryList | undefined;
  function onPrintMediaChange(e: MediaQueryListEvent) {
    if (e.matches) resetScaleForPrint();
    else {
      document.body.classList.remove("is-printing");
      setPrinting(false);
      applyResponsiveScale();
    }
  }

  function handleAfterPrint() {
    document.body.classList.remove("is-printing");
    setPrinting(false);
    applyResponsiveScale();
  }

  function resetScaleForPrint() {
    document.body.classList.add("is-printing");
    const pagesEl = outputEl?.querySelector<HTMLElement>(".pagedjs_pages");
    if (!pagesEl) return;
    pagesEl.style.transform = "none";
    pagesEl.style.marginBottom = "0";
    pagesEl.style.zoom = "1";
  }

  function handlePrint() {
    if (printing()) return;
    setPrinting(true);
    // إزالة التصغير بشكل متزامن قبل فتح نافذة الطباعة حتى لا يعيد المتصفح
    // تخطيط الصفحات أثناء بدء التصدير إلى PDF.
    resetScaleForPrint();
    requestAnimationFrame(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove("is-printing");
        setPrinting(false);
      }, 800);
    });
  }

  onSettled(() => {
    cancelled = false;

    const init = async () => {
      try {
        setBuildError(null);
        setStage(10, "تحويل المحتوى...");

        // 1. تحويل المحتوى عبر نفس محرك Tiptap يلي بمحرر المراجعة
        const rawHtml = sanitizeHtml(await jsonToPrintHtml(props.content));
        if (cancelled) return;

        // 2. توليد جدول المحتويات + id لكل h1 — مرة واحدة فقط
        setStage(25, "توليد جدول المحتويات...");
        const { html, tocRows } = buildTocFromContent(rawHtml);
        cachedTocRows = tocRows;

        // 3. رسم المخططات مرة واحدة فقط وتخزين الناتج لتسريع تغيير الغلاف/الوصف
        setStage(40, "رسم المخططات والرسوم...");
        const contentContainer = document.createElement("div");
        contentContainer.innerHTML = html;
        await renderAllDiagramsInContainer(contentContainer, true);
        if (cancelled) return;
        cachedContentWithIds = contentContainer.innerHTML;

        await renderDocument();
        if (cancelled) return;

        window.addEventListener("resize", applyResponsiveScale);
        window.addEventListener("beforeprint", resetScaleForPrint);
        window.addEventListener("afterprint", handleAfterPrint);
        // Android Chrome often skips beforeprint/afterprint; the media query
        // change is the reliable signal.
        printMql = window.matchMedia("print");
        printMql.addEventListener("change", onPrintMediaChange);
      } catch (err) {
        if (!cancelled) {
          setBuildError(
            err instanceof Error ? err.message : "تعذّر تحضير المحاضرة للطباعة",
          );
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      window.removeEventListener("resize", applyResponsiveScale);
      window.removeEventListener("beforeprint", resetScaleForPrint);
      window.removeEventListener("afterprint", handleAfterPrint);
      printMql?.removeEventListener("change", onPrintMediaChange);
    };
  });

  // تغيير الغلاف بعد الرسم الأول → إعادة تصفيح فقط (المحتوى والفهرس والمخططات مخزّنة مسبقاً)
  createEffect(
    () => props.cover,
    () => {
      if (cachedContentWithIds) void renderDocument();
    },
    { defer: true },
  );

  onCleanup(() => {
    cancelled = true;
    // Paged.js injects <style> tags (incl. @page rules) into <head>. Remove them
    // when leaving, so they don't leak into the questions tab of the print center.
    destroyPagedInstance();
  });

  return (
    <div class="flex flex-col print:block">
      <Show when={ready() && !props.embedded}>
        <div class="fixed top-4 left-4 z-50 flex gap-3 print:hidden">
          <button
            onClick={handlePrint}
            disabled={printing()}
            dir="rtl"
            class="rounded-xl px-5 py-2.5 font-bold shadow-lg transition hover:opacity-90 disabled:opacity-60 bg-main text-main-light"
          >
            {printing() ? "جارٍ تجهيز الطباعة..." : "طباعة / حفظ PDF"}
          </button>
        </div>
      </Show>

      <Show when={!ready() && !buildError()}>
        <div
          dir="rtl"
          role="status"
          aria-live="polite"
          class="mx-auto my-8 w-full max-w-md rounded-2xl bg-surface-light p-6 shadow-sm print:hidden dark:bg-surface-dark"
        >
          <div class="mb-2 flex items-center justify-between text-xs font-bold text-ink-soft-light dark:text-ink-soft-dark">
            <span>{statusText()}</span>
            <span>{progress()}%</span>
          </div>

          <div class="h-2.5 w-full overflow-hidden rounded-full bg-chip-light dark:bg-chip-dark">
            <div
              class="h-full rounded-full bg-main transition-all duration-300 ease-out"
              style={{ width: `${progress()}%` }}
            />
          </div>

          <Show when={pagesBuilt() > 0}>
            <p class="mt-2 text-center text-[11px] text-ink-muted-light">
              تم تجهيز {pagesBuilt()} صفحة حتى الآن
            </p>
          </Show>
        </div>
      </Show>

      <Show when={buildError()}>
        <div
          dir="rtl"
          role="alert"
          class="m-4 rounded-xl bg-red-100 p-4 text-sm font-bold text-red-800 print:hidden"
        >
          ⚠️ {buildError()}
        </div>
      </Show>

      <Show when={truncatedAt() !== null}>
        <div
          dir="rtl"
          role="alert"
          class="m-3 rounded-xl bg-amber-100 p-3 text-sm font-bold text-amber-900 print:hidden"
        >
          ⚠️ تنبيه: لم يُعثر على نهاية المحاضرة في المعاينة (المعروض {truncatedAt()} صفحة).
          قد يكون جزء منها غير ظاهر، فراجع آخر صفحة قبل الطباعة.
        </div>
      </Show>

      <div
        ref={(el) => (outputEl = el)}
        class="paged-output flex justify-center p-0 m-0"
        id="paged-output"
        // مهم: مركز الطباعة يضع dir="rtl" على الحاويات الأب، وPaged.js يحتاج
        // اتجاه ltr حول صفحاته (المحتوى نفسه rtl عبر .lecture-body).
        dir="ltr"
      />
    </div>
  );
}

function buildDocument(
  data: Props,
  contentHtml: string,
  tocRows: string,
  doctorName: string,
  description: string,
  cover: CoverKind,
) {
  return `
    ${buildFrontMatterHtml(data, tocRows, doctorName, description, cover)}

    <!-- Running Header & Footer -->
    <div class="running-header">
    <div class="header-flex-content">
          <img src="/print/image1.png" alt="" />
      <div class="title-bar" dir="rtl">${escapeHtml(data.subjectName)}</div>
    </div>
    </div>

    <div class="running-footer">
        <div class="footer-flex-content">
      <div class="number"></div>
      <div class="info-bar" dir="rtl">
        ${escapeHtml(data.lectureNumber || "")}. ${escapeHtml(data.lectureTitle)} - د. ${escapeHtml(doctorName)} – السنة ${escapeHtml(data.year)}ة الفصل ${escapeHtml(data.semester)}
      </div>
    </div>

    </div>

    <!-- المحتوى -->
    <article class="lecture-body text-black">
      ${contentHtml}
    </article>
  `;
}
