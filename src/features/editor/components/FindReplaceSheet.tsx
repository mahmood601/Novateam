// Find & replace sheet. Uses Tiptap's official Find and Replace extension
// (commands + editor.storage.findAndReplace) with a SolidJS UI, so it sits
// in the editor dock like the other sheets (above the keyboard on phones).

import { Accessor, createSignal, onCleanup, onSettled, Show } from "solid-js";
import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronUp, X } from "@lucide/solid";

export default function FindReplaceSheet(props: {
  editor: () => Editor | undefined;
  /** Bumped on every editor transaction, so counts stay reactive. */
  tick: Accessor<number>;
  onClose: () => void;
}) {
  const [search, setSearch] = createSignal("");
  const [replace, setReplace] = createSignal("");
  const [caseSensitive, setCaseSensitive] = createSignal(false);
  const [wholeWord, setWholeWord] = createSignal(false);
  let searchInput: HTMLInputElement | undefined;

  // Re-reads the storage whenever the editor changes.
  const stats = () => {
    props.tick();
    const s = props.editor()?.storage.findAndReplace;
    const total: number = s?.results?.length ?? 0;
    const current: number | null = s?.currentIndex ?? null;
    return { total, current: current === null ? 0 : current + 1 };
  };

  const run = (fn: (e: Editor) => void) => {
    const e = props.editor();
    if (e) fn(e);
  };

  onSettled(() => {
    // Start from the current state of the extension and pre-fill the
    // search box with the selected text (like Ctrl+F in Docs).
    run((e) => {
      const { from, to, empty } = e.state.selection;
      const selected =
        !empty && to - from < 100
          ? e.state.doc.textBetween(from, to, " ")
          : "";
      if (selected && !selected.includes("\n")) {
        setSearch(selected);
        e.commands.setSearchTerm(selected);
      }
    });
    setTimeout(() => {
      searchInput?.focus();
      searchInput?.select();
    }, 50);
  });

  onCleanup(() => {
    // Remove the highlights when the sheet closes.
    props.editor()?.commands.clearSearch();
  });

  const onSearchInput = (value: string) => {
    setSearch(value);
    run((e) => e.commands.setSearchTerm(value));
  };

  const next = () => run((e) => e.commands.goToNextResult());
  const prev = () => run((e) => e.commands.goToPreviousResult());

  const toggleBtn = (active: boolean) =>
    `min-h-9 rounded-xl px-3 text-xs font-bold transition-all active:scale-95 ${
      active
        ? "bg-main/15 text-main ring-1 ring-main/30"
        : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
    }`;

  const field =
    "bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark focus:border-main min-h-10 w-full rounded-xl border px-3 text-sm font-medium outline-none transition-colors";

  return (
    <div class="flex flex-col gap-2.5 p-3" dir="rtl">
      <div class="border-line-light dark:border-line-dark flex items-center justify-between border-b px-1 pb-2">
        <span class="text-ink-light dark:text-ink-dark text-sm font-black">بحث واستبدال</span>
        <button
          type="button"
          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:scale-95"
          aria-label="إغلاق"
          onClick={props.onClose}
        >
          <X size={16} />
        </button>
      </div>

      <div class="flex items-center gap-1.5">
        <input
          ref={searchInput}
          type="text"
          class={field}
          placeholder="بحث"
          autocapitalize="off"
          autocomplete="off"
          enterkeyhint="search"
          value={search()}
          onInput={(e) => onSearchInput(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) prev();
              else next();
            } else if (e.key === "Escape") {
              props.onClose();
            }
          }}
        />
        <span
          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark min-w-12 rounded-lg px-2 py-1 text-center text-[11px] font-bold tabular-nums"
          dir="ltr"
          aria-live="polite"
        >
          {stats().current}/{stats().total}
        </span>
        <button
          type="button"
          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-9 shrink-0 items-center justify-center rounded-xl transition-opacity disabled:opacity-35"
          aria-label="السابق"
          disabled={stats().total === 0}
          onClick={prev}
        >
          <ChevronUp size={18} />
        </button>
        <button
          type="button"
          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-9 shrink-0 items-center justify-center rounded-xl transition-opacity disabled:opacity-35"
          aria-label="التالي"
          disabled={stats().total === 0}
          onClick={next}
        >
          <ChevronDown size={18} />
        </button>
      </div>

      <div>
        <input
          type="text"
          class={field}
          placeholder="استبدال بـ"
          autocapitalize="off"
          autocomplete="off"
          enterkeyhint="done"
          value={replace()}
          onInput={(e) => {
            setReplace(e.currentTarget.value);
            run((ed) => ed.commands.setReplaceTerm(e.currentTarget.value));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              run((ed) => ed.commands.replace());
            } else if (e.key === "Escape") {
              props.onClose();
            }
          }}
        />
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="bg-main min-h-10 flex-1 rounded-xl px-4 text-xs font-bold text-white shadow-sm transition-all active:scale-[0.98] disabled:opacity-40"
          disabled={stats().total === 0}
          onClick={() => run((e) => e.commands.replace())}
        >
          استبدال
        </button>
        <button
          type="button"
          class="bg-main/15 text-main hover:bg-main/20 min-h-10 flex-1 rounded-xl px-4 text-xs font-bold transition-all active:scale-[0.98] disabled:opacity-40"
          disabled={stats().total === 0}
          onClick={() => run((e) => e.commands.replaceAll())}
        >
          استبدال الكل
        </button>
        <button
          type="button"
          class={toggleBtn(caseSensitive())}
          aria-pressed={caseSensitive()}
          onClick={() => {
            const v = !caseSensitive();
            setCaseSensitive(v);
            run((e) => e.commands.setCaseSensitive(v));
          }}
        >
          Aa
        </button>
        <button
          type="button"
          class={toggleBtn(wholeWord())}
          aria-pressed={wholeWord()}
          onClick={() => {
            const v = !wholeWord();
            setWholeWord(v);
            run((e) => e.commands.setWholeWord(v));
          }}
        >
          كلمة كاملة
        </button>
      </div>
    </div>
  );
}
