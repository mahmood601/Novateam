import { createEffect, onCleanup, Show } from "solid-js";
import { AlertTriangle, LoaderCircle, Trash2 } from "@lucide/solid";

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const tone = () => props.tone ?? "danger";

  createEffect(
    () => props.open,
    (isOpen) => {
      if (!isOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape" && !props.busy) {
          props.onCancel();
        }
      };
      window.addEventListener("keydown", onKeyDown);
      onCleanup(() => window.removeEventListener("keydown", onKeyDown));
    },
  );

  const iconBoxCls = () => {
    if (tone() === "warning") {
      return "bg-amber-500/10 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300";
    }
    if (tone() === "primary") {
      return "bg-main/10 text-main";
    }
    return "bg-red-500/10 text-red-600 dark:bg-red-500/15 dark:text-red-400";
  };

  const confirmBtnCls = () => {
    if (tone() === "warning") {
      return "bg-amber-500 text-white hover:bg-amber-600";
    }
    if (tone() === "primary") {
      return "bg-main text-white hover:opacity-95";
    }
    return "bg-red-500 text-white hover:bg-red-600";
  };

  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        dir="rtl"
        role="alertdialog"
        aria-modal="true"
        aria-label={props.title}
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget && !props.busy) {
            props.onCancel();
          }
        }}
      >
        <div
          class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-sm flex-col gap-4 rounded-3xl border p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div class="flex items-start gap-3">
            <span
              class={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${iconBoxCls()}`}
            >
              {tone() === "danger" ? (
                <Trash2 class="size-5" />
              ) : (
                <AlertTriangle class="size-5" />
              )}
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="text-ink-light dark:text-ink-dark text-sm font-black">
                {props.title}
              </h2>
              <Show when={props.description}>
                <p class="text-ink-muted-light dark:text-ink-muted-dark mt-1 text-xs leading-relaxed">
                  {props.description}
                </p>
              </Show>
            </div>
          </div>

          <div class="flex gap-2">
            <button
              type="button"
              disabled={props.busy}
              onClick={props.onConfirm}
              class={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold transition-colors disabled:opacity-50 ${confirmBtnCls()}`}
            >
              <Show when={props.busy}>
                <LoaderCircle class="size-4 animate-spin" />
              </Show>
              <span>{props.confirmLabel}</span>
            </button>
            <button
              type="button"
              disabled={props.busy}
              onClick={props.onCancel}
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-5 py-2.5 text-sm font-bold transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              {props.cancelLabel ?? "إلغاء"}
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}
