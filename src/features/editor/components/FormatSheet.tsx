// "Aa" format sheet, styled after Google Docs on Android: a bottom sheet
// that slides between a root list of format controls and a leaf panel
// (text style / font / color pickers) using the same sliding root+leaf
// mechanics as MenuSheet.

import {
  ArrowRight,
  ALargeSmall,
  Baseline,
  Check,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Highlighter,
  Minus,
  PaintBucket,
  Pilcrow,
  Plus,
  SlidersHorizontal,
  Subscript,
  Superscript,
  Table2,
  Type,
  X,
  ChevronLeft,
} from "@lucide/solid";
import {
  createEffect,
  For,
  createSignal,
  Show,
  Switch,
  Match,
} from "solid-js";
import type { Editor } from "@tiptap/core";
import {
  FONT_FAMILY_CHOICES,
  DEFAULT_FONT_SIZE,
  MIN_FONT_SIZE,
  MAX_FONT_SIZE,
} from "../lib/formatColors";
import {
  getColumnWidthPercent,
  getTableWidthPercent,
  setColumnWidthPercent,
  setSelectedCellsAttrs,
  setTableAttrs,
  setTableWidthPercent,
} from "../tiptap/extensions/table/tableTransforms";
import type {
  CellBorderStyle,
  CellBorderWidth,
} from "../tiptap/extensions/table/TableCellAttributes";
import {
  CELL_DEFAULT_PADDING,
  CELL_HEIGHT_RANGE,
  CELL_PADDING_RANGE,
} from "../tiptap/extensions/table/TableCellAttributes";
import BoxStylePanel from "./BoxStylePanel";
import { styleTargets } from "../tiptap/extensions/NovaBlockStyle";
import { getCurrentTextDirection, type TextDirection } from "../tiptap/extensions/NovaTextDirection";
import WordColorPicker from "./WordColorPicker";
import { previewColor, sectionHexesOf } from "../lib/sectionColors";

type PanelId =
  | "root"
  | "textStyle"
  | "fontFamily"
  | "textColor"
  | "textBackground"
  | "highlight"
  | "tableFormat"
  | "elementFormat";

type TableScope = "selected" | "table";

const BORDER_STYLE_ITEMS: { value: CellBorderStyle | null; label: string }[] = [
  { value: null, label: "افتراضي" },
  { value: "none", label: "بدون" },
  { value: "solid", label: "متصل" },
  { value: "dashed", label: "متقطع" },
  { value: "dotted", label: "منقط" },
  { value: "double", label: "مزدوج" },
];

const BORDER_WIDTH_ITEMS: { value: CellBorderWidth | null; label: string }[] = [
  { value: null, label: "افتراضي" },
  { value: "thin", label: "رفيع" },
  { value: "medium", label: "متوسط" },
  { value: "thick", label: "سميك" },
];

// Quick choices for the cell size. `null` = back to the theme default.
const CELL_HEIGHT_ITEMS: { value: number | null; label: string }[] = [
  { value: null, label: "تلقائي" },
  { value: 40, label: "40" },
  { value: 60, label: "60" },
  { value: 90, label: "90" },
  { value: 120, label: "120" },
];

const CELL_PADDING_ITEMS: { value: number | null; label: string }[] = [
  { value: null, label: "افتراضي" },
  { value: 0, label: "بدون" },
  { value: 3, label: "ضيق" },
  { value: 14, label: "واسع" },
  { value: 24, label: "أوسع" },
];

const CELL_PADDING_FIELDS: {
  key: "paddingTop" | "paddingBottom" | "paddingRight" | "paddingLeft";
  label: string;
  fallback: number;
}[] = [
  { key: "paddingTop", label: "من الأعلى", fallback: CELL_DEFAULT_PADDING.vertical },
  { key: "paddingBottom", label: "من الأسفل", fallback: CELL_DEFAULT_PADDING.vertical },
  { key: "paddingRight", label: "من اليمين", fallback: CELL_DEFAULT_PADDING.horizontal },
  { key: "paddingLeft", label: "من اليسار", fallback: CELL_DEFAULT_PADDING.horizontal },
];

const TEXT_STYLE_ITEMS: {
  level: 1 | 2 | 3 | 4 | 5 | 6 | null;
  label: string;
  icon: any;
}[] = [
  { level: null, label: "نص عادي", icon: Pilcrow },
  { level: 1, label: "عنوان 1", icon: Heading1 },
  { level: 2, label: "عنوان 2", icon: Heading2 },
  { level: 3, label: "عنوان 3", icon: Heading3 },
  { level: 4, label: "عنوان 4", icon: Heading4 },
  { level: 5, label: "عنوان 5", icon: Heading5 },
  { level: 6, label: "عنوان 6", icon: Heading6 },
];

const LEAF_TITLES: Record<Exclude<PanelId, "root">, string> = {
  textStyle: "نوع النص",
  fontFamily: "الخط",
  textColor: "لون النص",
  textBackground: "لون خلفية النص",
  highlight: "التظليل",
  tableFormat: "تنسيق الجدول",
  elementFormat: "تنسيق العنصر",
};

export default function FormatSheet(props: {
  editor: () => Editor | undefined;
  tick: () => number;
  onClose: () => void;
}) {
  const [panel, setPanel] = createSignal<PanelId>("root");
  const [tableScope, setTableScope] = createSignal<TableScope>("selected");
  const [boxPanelOpen, setBoxPanelOpen] = createSignal(true);

  let wrapperRef: HTMLDivElement | undefined;
  let rootRef: HTMLDivElement | undefined;
  let leafRef: HTMLDivElement | undefined;

createEffect(
  () => panel(),
  (currentPanel) => {
    const el = currentPanel === "root" ? rootRef : leafRef;
    if (el && wrapperRef) {
      wrapperRef.style.height = "40dvh";
    }
  }
);


  // Reads props.tick() first so every reactive read below re-subscribes on
  // each selection/content change, the same trick TiptapReviewEditor uses.
  const ed = () => {
    props.tick();
    return props.editor();
  };

  const currentTextStyleLabel = () => {
    const e = ed();
    if (!e) return TEXT_STYLE_ITEMS[0].label;
    const active = TEXT_STYLE_ITEMS.find((item) =>
      item.level === null
        ? e.isActive("paragraph")
        : e.isActive("heading", { level: item.level }),
    );
    return active?.label ?? TEXT_STYLE_ITEMS[0].label;
  };

  const currentFontFamily = () =>
    (ed()?.getAttributes("textStyle").fontFamily as string | undefined) ?? null;
  const currentFontFamilyLabel = () =>
    FONT_FAMILY_CHOICES.find((f) => f.value === currentFontFamily())?.label ??
    FONT_FAMILY_CHOICES[0].label;

  const currentFontSize = () => {
    const raw = ed()?.getAttributes("textStyle").fontSize as string | undefined;
    const parsed = raw ? parseInt(raw, 10) : DEFAULT_FONT_SIZE;
    return Number.isFinite(parsed) ? parsed : DEFAULT_FONT_SIZE;
  };

  const currentColor = () =>
    (ed()?.getAttributes("textStyle").color as string | undefined) ?? null;
  const currentBackground = () =>
    (ed()?.getAttributes("textStyle").backgroundColor as string | undefined) ??
    null;
  const currentHighlight = () =>
    (ed()?.getAttributes("highlight").color as string | undefined) ?? null;

  // Colors chosen from "لون القسم" are references (var(--nova-*)), which only
  // exist inside the document. Palette chips live outside it, so they are
  // painted with the section's real hex instead.
  const sectionHexes = () => sectionHexesOf(ed());
  const preview = (v: string | null) =>
    v === null ? null : (previewColor(v, sectionHexes()) ?? null);

  const isSubscript = () => ed()?.isActive("subscript") ?? false;
  const currentDirection = (): TextDirection => getCurrentTextDirection(ed());
  const setTextDirection = (dir: TextDirection) => {
    ed()?.chain().focus().setTextDirection(dir).run();
  };
  const isSuperscript = () => ed()?.isActive("superscript") ?? false;

  const isInTable = () => ed()?.isActive("table") ?? false;

  // Any element around the cursor (paragraph, list, shape, box...) can be
  // formatted from the same panel.
  const hasElement = () => {
    const e = ed();
    return e ? styleTargets(e).length > 0 : false;
  };

  // Reads whichever cell type (data cell or header cell) the selection is
  // currently anchored in — same fallback getAttributes needs since the
  // two node types carry the same style attributes independently.
  const currentCellAttrs = () => {
    const e = ed();
    if (!e) return {} as Record<string, unknown>;
    return e.isActive("tableHeader")
      ? e.getAttributes("tableHeader")
      : e.getAttributes("tableCell");
  };

  const currentCellBackground = () =>
    (currentCellAttrs().backgroundColor as string | undefined) ?? null;
  const currentBorderStyle = () =>
    (currentCellAttrs().borderStyle as CellBorderStyle | undefined) ?? null;
  const currentBorderWidth = () =>
    (currentCellAttrs().borderWidth as CellBorderWidth | undefined) ?? null;
  const currentBorderColor = () =>
    (currentCellAttrs().borderColor as string | undefined) ?? null;

  // Cell size (px). `null` = not set, the theme default applies.
  const cellNumber = (key: string) => {
    const v = currentCellAttrs()[key];
    return typeof v === "number" ? v : null;
  };
  // Which quick padding choice is active: null (default), a number when all
  // four sides are equal, or undefined when the sides differ.
  const paddingPreset = () => {
    const sides = CELL_PADDING_FIELDS.map((f) => cellNumber(f.key));
    return sides.every((v) => v === sides[0]) ? sides[0] : undefined;
  };

  // Word-style preferred widths, in percent. `ed()` re-reads on every editor
  // transaction, so these follow the cursor / selection automatically.
  const tableWidthPct = () => {
    const e = ed();
    return e ? getTableWidthPercent(e) : null;
  };
  const columnWidthPct = () => {
    const e = ed();
    return e ? getColumnWidthPercent(e) : null;
  };

  const applyTableAttrs = (attrs: Record<string, unknown>) => {
    const e = ed();
    if (!e) return;
    if (tableScope() === "table") setTableAttrs(e, attrs);
    else setSelectedCellsAttrs(e, attrs);
  };

  const setTextStyle = (level: 1 | 2 | 3 | 4 | 5 | 6 | null) => {
    const e = ed();
    if (!e) return;
    if (level === null) e.chain().focus().setParagraph().run();
    else e.chain().focus().toggleHeading({ level }).run();
    setPanel("root");
  };

  const setFontFamily = (value: string | null) => {
    const e = ed();
    if (!e) return;
    if (value === null) e.chain().focus().unsetFontFamily().run();
    else e.chain().focus().setFontFamily(value).run();
    setPanel("root");
  };

  const setFontSize = (size: number) => {
    const clamped = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size));
    ed()?.chain().focus().setFontSize(`${clamped}px`).run();
  };

  const applyColor = (
    target: "textColor" | "textBackground" | "highlight",
    value: string | null,
  ) => {
    const e = ed();
    if (!e) return;
    if (target === "textColor") {
      value
        ? e.chain().focus().setColor(value).run()
        : e.chain().focus().unsetColor().run();
    } else if (target === "textBackground") {
      value
        ? e.chain().focus().setBackgroundColor(value).run()
        : e.chain().focus().unsetBackgroundColor().run();
    } else {
      value
        ? e.chain().focus().toggleHighlight({ color: value }).run()
        : e.chain().focus().unsetHighlight().run();
    }
    setPanel("root");
  };

  return (
    <div
      ref={wrapperRef}
      dir="rtl"
      class="format-sheet shrink-0 grow"
      style={{
        transition: "height 0.2s ease",
        display: "flex",
        "flex-direction": "column",
        "max-height": "65dvh",
      }}
    >
      <div
        class="sheet-track min-h-0 flex-1 overflow-y-hidden"
        style={{
          display: "flex",
          width: "200%",
          transform: panel() === "root" ? "translateX(0%)" : "translateX(50%)",
          transition: "transform 0.25s ease",
        }}
      >
        {/* ROOT PANEL */}
        <div
          ref={rootRef}
          class="flex w-full flex-col gap-1.5 p-2.5"
          dir="rtl"
        >
          <div
            class="border-line-light dark:border-line-dark flex items-center justify-between border-b px-1 pb-2"
            dir="rtl"
          >
            <span class="text-ink-light dark:text-ink-dark text-sm font-black">تنسيق النص والعناصر</span>
            <button
              type="button"
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:scale-95"
              aria-label="إغلاق"
              onClick={props.onClose}
            >
              <X size={16} />
            </button>
          </div>
          <div class="flex w-full flex-col gap-1 overflow-y-auto px-0.5 pt-0.5 pb-1">

            <FormatRow
              icon={Heading}
              label="نوع النص"
              trailingLabel={currentTextStyleLabel()}
              onClick={() => setPanel("textStyle")}
            />
            <FormatRow
              icon={Type}
              label="الخط"
              trailingLabel={currentFontFamilyLabel()}
              onClick={() => setPanel("fontFamily")}
            />
            <FontSizeRow
              icon={ALargeSmall}
              label="حجم الخط"
              value={currentFontSize()}
              onDecrement={() => setFontSize(currentFontSize() - 1)}
              onIncrement={() => setFontSize(currentFontSize() + 1)}
            />
            <div class="border-darker-light-2 dark:border-lighter-dark-2 my-1 border-t" />
            <FormatRow
              icon={Baseline}
              label="لون النص"
              swatch={preview(currentColor())}
              onClick={() => setPanel("textColor")}
            />
            <FormatRow
              icon={PaintBucket}
              label="لون خلفية النص"
              swatch={preview(currentBackground())}
              onClick={() => setPanel("textBackground")}
            />
            <FormatRow
              icon={Highlighter}
              label="التظليل"
              swatch={preview(currentHighlight())}
              onClick={() => setPanel("highlight")}
            />
            <Show when={isInTable()}>
              <div class="border-line-light dark:border-line-dark my-1 border-t" />
              <FormatRow
                icon={Table2}
                label="تنسيق الجدول"
                trailingLabel="الخلفية والحدود والمسافات"
                onClick={() => setPanel("tableFormat")}
              />
            </Show>
            <Show when={hasElement()}>
              <div class="border-line-light dark:border-line-dark my-1 border-t" />
              <FormatRow
                icon={SlidersHorizontal}
                label="تنسيق العنصر (معاينة)"
                trailingLabel="أنماط جاهزة، الحجم، الألوان"
                onClick={() => setPanel("elementFormat")}
              />
            </Show>
            <div class="border-line-light dark:border-line-dark my-1 border-t" />
            <div class="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-95 ${
                  currentDirection() === "rtl"
                    ? "bg-main/15 text-main ring-1 ring-main/30"
                    : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                }`}
                title="اتجاه من اليمين إلى اليسار (RTL)"
                aria-label="اتجاه من اليمين إلى اليسار"
                aria-pressed={currentDirection() === "rtl"}
                onClick={() => setTextDirection("rtl")}
              >
                <span>RTL</span>
                <span class="text-[10px] opacity-80">يمين ← يسار</span>
              </button>
              <button
                type="button"
                class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-95 ${
                  currentDirection() === "ltr"
                    ? "bg-main/15 text-main ring-1 ring-main/30"
                    : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                }`}
                title="اتجاه من اليسار إلى اليمين (LTR)"
                aria-label="اتجاه من اليسار إلى اليمين"
                aria-pressed={currentDirection() === "ltr"}
                onClick={() => setTextDirection("ltr")}
              >
                <span>LTR</span>
                <span class="text-[10px] opacity-80">يسار → يمين</span>
              </button>
            </div>
            <div class="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-95 ${
                  isSubscript()
                    ? "bg-main/15 text-main ring-1 ring-main/30"
                    : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                }`}
                title="نص سفلي (Subscript)"
                onClick={() => ed()?.chain().focus().toggleSubscript().run()}
              >
                <Subscript size={16} />
                <span>نص سفلي</span>
              </button>
              <button
                type="button"
                class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-95 ${
                  isSuperscript()
                    ? "bg-main/15 text-main ring-1 ring-main/30"
                    : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
                }`}
                title="نص علوي (Superscript)"
                onClick={() => ed()?.chain().focus().toggleSuperscript().run()}
              >
                <Superscript size={16} />
                <span>نص علوي</span>
              </button>
            </div>
          </div>
        </div>

        {/* LEAF PANEL */}
        <div
          ref={leafRef}
          class="flex min-h-0 w-full flex-col overflow-hidden p-2.5"
          dir="rtl"
        >
          <Show when={panel() !== "root"}>
            <div class="border-line-light dark:border-line-dark mb-1.5 flex w-full shrink-0 items-center gap-2 border-b px-1 pb-2">
              <button
                type="button"
                class="text-ink-light dark:text-ink-dark flex flex-1 shrink-0 items-center gap-2 text-sm font-black"
                onClick={() => setPanel("root")}
              >
                <span class="bg-chip-light dark:bg-chip-dark flex size-8 items-center justify-center rounded-full">
                  <ArrowRight size={16} />
                </span>
                <span class="flex-1 text-right">
                  {LEAF_TITLES[panel() as Exclude<PanelId, "root">]}
                </span>
              </button>
              <button
                type="button"
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:scale-95"
                aria-label="إغلاق"
                onClick={props.onClose}
              >
                <X size={16} />
              </button>
            </div>

            {/* Only this body scrolls; the back button above never moves. */}
            <div class="min-h-0 flex-1 overflow-y-auto">
              <Switch>
                <Match when={panel() === "textStyle"}>
                  <For each={TEXT_STYLE_ITEMS}>
                    {(item) => (
                      <ListItemRow
                        icon={item.icon}
                        label={item.label}
                        active={
                          item.level === null
                            ? (ed()?.isActive("paragraph") ?? false)
                            : (ed()?.isActive("heading", {
                                level: item.level,
                              }) ?? false)
                        }
                        onClick={() => setTextStyle(item.level)}
                      />
                    )}
                  </For>
                </Match>

                <Match when={panel() === "fontFamily"}>
                  <For each={FONT_FAMILY_CHOICES}>
                    {(choice) => (
                      <ListItemRow
                        label={choice.label}
                        active={currentFontFamily() === choice.value}
                        previewStyle={{ "font-family": choice.previewFont }}
                        onClick={() => setFontFamily(choice.value)}
                      />
                    )}
                  </For>
                </Match>

                <Match when={panel() === "textColor"}>
                  <WordColorPicker
                    sectionHexes={sectionHexes()}
                    current={currentColor()}
                    resetLabel="افتراضي"
                    onSelect={(v) => applyColor("textColor", v)}
                  />
                </Match>

                <Match when={panel() === "elementFormat"}>
                  <BoxStylePanel
                    editor={ed()!}
                    onClose={() => void setBoxPanelOpen(false)}
                  />
                </Match>

                <Match when={panel() === "textBackground"}>
                  <WordColorPicker
                    sectionHexes={sectionHexes()}
                    current={currentBackground()}
                    resetLabel="بلا لون"
                    onSelect={(v) => applyColor("textBackground", v)}
                  />
                </Match>

                <Match when={panel() === "highlight"}>
                  <WordColorPicker
                    sectionHexes={sectionHexes()}
                    current={currentHighlight()}
                    resetLabel="بلا تظليل"
                    onSelect={(v) => applyColor("highlight", v)}
                  />
                </Match>

                <Match when={panel() === "tableFormat"}>
                  <div class="flex flex-col gap-4 px-1 py-2">
                    {/* Word ▸ Table Properties ▸ Preferred width ▸ Percent */}
                    <div class="flex flex-col gap-2">
                      <PercentField
                        label="عرض الجدول"
                        value={tableWidthPct()}
                        min={10}
                        max={100}
                        onCommit={(v) => {
                          const e = ed();
                          if (e) setTableWidthPercent(e, v);
                        }}
                      />
                      <PercentField
                        label="عرض العمود / الخلية"
                        value={columnWidthPct()}
                        min={5}
                        max={95}
                        onCommit={(v) => {
                          const e = ed();
                          if (e) setColumnWidthPercent(e, v);
                        }}
                      />
                      <div
                        class="px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        عرض العمود نسبةً من عرض الجدول، والأعمدة الأخرى تتقاسم
                        الباقي ليبقى المجموع ١٠٠٪.
                      </div>
                    </div>

                    <div class="border-darker-light-2 dark:border-lighter-dark-2 border-t" />

                    {/* Scope: apply the pickers below to the selected cells
                      only, or to every cell in the table at once. */}
                    <div class="bg-darker-light-1 dark:bg-lighter-dark-2 flex items-center gap-1 rounded-full p-1 text-sm">
                      <button
                        type="button"
                        class={["flex-1 rounded-full py-1.5", {
                          "bg-main-light dark:bg-lighter-dark-1 shadow-sm":
                            tableScope() === "selected",
                        }]}
                        onClick={() => setTableScope("selected")}
                      >
                        الخلايا المحددة
                      </button>
                      <button
                        type="button"
                        class={["flex-1 rounded-full py-1.5", {
                          "bg-main-light dark:bg-lighter-dark-1 shadow-sm":
                            tableScope() === "table",
                        }]}
                        onClick={() => setTableScope("table")}
                      >
                        كل الجدول
                      </button>
                    </div>

                    <div>
                      <div
                        class="mb-1 px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        خلفية الخلية
                      </div>
                      <WordColorPicker
                        sectionHexes={sectionHexes()}
                        current={currentCellBackground()}
                        resetLabel="بلا لون"
                        onSelect={(v) =>
                          applyTableAttrs({ backgroundColor: v })
                        }
                      />
                    </div>

                    <div class="border-darker-light-2 dark:border-lighter-dark-2 border-t" />

                    <div>
                      <div
                        class="mb-1 px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        شكل الحدود
                      </div>
                      <div class="flex flex-wrap gap-2 px-1">
                        <For each={BORDER_STYLE_ITEMS}>
                          {(item) => (
                            <button
                              type="button"
                              class={["hover:bg-darker-light-1 dark:hover:bg-lighter-dark-2 rounded-full border px-3 py-1.5 text-sm", {
                                "border-2": currentBorderStyle() === item.value,
                              }]}
                              style={{
                                "border-color":
                                  currentBorderStyle() === item.value
                                    ? "var(--color-main)"
                                    : "var(--editor-chrome-border)",
                                color:
                                  currentBorderStyle() === item.value
                                    ? "var(--color-main)"
                                    : "inherit",
                              }}
                              onClick={() =>
                                applyTableAttrs({ borderStyle: item.value })
                              }
                            >
                              {item.label}
                            </button>
                          )}
                        </For>
                      </div>
                    </div>

                    <div class="border-darker-light-2 dark:border-lighter-dark-2 border-t" />

                    <div>
                      <div
                        class="mb-1 px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        حجم الحد
                      </div>
                      <div class="flex flex-wrap gap-2 px-1">
                        <For each={BORDER_WIDTH_ITEMS}>
                          {(item) => (
                            <button
                              type="button"
                              class={["hover:bg-darker-light-1 dark:hover:bg-lighter-dark-2 rounded-full border px-3 py-1.5 text-sm", {
                                "border-2": currentBorderWidth() === item.value,
                              }]}
                              style={{
                                "border-color":
                                  currentBorderWidth() === item.value
                                    ? "var(--color-main)"
                                    : "var(--editor-chrome-border)",
                                color:
                                  currentBorderWidth() === item.value
                                    ? "var(--color-main)"
                                    : "inherit",
                              }}
                              onClick={() =>
                                applyTableAttrs({ borderWidth: item.value })
                              }
                            >
                              {item.label}
                            </button>
                          )}
                        </For>
                      </div>
                    </div>

                    <div class="border-darker-light-2 dark:border-lighter-dark-2 border-t" />

                    <div>
                      <div
                        class="mb-1 px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        لون الحدود
                      </div>
                      <WordColorPicker
                        sectionHexes={sectionHexes()}
                        current={currentBorderColor()}
                        resetLabel="افتراضي"
                        onSelect={(v) => applyTableAttrs({ borderColor: v })}
                      />
                    </div>

                    <div class="border-darker-light-2 dark:border-lighter-dark-2 border-t" />

                    {/* Word ▸ Table Properties ▸ Row ▸ Height (At least).
                      Follows the same "selected cells / whole table" scope. */}
                    <div class="flex flex-col gap-2">
                      <div
                        class="px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        ارتفاع الخلية
                      </div>
                      <OptionChips
                        items={CELL_HEIGHT_ITEMS}
                        active={cellNumber("cellHeight")}
                        onSelect={(v) => applyTableAttrs({ cellHeight: v })}
                      />
                      <PxField
                        label="ارتفاع مخصّص"
                        value={cellNumber("cellHeight")}
                        fallback={32}
                        min={CELL_HEIGHT_RANGE.min}
                        max={CELL_HEIGHT_RANGE.max}
                        step={8}
                        placeholder="تلقائي"
                        onCommit={(v) => applyTableAttrs({ cellHeight: v })}
                      />
                      <div
                        class="px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        هذا هو الحد الأدنى للارتفاع: يكبر الصف تلقائيًا إذا احتاج
                        المحتوى مساحة أكبر.
                      </div>
                    </div>

                    <div class="border-darker-light-2 dark:border-lighter-dark-2 border-t" />

                    {/* Word ▸ Table Properties ▸ Cell ▸ Options ▸ Cell margins */}
                    <div class="flex flex-col gap-2">
                      <div
                        class="px-1 text-xs"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        هوامش الخلية (المسافة بين الحدود والنص)
                      </div>
                      <OptionChips
                        items={CELL_PADDING_ITEMS}
                        active={paddingPreset()}
                        onSelect={(v) =>
                          applyTableAttrs({
                            paddingTop: v,
                            paddingRight: v,
                            paddingBottom: v,
                            paddingLeft: v,
                          })
                        }
                      />
                      <For each={CELL_PADDING_FIELDS}>
                        {(field) => (
                          <PxField
                            label={field.label}
                            value={cellNumber(field.key)}
                            fallback={field.fallback}
                            min={CELL_PADDING_RANGE.min}
                            max={CELL_PADDING_RANGE.max}
                            step={2}
                            placeholder={String(field.fallback)}
                            onCommit={(v) => applyTableAttrs({ [field.key]: v })}
                          />
                        )}
                      </For>
                    </div>
                  </div>
                </Match>
              </Switch>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}

/** Parses "12", "١٢", "۱۲", "12,5" or "12٫5" (Arabic-Indic digits / separators). */
function parseLocalizedNumber(raw: string): number {
  return parseFloat(
    raw
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // ٠-٩
      .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace("٫", ".")
      .replace(",", "."),
  );
}

/** Row of pill buttons for a handful of quick choices (one of them can be "active"). */
function OptionChips<T extends number | null>(props: {
  items: { value: T; label: string }[];
  active: T | undefined;
  onSelect: (value: T) => void;
}) {
  return (
    <div class="flex flex-wrap gap-2 px-1">
      <For each={props.items}>
        {(item) => {
          const on = () => props.active === item.value;
          return (
            <button
              type="button"
              class={["hover:bg-darker-light-1 dark:hover:bg-lighter-dark-2 rounded-full border px-3 py-1.5 text-sm", { "border-2": on() }]}
              style={{
                "border-color": on()
                  ? "var(--color-main)"
                  : "var(--editor-chrome-border)",
                color: on() ? "var(--color-main)" : "inherit",
              }}
              onClick={() => props.onSelect(item.value)}
            >
              {item.label}
            </button>
          );
        }}
      </For>
    </div>
  );
}

/**
 * Pixel field with − / + buttons and a reset button. Unlike PercentField the
 * value can be "not set" (null = theme default): the box then shows the
 * placeholder, and − / + start counting from `fallback`.
 */
function PxField(props: {
  label: string;
  value: number | null;
  fallback: number;
  min: number;
  max: number;
  step: number;
  placeholder?: string;
  onCommit: (v: number | null) => void;
}) {
  const fmt = (v: number | null) =>
    v == null ? "" : String(Math.round(v * 10) / 10);
  const clamp = (v: number) => Math.min(props.max, Math.max(props.min, v));
  let input: HTMLInputElement | undefined;

  const commit = (v: number | null) => {
    props.onCommit(v == null ? null : clamp(v));
    // Show what was really applied (clamped / rounded / reset).
    if (input) input.value = fmt(props.value);
  };
  const base = () => props.value ?? props.fallback;
  const stepBtn =
    "hover:bg-darker-light-1 dark:hover:bg-lighter-dark-2 flex size-10 items-center justify-center rounded-full border disabled:opacity-40";

  return (
    <div class="flex items-center justify-between gap-3 px-1">
      <span class="text-sm">{props.label}</span>
      <div class="flex items-center gap-1" dir="ltr">
        <button
          type="button"
          class={stepBtn}
          style={{ "border-color": "var(--editor-chrome-border)" }}
          aria-label="إنقاص"
          onClick={() => commit(base() - props.step)}
        >
          <Minus size={16} />
        </button>
        <input
          ref={input}
          type="text"
          inputmode="decimal"
          class="w-16 rounded border bg-transparent px-2 py-2 text-center"
          style={{
            "border-color": "var(--editor-chrome-border)",
            "font-size": "16px", // 16px: iOS doesn't zoom on focus
          }}
          placeholder={props.placeholder}
          value={fmt(props.value)}
          onChange={(e) => {
            const raw = e.currentTarget.value.trim();
            if (raw === "") return commit(null); // empty box = back to default
            const n = parseLocalizedNumber(raw);
            if (Number.isFinite(n)) commit(n);
            else e.currentTarget.value = fmt(props.value);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <span class="w-5 text-sm">px</span>
        <button
          type="button"
          class={stepBtn}
          style={{ "border-color": "var(--editor-chrome-border)" }}
          aria-label="زيادة"
          onClick={() => commit(base() + props.step)}
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          class={stepBtn}
          style={{ "border-color": "var(--editor-chrome-border)" }}
          disabled={props.value == null}
          aria-label="إعادة للافتراضي"
          title="إعادة للافتراضي"
          onClick={() => commit(null)}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

/** Number field in percent with − / + buttons (like Word's spinner). */
function PercentField(props: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  onCommit: (v: number) => void;
}) {
  const fmt = (v: number | null) =>
    v == null ? "" : String(Math.round(v * 10) / 10);
  const clamp = (v: number) => Math.min(props.max, Math.max(props.min, v));
  let input: HTMLInputElement | undefined;

  const commit = (v: number) => {
    props.onCommit(clamp(v));
    // Show what was really applied (clamped / rounded).
    if (input) input.value = fmt(props.value);
  };
  const parse = parseLocalizedNumber;
  const stepBtn =
    "hover:bg-darker-light-1 dark:hover:bg-lighter-dark-2 flex size-10 items-center justify-center rounded-full border disabled:opacity-40";

  return (
    <div class="flex items-center justify-between gap-3 px-1">
      <span class="text-sm">{props.label}</span>
      <div class="flex items-center gap-1" dir="ltr">
        <button
          type="button"
          class={stepBtn}
          style={{ "border-color": "var(--editor-chrome-border)" }}
          disabled={props.value == null}
          aria-label="إنقاص"
          onClick={() => props.value != null && commit(props.value - 5)}
        >
          <Minus size={16} />
        </button>
        <input
          ref={input}
          type="text"
          inputmode="decimal"
          class="w-16 rounded border bg-transparent px-2 py-2 text-center"
          style={{
            "border-color": "var(--editor-chrome-border)",
            "font-size": "16px", // 16px: iOS doesn't zoom on focus
          }}
          value={fmt(props.value)}
          disabled={props.value == null}
          onChange={(e) => {
            const n = parse(e.currentTarget.value);
            if (Number.isFinite(n)) commit(n);
            else e.currentTarget.value = fmt(props.value);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <span class="w-4 text-sm">%</span>
        <button
          type="button"
          class={stepBtn}
          style={{ "border-color": "var(--editor-chrome-border)" }}
          disabled={props.value == null}
          aria-label="زيادة"
          onClick={() => props.value != null && commit(props.value + 5)}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

function FormatRow(props: {
  icon: any;
  label: string;
  trailingLabel?: string;
  /** undefined = no swatch shown; null = empty/"unset" swatch; string = colored swatch */
  swatch?: string | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class="group hover:bg-chip-light dark:hover:bg-chip-dark text-ink-light dark:text-ink-dark flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-bold transition-colors active:scale-[0.99]"
      onClick={props.onClick}
    >
      <span class="bg-main/10 text-main flex size-8 shrink-0 items-center justify-center rounded-lg">
        <props.icon size={16} />
      </span>
      <span class="flex-1 text-right">{props.label}</span>
      <Show when={props.trailingLabel}>
        <span class="text-xs" style={{ color: "var(--muted-foreground)" }}>
          {props.trailingLabel}
        </span>
      </Show>
      <Show when={props.swatch !== undefined}>
        <span
          class="h-5 w-5 shrink-0 rounded-full border"
          style={{
            "border-color": "var(--editor-chrome-border)",
            "background-color": props.swatch || "transparent",
          }}
        />
      </Show>
      <ChevronLeft
        size={16}
        class="shrink-0"
        style={{ color: "var(--muted-foreground)" }}
      />
    </button>
  );
}

function ListItemRow(props: {
  icon?: any;
  label: string;
  active: boolean;
  previewStyle?: any;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class="hover:bg-darker-light-1 dark:hover:bg-lighter-dark-2 flex w-full items-center gap-3 rounded px-3 py-2.5 text-sm"
      onClick={props.onClick}
    >
      <Show when={props.icon}>
        <props.icon size={18} class="shrink-0" />
      </Show>
      <span class="flex-1 text-right" style={props.previewStyle}>
        {props.label}
      </span>
      <Show when={props.active}>
        <Check
          size={16}
          class="shrink-0"
          style={{ color: "var(--color-main)" }}
        />
      </Show>
    </button>
  );
}

function FontSizeRow(props: {
  icon: any;
  label: string;
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
}) {
  return (
    <div class="flex w-full items-center gap-3 px-2.5 py-2 text-sm">
      <span class="bg-main/10 text-main flex size-8 shrink-0 items-center justify-center rounded-lg">
        <props.icon size={16} />
      </span>
      <span class="text-ink-light dark:text-ink-dark flex-1 text-right font-bold">{props.label}</span>
      <div class="bg-chip-light dark:bg-chip-dark flex items-center gap-1 rounded-xl p-1">
        <button
          type="button"
          class="bg-surface-light dark:bg-surface-dark text-ink-soft-light dark:text-ink-soft-dark flex size-7 items-center justify-center rounded-lg shadow-sm active:scale-95"
          title="تصغير"
          onClick={props.onDecrement}
        >
          <Minus size={14} />
        </button>
        <span class="text-ink-light dark:text-ink-dark w-8 text-center text-xs font-black tabular-nums">{props.value}</span>
        <button
          type="button"
          class="bg-surface-light dark:bg-surface-dark text-ink-soft-light dark:text-ink-soft-dark flex size-7 items-center justify-center rounded-lg shadow-sm active:scale-95"
          title="تكبير"
          onClick={props.onIncrement}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}
