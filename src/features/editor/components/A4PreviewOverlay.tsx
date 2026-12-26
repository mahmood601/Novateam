import { ZoomIn, ZoomOut } from "@lucide/solid";

export default function A4PreviewOverlay(props: {
  error: boolean;
  busy: boolean;
  progress: number;
  pagesBuilt: number;
  placeholderDiagrams: boolean;
  onTogglePlaceholderDiagrams: () => void;
  onExit: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}) {
  return (
    <>
      <div class="pointer-events-none absolute inset-x-0 top-2.5 z-40 flex justify-center px-3">
        <div class="bg-surface-light/95 dark:bg-surface-dark/95 border-line-light dark:border-line-dark pointer-events-auto flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 shadow-md backdrop-blur-sm">
          <span class="text-ink-light dark:text-ink-dark text-[11px] font-bold">
            {props.error
              ? "A4 · تعذّر توليد المعاينة"
              : props.busy
                ? `A4 · ${props.progress}%${props.pagesBuilt > 0 ? ` (${props.pagesBuilt} ص)` : ""}`
                : "معاينة A4 · اضغط على أي فقرة للتعديل"}
          </span>
          <button
            type="button"
            onClick={props.onTogglePlaceholderDiagrams}
            aria-pressed={props.placeholderDiagrams}
            class={[
              "rounded-full border px-2.5 py-1 text-[11px] font-bold transition active:scale-95",
              props.placeholderDiagrams
                ? "border-main bg-main/15 text-main"
                : "border-line-light dark:border-line-dark text-ink-soft-light dark:text-ink-soft-dark bg-transparent",
            ]}
          >
            {props.placeholderDiagrams
              ? "إظهار المخططات"
              : "إخفاء المخططات (سريع)"}
          </button>
          <button
            type="button"
            onClick={props.onExit}
            class="bg-main rounded-full px-2.5 py-1 text-[11px] font-bold text-white shadow-sm active:scale-95"
          >
            رجوع للتحرير
          </button>
        </div>
      </div>

      <div class="bg-surface-light/95 dark:bg-surface-dark/95 border-line-light dark:border-line-dark absolute inset-e-2.5 top-14 z-40 flex flex-col gap-1 rounded-2xl border p-1 shadow-md backdrop-blur-sm">
        <button
          type="button"
          class="text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark flex size-10 items-center justify-center rounded-xl transition-colors"
          title="تكبير"
          aria-label="تكبير"
          onClick={props.onZoomIn}
        >
          <ZoomIn size={18} />
        </button>
        <button
          type="button"
          class="text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark flex size-10 items-center justify-center rounded-xl transition-colors"
          title="تصغير"
          aria-label="تصغير"
          onClick={props.onZoomOut}
        >
          <ZoomOut size={18} />
        </button>
      </div>
    </>
  );
}
