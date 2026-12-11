// features/lectures/components/Print/LecturePrint.tsx

import { onMount, onCleanup, createSignal, createEffect, on, Show } from "solid-js";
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

  let html = addNovaMath(addNovaStepNumbers(addNovaCardNumbers(await editor.getHTML())));

  editor.destroy();

  return html;
}


export default function LecturePrint(props: Props) {
  const [ready, setReady] = createSignal(false);
  // عدد الصفحات المعروضة إن لم نجد نهاية المحاضرة بعد التصفيح (اقتصاص محتمل)
  const [truncatedAt, setTruncatedAt] = createSignal<number | null>(null);
  let outputEl: HTMLDivElement | undefined;
  let pagedInstance: any = null; // last Previewer, so we can clean up its styles
  let naturalPageWidth = 0; // يُعاد قياسه بعد كل إعادة رندر لأن الـDOM بينبنى من جديد كامل

  // نص المحتوى (بعد توليد الـTOC) — ثابت، ما بيتغيّر بإعادة الرندر
  // لتحرير الوصف/اسم الدكتور (jsonToPrintHtml/buildTocFromContent
  // مكلفين شوي، مافي داعي نعيدهم كل مرة يعدّل فيها المستخدم حقل نصي).
  let cachedContentWithIds = "";
  let cachedTocRows = "";

  // القيم القابلة للتعديل من داخل المعاينة نفسها — بدون أي عمود
  // جديد بقاعدة البيانات: نفس فكرة contenteditable الموجودة أصلاً
  // لاسم الدكتور، موسّعة لصندوق الوصف كمان.
  const [doctorName, setDoctorName] = createSignal(props.doctorName);
  const [description, setDescription] = createSignal("");

  // ============================================
  // إعادة رندر كاملة عبر Paged.js
  // ============================================
  // هاي هي نقطة الإصلاح الفعلية: Paged.js بيسوي التصفيح (pagination)
  // مرة وحدة وقت ما تستدعي paged.preview() — أي تعديل لاحق بمحتوى
  // contenteditable ما بيخلي Paged.js "يحس" فيه أو يعيد حساب أبعاد
  // الصندوق/فواصل الصفحات (هو مش محرك layout حي مستمر، هو بيقص
  // المحتوى لصفحات ثابتة مرة وحدة وخلص). فبدل ما نعتمد إن الصندوق
  // "يتمدد" لوحده، منعيد تشغيل paged.preview() بالكامل بعد كل تعديل
  // (onblur) — أبطأ شوي من تعديل حي، لكنه الطريقة الوحيدة يلي بتضمن
  // إن حجم الصندوق وترقيم الصفحات يصير صحيح مع المحتوى الجديد فعلياً
  // (حتى لو صار طويل لدرجة يحتاج صفحة إضافية).
  async function renderDocument() {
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

    const { Previewer } = await import("pagedjs");
    // true = print-tuned diagram (narrower layout so text isn't scaled down)
    await renderAllDiagramsInContainer(fragment as unknown as HTMLElement, true);

    // نسخة نظيفة للمحاولة الثانية (Paged.js يستهلك الـfragment الذي يُعطى له)
    const pristine = fragment.cloneNode(true) as DocumentFragment;

    // بصمة نهاية المحاضرة: آخر نص في المصدر يجب أن يظهر في المعاينة
    const norm = (t: string) => t.replace(/[\s\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, "");
    const srcText = norm(fragment.querySelector(".lecture-body")?.textContent ?? "");
    const tail = srcText.length >= 12 ? srcText.slice(-25) : "";
    const isComplete = () => !tail || norm(outputEl?.textContent ?? "").includes(tail);

    const layout = async (frag: DocumentFragment, relaxed: boolean) => {
      // Remove the <style> tags the previous Previewer injected into <head>
      try {
        pagedInstance?.polisher?.destroy();
      } catch {}
      if (outputEl) outputEl.innerHTML = ""; // رندر نظيف قبل كل إعادة تصفيح

      const paged = new Previewer();
      pagedInstance = paged;
      return paged.preview(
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
    };

    let flow = await layout(fragment, false);
    if (!isComplete()) {
      // المحاولة الثانية: السماح بتقطيع الجداول/الأشكال الطويلة بدل أن يتوقف التصفيح
      flow = await layout(pristine.cloneNode(true) as DocumentFragment, true);
    }
    setTruncatedAt(isComplete() ? null : flow.total);

    const pageCount = flow.total;
    outputEl?.querySelectorAll(".footer-pages-count").forEach((el) => {
      el.textContent = pageCount.toString();
    });

    attachEditableHandlers();

    setReady(true);
    naturalPageWidth = 0; // الـDOM اتبنى من جديد كامل، لازم نعيد القياس
    requestAnimationFrame(applyResponsiveScale);
  }

  // نربط onblur لكل حقل قابل للتعديل بعد كل رندر (العناصر نفسها
  // بتنعمل من جديد كل مرة، فلازم نعيد ربط الأحداث في كل مرة).
  function attachEditableHandlers() {
    const doctorEl = outputEl?.querySelector<HTMLElement>('[data-field="doctorName"]');
    const descEl = outputEl?.querySelector<HTMLElement>('[data-field="description"]');

    doctorEl?.addEventListener("blur", () => {
      const text = doctorEl.textContent?.trim() ?? "";
      if (text === doctorName()) return; // ما تغيّر شي، ما في داعي لإعادة رندر
      setDoctorName(text);
      renderDocument();
    });

    descEl?.addEventListener("blur", () => {
      const text = descEl.textContent?.trim() ?? "";
      if (text === description()) return;
      setDescription(text);
      renderDocument();
    });
  }

  // ============================================
  // تصغير الصفحة لتملأ الشاشات الصغيرة — بدون تكبيرها أبداً فوق حجم
  // A4 الحقيقي بالشاشات الكبيرة (max scale = 1). عبر JS مو CSS بس،
  // عشان نقدر نلغي الـtransform وقت الطباعة الفعلية (beforeprint).
  // ============================================
  function applyResponsiveScale() {
    if (!outputEl) return;
    const pagesEl = outputEl.querySelector<HTMLElement>(".pagedjs_pages");
    const pageEl = outputEl.querySelector<HTMLElement>(".pagedjs_page");
    if (!pagesEl || !pageEl) return;

    // نستخدم zoom بدل transform: يغيّر الـlayout الفعلي (لا حاجة لهوامش سالبة)
    // ولا يولّد طبقة رسم ضخمة قد تُقصّ في المحاضرات الطويلة على الهاتف.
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
    else applyResponsiveScale();
  }

  function resetScaleForPrint() {
    const pagesEl = outputEl?.querySelector<HTMLElement>(".pagedjs_pages");
    if (!pagesEl) return;
    pagesEl.style.transform = "none";
    pagesEl.style.marginBottom = "0";
    pagesEl.style.zoom = "1";
  }

  onMount(async () => {
    // 1. تحويل Markdown عبر نفس محرك Tiptap يلي بمحرر المراجعة
    const rawHtml = sanitizeHtml(await jsonToPrintHtml(props.content));

    // 2. توليد جدول المحتويات + id لكل h1 — مرة وحدة بس، محفوظة
    //    بمتغيّرات الclosure فوق، ومو معاد حسابها بكل renderDocument
    const { html, tocRows } = buildTocFromContent(rawHtml);
    cachedContentWithIds = html;
    cachedTocRows = tocRows;

    await renderDocument();

    window.addEventListener("resize", applyResponsiveScale);
    window.addEventListener("beforeprint", resetScaleForPrint);
    window.addEventListener("afterprint", applyResponsiveScale);
    // Android Chrome often skips beforeprint/afterprint; the media query
    // change is the reliable signal.
    printMql = window.matchMedia("print");
    printMql.addEventListener("change", onPrintMediaChange);
  });

  // تغيير الغلاف بعد الرسم الأول → إعادة تصفيح فقط (المحتوى والفهرس مخزّنان مسبقاً)
  createEffect(
    on(
      () => props.cover,
      () => {
        if (ready()) renderDocument();
      },
      { defer: true },
    ),
  );

  onCleanup(() => {
    window.removeEventListener("resize", applyResponsiveScale);
    window.removeEventListener("beforeprint", resetScaleForPrint);
    window.removeEventListener("afterprint", applyResponsiveScale);
    printMql?.removeEventListener("change", onPrintMediaChange);
    // Paged.js injects <style> tags (incl. @page rules) into <head>. Remove them
    // when leaving, so they don't leak into the questions tab of the print center.
    try {
      pagedInstance?.polisher?.destroy();
    } catch {}
  });

  return (
    <div class="flex flex-col print:block">
      <Show when={ready() && !props.embedded}>
        <div class="fixed top-4 left-4 z-50 flex gap-3 print:hidden">
          <button
            onClick={() => window.print()}
            dir="rtl"
            class="rounded-xl px-5 py-2.5 font-bold shadow-lg transition hover:opacity-90 bg-main text-main-light"
          >
            طباعة / حفظ PDF
          </button>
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