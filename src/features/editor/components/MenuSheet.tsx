import { ArrowRight, ChevronLeft, X } from "@lucide/solid";
import { createEffect, createSignal, dynamicComponent, For, Show } from "solid-js";

export type MenuSheetItem = {
  id: string;
  label: string;
  icon: any;
  /** Sub-panel component. Receives onDone() to close the whole sheet. */
  panel?: (props: { onDone: () => void }) => any;
  /** Leaf action — runs immediately and closes the sheet. */
  onClick?: () => void;
};

export default function MenuSheet(props: {
  title: string;
  onClose: () => void;
  items: MenuSheetItem[];
}) {
  const [activeId, setActiveId] = createSignal<string | null>(null);

  let wrapperRef: HTMLDivElement | undefined;
  let rootRef: HTMLDivElement | undefined;
  let leafRef: HTMLDivElement | undefined;

  createEffect(
    () => activeId(),
    (id) => {
      const el = id ? leafRef : rootRef;
      if (el && wrapperRef) {
        wrapperRef.style.height = `${el.offsetHeight}px`;
      }
    },
  );

  const activeItem = () => props.items.find((item) => item.id === activeId());
  const ActivePanel = dynamicComponent(() => activeItem()?.panel);

  return (
    <div
      dir="rtl"
      ref={wrapperRef}
      class="sheet-wrapper grow shrink-0"
      style={{
        transition: "height 0.25s ease",
        display: "flex",
        "flex-direction": "column",
      }}
    >
      <div
        class="sheet-track"
        style={{
          display: "flex",
          width: "200%",
          transform: activeId() === null ? "translateX(0%)" : "translateX(50%)",
          transition: "transform 0.25s ease",
        }}
      >
        {/* Root list */}
        <div ref={rootRef} class="sheet-panel flex max-h-[48dvh] w-full flex-col gap-1.5 p-2.5">
          <div class="border-line-light dark:border-line-dark flex items-center justify-between border-b px-2 pb-2">
            <span class="text-ink-light dark:text-ink-dark text-sm font-black">{props.title}</span>
            <button
              type="button"
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:scale-95"
              aria-label="إغلاق"
              onClick={() => props.onClose()}
            >
              <X size={16} />
            </button>
          </div>
          <div class="flex flex-col gap-1 overflow-y-auto pb-5">
            <For each={props.items}>
              {(item) => (
                <button
                  type="button"
                  class="group hover:bg-chip-light dark:hover:bg-chip-dark text-ink-light dark:text-ink-dark flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 py-2 text-right text-sm font-bold transition-colors active:scale-[0.99]"
                  onClick={() => {
                    if (item.panel) {
                      setActiveId(item.id);
                    } else {
                      item.onClick?.();
                      props.onClose();
                    }
                  }}
                >
                  <span class="bg-main/10 text-main flex size-8 shrink-0 items-center justify-center rounded-lg">
                    <item.icon size={16} />
                  </span>
                  <span class="flex-1 truncate">{item.label}</span>
                  <Show when={item.panel}>
                    <ChevronLeft size={16} class="text-ink-muted-light dark:text-ink-muted-dark shrink-0 transition-transform group-hover:-translate-x-0.5" />
                  </Show>
                </button>
              )}
            </For>
          </div>
        </div>

        {/* Sub-panel */}
        <div ref={leafRef} class="sheet-panel w-full p-2.5">
          <Show when={activeItem()}>
            <button
              type="button"
              class="border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark flex w-full items-center gap-2 border-b px-1 pb-2 text-sm font-black"
              onClick={() => setActiveId(null)}
            >
              <span class="bg-chip-light dark:bg-chip-dark flex size-8 items-center justify-center rounded-full">
                <ArrowRight size={16} />
              </span>
              <span class="flex-1 text-right">{activeItem()!.label}</span>
            </button>
            <div class="overflow-y-auto py-2">
              <ActivePanel
                onDone={() => {
                  setActiveId(null);
                  props.onClose();
                }}
              />
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
