import { createEffect, createSignal, untrack } from "solid-js";
import type { Editor } from "@tiptap/core";
import { renderA4Pages } from "../lib/a4Preview";
import { trasnlationMap } from "@/features/shared/services/subjects";

const A4_WIDTH_PX = (210 / 25.4) * 96;

export function useA4Preview(options: {
  getEditor: () => Editor | undefined;
  subjectId: string;
  seasonName: () => string;
  subjectInfo: () => { name?: string; year_key?: string; semester?: string } | undefined;
  doctorName: () => string;
  lectureNumber: () => number | undefined;
}) {
  const [a4Active, setA4Active] = createSignal(false);
  const [a4Scale, setA4Scale] = createSignal(1); // user zoom on top of fit-to-width
  const [a4Busy, setA4Busy] = createSignal(false);
  const [a4Error, setA4Error] = createSignal(false);
  const [a4PlaceholderDiagrams, setA4PlaceholderDiagrams] = createSignal(false);
  const [a4Progress, setA4Progress] = createSignal(0);
  const [a4PagesBuilt, setA4PagesBuilt] = createSignal(0);

  let a4HostRef: HTMLDivElement | undefined; // visible preview container
  let a4Cleanup: (() => void) | undefined; // drops the Paged.js styles of the shown pages
  let a4Run = 0; // run id: older runs discard their result

  const applyA4Zoom = () => {
    const pages = a4HostRef?.querySelector<HTMLElement>(".pagedjs_pages");
    if (!a4HostRef || !pages) return;
    const fit = Math.min(1, (a4HostRef.clientWidth - 16) / A4_WIDTH_PX);
    pages.style.setProperty("zoom", String(Math.min(3, fit * a4Scale())));
  };

  const runA4Preview = async (first = false) => {
    const editor = options.getEditor();
    if (!editor || !a4HostRef) return;
    const id = ++a4Run;
    // Top-level block that holds the caret: the preview scrolls to its page.
    const caretBlock = editor.state.selection.$from.index(0);
    setA4Busy(true);
    setA4Error(false);
    setA4Progress(0);
    setA4PagesBuilt(0);
    try {
      const info = options.subjectInfo();
      const res = await renderA4Pages(
        editor,
        {
          headerTitle: options.seasonName(),
          footerTitle: options.seasonName(),
          placeholderDiagrams: a4PlaceholderDiagrams(),
          onProgress: (pct, built) => {
            if (id !== a4Run) return;
            setA4Progress(pct);
            setA4PagesBuilt(built);
          },
          cover: {
            subjectName: info?.name ?? "",
            subjectId: options.subjectId,
            lectureTitle: options.seasonName(),
            doctorName: options.doctorName(),
            year: trasnlationMap[info?.year_key ?? ""] ?? "",
            semester: trasnlationMap[info?.semester ?? ""] ?? "",
            lectureNumber: options.lectureNumber(),
          },
        },
        () => id !== a4Run || !a4Active(),
      );
      if (!res || id !== a4Run || !a4HostRef) {
        res?.destroy();
        return;
      }
      const scroll = a4HostRef.scrollTop;
      a4Cleanup?.(); // old pages' styles go away only when the new pages are ready
      a4Cleanup = res.destroy;
      a4HostRef.replaceChildren(res.pages);
      applyA4Zoom();
      a4HostRef.scrollTop = scroll; // keep the reader where they were
      if (first) {
        a4HostRef
          .querySelector<HTMLElement>(`[data-a4-i="${caretBlock}"]`)
          ?.scrollIntoView({ block: "start" });
      }
    } catch (err) {
      console.warn("A4 preview failed", err);
      if (id === a4Run) setA4Error(true);
    } finally {
      if (id === a4Run) setA4Busy(false);
    }
  };

  // Entering A4 mode renders; leaving it (or unmounting) cleans up.
  createEffect(
    () => a4Active(),
    (active) => {
      if (!active) {
        a4HostRef?.replaceChildren();
        setA4Busy(false);
        return;
      }

      untrack(() => {
        void runA4Preview(true);
      });

      return () => {
        a4Run++; // cancel any run in flight
        a4Cleanup?.();
        a4Cleanup = undefined;
      };
    },
  );

  // Zoom buttons / container resize only rescale, no re-pagination.
  createEffect(
    () => (a4Active() ? a4Scale() : undefined),
    (scale) => {
      if (scale !== undefined) applyA4Zoom();
    },
  );

  const a4ZoomIn = () => setA4Scale((s) => Math.min(3, +(s + 0.35).toFixed(2)));
  const a4ZoomOut = () =>
    setA4Scale((s) => Math.max(1, +(s - 0.35).toFixed(2)));

  // Tap a page -> leave A4 mode and put the caret in that block.
  const onA4PageClick = (e: MouseEvent) => {
    const editor = options.getEditor();
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-a4-i]");
    if (!el || !editor) return;
    const i = Number(el.getAttribute("data-a4-i"));
    let off: number | null = null;
    editor.state.doc.forEach((_n, o, idx) => {
      if (idx === i) off = o;
    });
    setA4Active(false);
    if (off === null) return;
    const pos = off + 1;
    requestAnimationFrame(() => {
      editor.chain().focus().setTextSelection(pos).scrollIntoView().run();
    });
  };

  return {
    a4Active,
    setA4Active,
    a4Busy,
    a4Error,
    a4PlaceholderDiagrams,
    setA4PlaceholderDiagrams,
    a4Progress,
    a4PagesBuilt,
    getHostRef: () => a4HostRef,
    setHostRef: (el: HTMLDivElement | undefined) => {
      a4HostRef = el;
    },
    applyA4Zoom,
    runA4Preview,
    a4ZoomIn,
    a4ZoomOut,
    onA4PageClick,
  };
}
