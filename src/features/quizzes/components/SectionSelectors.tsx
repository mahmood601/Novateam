import { For } from "solid-js";
import type { Section } from "../services/types";

export function SectionSelectors(props: {
  sections: Section[];
  seasonId: number | null;
  yearId: number | null;
  onSeasonChange: (id: number) => void;
  onYearChange: (id: number) => void;
}) {
  const seasons = () =>
    props.sections
      .filter((s) => s.type === "season")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return a.value.localeCompare(b.value, "ar", { numeric: true });
      });

  const years = () =>
    props.sections
      .filter((s) => s.type === "year")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
        return b.value.localeCompare(a.value, "ar", { numeric: true });
      });

  const selectCls =
    "w-full rounded-xl border border-line-light bg-base-light px-3 py-2.5 text-sm text-ink-light transition-colors outline-none focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:focus:border-main";

  return (
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label class="flex flex-col gap-1.5">
        <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
          الفصل / المحاضرة
        </span>
        <select
          class={selectCls}
          onChange={(e) => props.onSeasonChange(Number(e.currentTarget.value))}
        >
          <option value="" selected={!props.seasonId}>
            اختر...
          </option>
          <For each={seasons()}>
            {(s) => (
              <option value={s.id} selected={props.seasonId === s.id}>
                {s.name}
              </option>
            )}
          </For>
        </select>
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
          السنة الامتحانية
        </span>
        <select
          class={selectCls}
          onChange={(e) => props.onYearChange(Number(e.currentTarget.value))}
        >
          <option value="" selected={!props.yearId}>
            اختر...
          </option>
          <For each={years()}>
            {(y) => (
              <option value={y.id} selected={props.yearId === y.id}>
                {y.name}
              </option>
            )}
          </For>
        </select>
      </label>
    </div>
  );
}
