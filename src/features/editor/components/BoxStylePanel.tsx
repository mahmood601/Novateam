// features/editor/components/BoxStylePanel.tsx
//
// Style editor for the currently selected NovaBox: a small set of preset
// fields (background, text color, padding, margin, flex controls) plus a
// raw "CSS متقدم" textarea for anything not covered by a preset. Both
// read/write the SAME underlying `style` string (see cssStyleString.ts)
// — there's no separate state to keep in sync.

import { createEffect, createSignal, For, Show } from "solid-js";
import type { Editor } from "@tiptap/core";
import {
  normalizeLength,
  parseStyleString,
  withStyleProp,
} from "../lib/cssStyleString";
import {
  setStyleAt,
  styleTargets,
} from "../tiptap/extensions/NovaBlockStyle";
import WordColorPicker from "./WordColorPicker";
import { previewColor, sectionHexesOf } from "../lib/sectionColors";

// One panel for ANY element (paragraph, heading, list, quote, shape, box...).
// Every one of them keeps its look in the same `style` string, so the panel
// only needs to know WHICH element to read/write. The cursor is usually
// inside several nested ones (paragraph → list item → list → shape), so the
// chips at the top let the user pick the level to style; by default it is
// the innermost one.
export default function BoxStylePanel(props: {
  editor: Editor | null;
  onClose: () => void;
}) {
  const targets = () => (props.editor ? styleTargets(props.editor) : []);
  const [chosenPos, setChosenPos] = createSignal<number | null>(null);
  const current = () =>
    targets().find((t) => t.pos === chosenPos()) ?? targets()[0];
  // Only the free box gets the flex controls: a list or a shape lays out
  // its own insides, and flex on them would break that.
  const isBox = () => current()?.name === "novaBox";

  // Moving the cursor into another element starts again from the innermost.
  createEffect(
    () => targets()[0]?.pos,
    () => {
      setChosenPos(null);
    },
    { defer: true },
  );

  const [styleText, setStyleText] = createSignal("");

  // نحمّل ستايل الصندوق الحالي في كل مرة تنفتح فيها اللوحة (لو تغيّر
  // الصندوق المختار بين فتحة وأخرى)
  createEffect(
  () => (props.editor ? (current()?.style ?? "") : undefined),
  (nextStyle) => {
    if (nextStyle !== undefined) {
      setStyleText(nextStyle);
    }
  }
);


  const parsed = () => parseStyleString(styleText());

  // Section-colored values are var(--nova-*) references that only resolve
  // inside the document: paint the chips with the section's real hex.
  const chip = (v: string | null) =>
    previewColor(v, sectionHexesOf(props.editor)) ?? null;

  const commit = (next: string) => {
    setStyleText(next);
    const t = current();
    if (props.editor && t) setStyleAt(props.editor, t.pos, next);
  };

  const setProp = (prop: string, value: string) =>
    commit(withStyleProp(styleText(), prop, value));

  // Sizes: "300" means 300px; "50%", "12rem", "auto" are kept as typed.
  const setLength = (prop: string, value: string) =>
    setProp(prop, normalizeLength(value));

  // Alignment of a box that is narrower than its parent. Written with
  // logical margins (inline-start/end) so it follows the page direction:
  // in this RTL document "start" is the right edge.
  const alignValue = () => {
    const p = parsed();
    if (p["margin-inline-start"] === "auto" && p["margin-inline-end"] === "auto")
      return "center";
    if (p["margin-inline-start"] === "auto") return "end";
    return "";
  };
  const setAlign = (v: string) => {
    let next = withStyleProp(styleText(), "margin-inline-start", "");
    next = withStyleProp(next, "margin-inline-end", "");
    if (v === "center") {
      next = withStyleProp(next, "margin-inline-start", "auto");
      next = withStyleProp(next, "margin-inline-end", "auto");
    } else if (v === "end") {
      next = withStyleProp(next, "margin-inline-start", "auto");
    }
    commit(next);
  };

  // Border color needs a visible border to mean anything: if the box has
  // no border yet, give it a thin solid one when a color is picked.
  const setBorderColor = (value: string | null) => {
    let next = withStyleProp(styleText(), "border-color", value ?? "");
    const p = parseStyleString(next);
    const hasBorder =
      p["border"] || p["border-style"] || p["border-width"];
    if (value && !hasBorder) {
      next = withStyleProp(next, "border-style", "solid");
      next = withStyleProp(next, "border-width", "1px");
    }
    commit(next);
  };

  const isFlex = () => parsed()["display"] === "flex";

  // Which color field's palette is open (only one at a time keeps the
  // sheet short on phones).
  const [openField, setOpenField] = createSignal<
    "bg" | "text" | "border" | null
  >(null);
  const toggle = (f: "bg" | "text" | "border") =>
    setOpenField(openField() === f ? null : f);

  const ELEMENT_PRESETS: { label: string; style: string }[] = [
    {
      label: "إطار ناعم",
      style: "padding:12px;border-radius:14px;border:1px solid #cbd5e1;background-color:#f8fafc;",
    },
    {
      label: "مُبرَز",
      style: "padding:12px;border-radius:14px;border-inline-start:4px solid #0ea5e9;background-color:#e0f2fe;",
    },
    {
      label: "ملاحظة",
      style: "padding:12px;border-radius:14px;border:1px solid #fcd34d;background-color:#fef3c7;color:#78350f;",
    },
    {
      label: "تنبيه",
      style: "padding:12px;border-radius:14px;border:1px solid #fca5a5;background-color:#fee2e2;color:#7f1d1d;",
    },
  ];

  const previewBoxStyle = () => {
    const p = parsed();
    return {
      width: p["width"] || "100%",
      "max-width": "100%",
      "background-color": chip(p["background-color"] ?? null) || undefined,
      color: chip(p["color"] ?? null) || undefined,
      "border-color": chip(p["border-color"] ?? null) || undefined,
      "border-style": p["border-style"] || (p["border"] ? undefined : undefined),
      border: p["border"] || undefined,
      "border-inline-start": p["border-inline-start"] || undefined,
      "border-radius": p["border-radius"] || "12px",
      padding: p["padding"] || "10px 12px",
      "margin-inline-start": p["margin-inline-start"] || undefined,
      "margin-inline-end": p["margin-inline-end"] || undefined,
    };
  };

  return (
        <div
          dir="rtl"
          class="flex w-full flex-col gap-3 px-1 py-2"
          onClick={(e) => e.stopPropagation()}
        >
          {/* معاينة حيّة للعنصر */}
          <div class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark flex flex-col gap-1.5 rounded-2xl border p-2.5">
            <div class="flex items-center justify-between text-[10px] font-bold">
              <span class="text-ink-muted-light dark:text-ink-muted-dark">
                معاينة العنصر: {current()?.label ?? "عنصر"}
              </span>
              <Show when={styleText().trim()}>
                <button
                  type="button"
                  onClick={() => commit("")}
                  class="text-red-500 hover:underline"
                >
                  إزالة التنسيق
                </button>
              </Show>
            </div>
            <div class="overflow-hidden rounded-xl bg-white/60 p-2 dark:bg-black/20">
              <div
                class="truncate text-xs font-bold transition-all"
                style={previewBoxStyle()}
              >
                {current()?.label ?? "عنصر"} — معاينة مباشرة للتنسيق
              </div>
            </div>
          </div>

          {/* أنماط جاهزة بضغطة واحدة */}
          <div class="flex flex-wrap gap-1.5">
            <For each={ELEMENT_PRESETS}>
              {(preset) => (
                <button
                  type="button"
                  onClick={() => commit(preset.style)}
                  class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:bg-main/15 hover:text-main rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95"
                >
                  {preset.label}
                </button>
              )}
            </For>
          </div>

          {/* أي مستوى تريد تنسيقه؟ (الأعلى ← الأعمق) */}
          <Show when={targets().length > 1}>
            <div class="flex flex-wrap items-center gap-1.5">
              <For each={[...targets()].reverse()}>
                {(t, i) => (
                  <>
                    <Show when={i() > 0}>
                      <span class="text-ink-muted-light text-[11px]">›</span>
                    </Show>
                    <button
                      type="button"
                      class={`min-h-8 touch-manipulation rounded-xl px-3 text-[11px] font-bold transition-all ${
                        t.pos === current()?.pos
                          ? "bg-main/15 text-main ring-1 ring-main/30"
                          : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                      }`}
                      onClick={() => setChosenPos(t.pos)}
                    >
                      {t.label}
                    </button>
                  </>
                )}
              </For>
            </div>
          </Show>

          {/* الحجم: العرض والارتفاع */}
          <div class="flex flex-wrap gap-1.5">
            <For each={["25%", "50%", "75%", "100%"]}>
              {(w) => (
                <button
                  type="button"
                  class={`min-h-8 touch-manipulation rounded-xl px-3 text-[11px] font-bold transition-all ${
                    parsed()["width"] === w || (w === "100%" && !parsed()["width"])
                      ? "bg-main/15 text-main ring-1 ring-main/30"
                      : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                  }`}
                  onClick={() => setProp("width", w === "100%" ? "" : w)}
                >
                  عرض {w}
                </button>
              )}
            </For>
          </div>
          <div class="mb-3 grid grid-cols-2 gap-3">
            <Field label="العرض (Width)">
              <input
                type="text"
                placeholder="auto"
                value={parsed()["width"] ?? ""}
                onChange={(e) => setLength("width", e.currentTarget.value)}
                class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
                dir="ltr"
              />
            </Field>
            <Field label="الارتفاع (Height)">
              <input
                type="text"
                placeholder="auto"
                value={parsed()["height"] ?? ""}
                onChange={(e) => setLength("height", e.currentTarget.value)}
                class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
                dir="ltr"
              />
            </Field>
            <Field label="أقل ارتفاع (Min height)">
              <input
                type="text"
                placeholder="0"
                value={parsed()["min-height"] ?? ""}
                onChange={(e) => setLength("min-height", e.currentTarget.value)}
                class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
                dir="ltr"
              />
            </Field>
            <SelectField
              label="موضع الصندوق"
              value={alignValue()}
              options={[
                ["", "افتراضي"],
                ["center", "الوسط"],
                ["end", "النهاية"],
              ]}
              onChange={setAlign}
            />
          </div>

          {/* ألوان — Word-style palette, one field open at a time */}
          <div class="mb-3 flex flex-col gap-1">
            <ColorField
              label="لون الخلفية"
              value={chip(parsed()["background-color"] ?? null)}
              open={openField() === "bg"}
              onToggle={() => toggle("bg")}
            >
              <WordColorPicker
                sectionHexes={sectionHexesOf(props.editor)}
                current={parsed()["background-color"] ?? null}
                resetLabel="بلا لون"
                onSelect={(v) => setProp("background-color", v ?? "")}
              />
            </ColorField>
            <ColorField
              label="لون النص"
              value={chip(parsed()["color"] ?? null)}
              open={openField() === "text"}
              onToggle={() => toggle("text")}
            >
              <WordColorPicker
                sectionHexes={sectionHexesOf(props.editor)}
                current={parsed()["color"] ?? null}
                resetLabel="افتراضي"
                onSelect={(v) => setProp("color", v ?? "")}
              />
            </ColorField>
            <ColorField
              label="لون الحدود"
              value={chip(parsed()["border-color"] ?? null)}
              open={openField() === "border"}
              onToggle={() => toggle("border")}
            >
              <WordColorPicker
                sectionHexes={sectionHexesOf(props.editor)}
                current={parsed()["border-color"] ?? null}
                resetLabel="افتراضي"
                onSelect={setBorderColor}
              />
            </ColorField>
          </div>

          {/* اختصارات الحشوة والزوايا */}
          <div class="grid grid-cols-2 gap-2">
            <div class="flex flex-col gap-1">
              <span class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">حشوة سريعة (Padding)</span>
              <div class="flex gap-1">
                <For each={["0", "8px", "14px", "20px"]}>
                  {(v) => (
                    <button
                      type="button"
                      onClick={() => setProp("padding", v === "0" ? "" : v)}
                      class={`flex-1 rounded-lg py-1 text-[10px] font-bold transition-all ${
                        parsed()["padding"] === v
                          ? "bg-main/15 text-main ring-1 ring-main/30"
                          : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                      }`}
                    >
                      {v === "0" ? "0" : v.replace("px", "")}
                    </button>
                  )}
                </For>
              </div>
            </div>
            <div class="flex flex-col gap-1">
              <span class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">زوايا سريعة (Radius)</span>
              <div class="flex gap-1">
                <For each={["0", "8px", "14px", "24px"]}>
                  {(v) => (
                    <button
                      type="button"
                      onClick={() => setProp("border-radius", v)}
                      class={`flex-1 rounded-lg py-1 text-[10px] font-bold transition-all ${
                        parsed()["border-radius"] === v
                          ? "bg-main/15 text-main ring-1 ring-main/30"
                          : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                      }`}
                    >
                      {v === "0" ? "0" : v.replace("px", "")}
                    </button>
                  )}
                </For>
              </div>
            </div>
          </div>

          {/* مسافات */}
          <div class="grid grid-cols-2 gap-3">
            <Field label="Padding">
              <input
                type="text"
                placeholder="8px"
                value={parsed()["padding"] ?? ""}
                onChange={(e) => setLength("padding", e.currentTarget.value)}
                class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
                dir="ltr"
              />
            </Field>
            <Field label="Margin">
              <input
                type="text"
                placeholder="0"
                value={parsed()["margin"] ?? ""}
                onChange={(e) => setProp("margin", e.currentTarget.value)}
                class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
                dir="ltr"
              />
            </Field>
            <Field label="استدارة الزوايا (Radius)">
              <input
                type="text"
                placeholder="10px"
                value={parsed()["border-radius"] ?? ""}
                onChange={(e) => setLength("border-radius", e.currentTarget.value)}
                class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
                dir="ltr"
              />
            </Field>
          </div>

          {/* Flex — only for the free box */}
          <Show when={isBox()}>
          <label class="mb-2 flex items-center gap-2 text-xs font-bold dark:text-gray-200">
            <input
              type="checkbox"
              checked={isFlex()}
              onChange={(e) =>
                setProp("display", e.currentTarget.checked ? "flex" : "")
              }
            />
            عرض العناصر الداخلية بجانب بعض (flex)
          </label>
          </Show>

          <Show when={isBox() && isFlex()}>
            <div class="mb-3 grid grid-cols-2 gap-3">
              <SelectField
                label="الاتجاه"
                value={parsed()["flex-direction"] ?? "row"}
                options={[
                  ["row", "صف →"],
                  ["row-reverse", "صف ←"],
                  ["column", "عمودي ↓"],
                  ["column-reverse", "عمودي ↑"],
                ]}
                onChange={(v) => setProp("flex-direction", v)}
              />
              <SelectField
                label="محاذاة أفقية"
                value={parsed()["justify-content"] ?? "flex-start"}
                options={[
                  ["flex-start", "البداية"],
                  ["center", "الوسط"],
                  ["flex-end", "النهاية"],
                  ["space-between", "تباعد بينهم"],
                  ["space-around", "تباعد حولهم"],
                ]}
                onChange={(v) => setProp("justify-content", v)}
              />
              <SelectField
                label="محاذاة عمودية"
                value={parsed()["align-items"] ?? "stretch"}
                options={[
                  ["stretch", "تمدد"],
                  ["flex-start", "البداية"],
                  ["center", "الوسط"],
                  ["flex-end", "النهاية"],
                ]}
                onChange={(v) => setProp("align-items", v)}
              />
              <Field label="المسافة بين العناصر (gap)">
                <input
                  type="text"
                  placeholder="12px"
                  value={parsed()["gap"] ?? ""}
                  onChange={(e) => setProp("gap", e.currentTarget.value)}
                  class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
                  dir="ltr"
                />
              </Field>
            </div>
          </Show>

          {/* CSS متقدم — نفس الستايل الكامل، مباشرة */}
          <Field label="CSS متقدم (أي خاصية إضافية)">
            <textarea
              rows={3}
              value={styleText()}
              onChange={(e) => commit(e.currentTarget.value)}
              class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 font-mono text-xs dark:border-gray-600"
              dir="ltr"
              placeholder="background-color: #f5f5f5; border-radius: 12px;"
            />
          </Field>
        </div>
  );
}

function Field(props: { label: string; children: any }) {
  return (
    <label class="flex flex-col gap-1 text-[11px] font-bold text-gray-500 dark:text-gray-400">
      {props.label}
      {props.children}
    </label>
  );
}

function SelectField(props: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <Field label={props.label}>
      <select
        value={props.value}
        onChange={(e) => props.onChange(e.currentTarget.value)}
        class="dark:bg-lighter-dark-2 w-full rounded-lg border px-2 py-1.5 text-xs dark:border-gray-600"
      >
        <For each={props.options}>
          {([val, label]) => <option value={val}>{label}</option>}
        </For>
      </select>
    </Field>
  );
}

// A tappable row (label + current color dot) that expands the palette
// inline below it — full-width rows are easy touch targets on mobile.
function ColorField(props: {
  label: string;
  value: string | null;
  open: boolean;
  onToggle: () => void;
  children: any;
}) {
  return (
    <div class="border-darker-light-2 dark:border-lighter-dark-2 rounded-lg border">
      <button
        type="button"
        class="flex min-h-11 w-full touch-manipulation items-center gap-3 px-3 py-2 text-xs font-bold dark:text-gray-200"
        aria-expanded={props.open}
        onClick={props.onToggle}
      >
        <span class="flex-1 text-right">{props.label}</span>
        <span
          class="border-darker-light-2 dark:border-lighter-dark-2 h-5 w-5 shrink-0 rounded-full border"
          style={{ "background-color": props.value || "transparent" }}
        />
      </button>
      <Show when={props.open}>
        <div class="border-darker-light-2 dark:border-lighter-dark-2 border-t">
          {props.children}
        </div>
      </Show>
    </div>
  );
}
