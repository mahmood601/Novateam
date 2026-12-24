// Small bottom sheet that replaces window.prompt() (link URL, image URL,
// doctor name). It lives in the editor's bottom dock, so it sits right
// above the keyboard on phones.

import { createSignal, For, onSettled, Show } from "solid-js";
import { X } from "@lucide/solid";

export type InputField = {
  key: string;
  label: string;
  placeholder?: string;
  value?: string;
  /** "ltr" for URLs so they type naturally inside the RTL UI. */
  dir?: "ltr" | "rtl";
  type?: "text" | "url";
  required?: boolean;
  /**
   * Optional live preview shown under the field (math formulas). Receives the
   * current text and returns TRUSTED HTML (KaTeX output) — never pass raw user text.
   */
  preview?: (value: string) => string;
};

export type InputRequest = {
  title: string;
  submitLabel?: string;
  /** Optional explanatory text shown under the title (used for confirmations). */
  message?: string;
  fields: InputField[];
  /** Optional secondary action, e.g. "remove link". */
  dangerLabel?: string;
  resolve: (values: Record<string, string> | null) => void;
  onDanger?: () => void;
};

export default function InputSheet(props: { request: InputRequest }) {
  const [values, setValues] = createSignal<Record<string, string>>(
    Object.fromEntries(props.request.fields.map((f) => [f.key, f.value ?? ""])),
  );
  let firstInput: HTMLInputElement | undefined;

  onSettled(() => {
    // Small delay so the sheet is laid out before the keyboard opens.
    setTimeout(() => {
      firstInput?.focus();
      firstInput?.select();
    }, 50);
  });

  const canSubmit = () =>
    props.request.fields.every(
      (f) => !f.required || (values()[f.key] ?? "").trim() !== "",
    );

  const submit = () => {
    if (!canSubmit()) return;
    props.request.resolve(values());
  };

  return (
    <form
      class="flex flex-col gap-3 p-3"
      dir="rtl"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div class="border-line-light dark:border-line-dark flex items-center justify-between border-b px-1 pb-2">
        <span class="text-ink-light dark:text-ink-dark text-sm font-black">{props.request.title}</span>
        <button
          type="button"
          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:scale-95"
          aria-label="إلغاء"
          onClick={() => props.request.resolve(null)}
        >
          <X size={16} />
        </button>
      </div>

      <Show when={props.request.message}>
        <p class="text-ink-muted-light dark:text-ink-muted-dark px-1 text-xs leading-relaxed">{props.request.message}</p>
      </Show>

      <div class="flex flex-col gap-2.5">
        <For each={props.request.fields}>
          {(field, i) => (
            <>
            <label class="flex flex-col gap-1 text-xs font-bold">
              <span class="text-ink-soft-light dark:text-ink-soft-dark">{field.label}</span>
              <input
                ref={(el) => {
                  if (i() === 0) firstInput = el;
                }}
                type={field.type ?? "text"}
                dir={field.dir ?? "rtl"}
                inputmode={field.type === "url" ? "url" : undefined}
                autocapitalize="off"
                autocomplete="off"
                enterkeyhint={i() === props.request.fields.length - 1 ? "done" : "next"}
                placeholder={field.placeholder}
                value={values()[field.key]}
                onInput={(e) =>
                  setValues({ ...values(), [field.key]: e.currentTarget.value })
                }
                class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark focus:border-main min-h-11 w-full rounded-xl border px-3 text-sm font-medium outline-none transition-colors"
              />
            </label>
            <Show when={field.preview}>
              <div
                dir="ltr"
                aria-hidden="true"
                class="bg-chip-light dark:bg-chip-dark flex min-h-14 items-center justify-center overflow-x-auto rounded-xl px-3 py-2 text-lg"
                innerHTML={field.preview!(values()[field.key] ?? "")}
              />
            </Show>
            </>
          )}
        </For>
      </div>

      <div class="flex items-center gap-2 pt-0.5">
        <button
          type="submit"
          disabled={!canSubmit()}
          class="bg-main min-h-11 flex-1 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition-all active:scale-[0.98] disabled:opacity-40"
        >
          {props.request.submitLabel ?? "تأكيد"}
        </button>
        <Show when={props.request.dangerLabel}>
          <button
            type="button"
            class="min-h-11 rounded-xl bg-red-500/10 px-4 text-sm font-bold text-red-600 transition-colors hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-400"
            onClick={() => props.request.onDanger?.()}
          >
            {props.request.dangerLabel}
          </button>
        </Show>
      </div>
    </form>
  );
}
