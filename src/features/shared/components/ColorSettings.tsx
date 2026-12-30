// Settings card: brand presets + modern interactive HSV color picker + advanced per-color customisation.
// State and storage live in lib/colorOverrides.ts; defaults live in
// styles/colors.css. This file is only the UI.

import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import { toast } from "solid-sonner";
import {
  BRAND_TOKENS,
  NEUTRAL_TOKENS,
  PRESETS,
  exportColors,
  importColors,
  resetAllColors,
  resetColor,
  setColor,
  setPreset,
  useColors,
} from "../lib/colorOverrides";
import {
  colorfulQuizTags,
  setColorfulQuizTags,
} from "../../quizzes/utils/tagColors";

// ───────────── Color math (HEX <-> RGB <-> HSV + contrast) ─────────────

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const HUE_GRADIENT =
  "linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)";

const QUICK_SWATCHES = [
  "#9333ea", // بنفسجي
  "#7c3aed", // نيلي بنفسجي
  "#4f46e5", // نيلي
  "#2563eb", // أزرق
  "#1887d7", // أزرق سماوي
  "#06b6d4", // تركوازي
  "#0d9488", // أخضر مائي
  "#10b981", // زمردي
  "#f59e0b", // عنبري
  "#ea580c", // برتقالي
  "#e11d48", // وردي قرمزي
  "#7e354d", // عنابي
] as const;

type Hsv = { h: number; s: number; v: number };

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [147, 51, 234];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToHsv(hex: string): Hsv {
  const [rRaw, gRaw, bRaw] = hexToRgb(hex);
  const r = rRaw / 255;
  const g = gRaw / 255;
  const b = bRaw / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h: Math.round(h), s, v };
}

function hsvToHex(h: number, s: number, v: number): string {
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const hn = ((h % 360) + 360) % 360;

  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function normalizeHex(raw: string): string | null {
  let clean = raw.trim();
  if (!clean.startsWith("#")) clean = `#${clean}`;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    const [, r, g, b] = clean;
    clean = `#${r}${r}${g}${g}${b}${b}`;
  }
  return HEX_RE.test(clean) ? clean.toLowerCase() : null;
}

// ───────────── Reusable Interactive HSV Picker ─────────────

interface ModernColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  showSwatches?: boolean;
  showPreview?: boolean;
  compact?: boolean;
}

function ModernColorPicker(props: ModernColorPickerProps) {
  let areaRef: HTMLDivElement | undefined;
  let dragging = false;

  const [hsv, setHsv] = createSignal<Hsv>(hexToHsv(props.value));
  const [hexDraft, setHexDraft] = createSignal(props.value);
  const [hexFocused, setHexFocused] = createSignal(false);

  // Sync external changes (e.g. selecting a preset or clicking reset).
  createEffect(
    () => props.value,
    (next) => {
      const normalized = normalizeHex(next);
      if (!normalized) return;
      if (!hexFocused()) setHexDraft(normalized);
      const currentHex = hsvToHex(hsv().h, hsv().s, hsv().v);
      if (currentHex !== normalized) {
        const parsed = hexToHsv(normalized);
        // Preserve user hue on pure black/white/gray so the hue slider doesn't jump to 0.
        setHsv((prev) => ({
          h: parsed.s < 1 ? prev.h : parsed.h,
          s: parsed.s,
          v: parsed.v,
        }));
      }
    },
  );

  const commitHsv = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexDraft(hex);
    props.onChange(hex);
  };

  const updateFromPointer = (clientX: number, clientY: number) => {
    if (!areaRef) return;
    const rect = areaRef.getBoundingClientRect();
    const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
    const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
    commitHsv({ h: hsv().h, s, v });
  };

  const onAreaPointerDown = (e: PointerEvent) => {
    dragging = true;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const onAreaPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const onAreaPointerUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onHexInput = (raw: string) => {
    setHexDraft(raw);
    const normalized = normalizeHex(raw);
    if (normalized) {
      const parsed = hexToHsv(normalized);
      setHsv((prev) => ({
        h: parsed.s < 1 ? prev.h : parsed.h,
        s: parsed.s,
        v: parsed.v,
      }));
      props.onChange(normalized);
    }
  };

  const onHexBlur = () => {
    setHexFocused(false);
    const normalized = normalizeHex(hexDraft());
    setHexDraft(normalized ?? props.value);
  };

  const pureHueHex = createMemo(() => hsvToHex(hsv().h, 100, 100));
  const whiteContrast = createMemo(() => contrastRatio(props.value, "#ffffff"));
  const contrastLabel = createMemo(() => {
    const ratio = whiteContrast();
    if (ratio >= 4.5) return { text: `تباين ممتاز ${ratio.toFixed(1)}:1`, ok: true };
    if (ratio >= 3) return { text: `تباين مقبول ${ratio.toFixed(1)}:1`, ok: true };
    return { text: `تباين ضعيف مع الأبيض ${ratio.toFixed(1)}:1`, ok: false };
  });

  const copyHex = async () => {
    try {
      await navigator.clipboard.writeText(props.value);
      toast.success(`تم نسخ ${props.value}`);
    } catch {
      toast.error("تعذر نسخ الكود");
    }
  };

  return (
    <div class="flex flex-col gap-3" dir="ltr">
      {/* 2D Saturation / Value area */}
      <div
        ref={areaRef}
        role="application"
        aria-label="لوحة اختيار التشبع والسطوع"
        onPointerDown={onAreaPointerDown}
        onPointerMove={onAreaPointerMove}
        onPointerUp={onAreaPointerUp}
        onPointerCancel={onAreaPointerUp}
        style={{ "background-color": pureHueHex() }}
        class={`relative w-full cursor-crosshair touch-none overflow-hidden rounded-xl border border-black/10 select-none dark:border-white/10 ${
          props.compact ? "h-32" : "h-40"
        }`}
      >
        <div
          class="pointer-events-none absolute inset-0"
          style={{
            background: "linear-gradient(to right, #ffffff, rgba(255,255,255,0))",
          }}
        />
        <div
          class="pointer-events-none absolute inset-0"
          style={{
            background: "linear-gradient(to top, #000000, rgba(0,0,0,0))",
          }}
        />
        {/* Thumb */}
        <span
          class="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.45),0_2px_6px_rgba(0,0,0,0.35)]"
          style={{
            left: `${hsv().s}%`,
            top: `${100 - hsv().v}%`,
            "background-color": props.value,
          }}
        />
      </div>

      {/* Hue slider */}
      <div class="flex items-center gap-2.5">
        <span
          class="border-line-light dark:border-line-dark h-8 w-8 shrink-0 rounded-full border shadow-inner"
          style={{ "background-color": props.value }}
        />
        <input
          type="range"
          min="0"
          max="359"
          step="1"
          value={hsv().h}
          aria-label="درجة اللون"
          onInput={(e) =>
            commitHsv({
              h: Number(e.currentTarget.value),
              s: hsv().s,
              v: hsv().v,
            })
          }
          style={{ background: HUE_GRADIENT }}
          class="h-3.5 w-full cursor-pointer appearance-none rounded-full outline-none [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-[0_0_0_1.5px_rgba(0,0,0,0.35),0_2px_4px_rgba(0,0,0,0.25)] [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1.5px_rgba(0,0,0,0.35),0_2px_4px_rgba(0,0,0,0.25)]"
        />
      </div>

      {/* HEX input + copy + native picker fallback */}
      <div class="flex items-center gap-2" dir="rtl">
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-w-0 flex-1 items-center rounded-xl border px-2.5 py-1.5">
          <span class="text-ink-muted-light dark:text-ink-muted-dark ml-1.5 text-[11px] font-bold">
            HEX
          </span>
          <input
            type="text"
            dir="ltr"
            spellcheck={false}
            maxLength={7}
            value={hexDraft()}
            onFocus={() => setHexFocused(true)}
            onBlur={onHexBlur}
            onInput={(e) => onHexInput(e.currentTarget.value)}
            class="text-ink-light dark:text-ink-dark w-full bg-transparent font-mono text-xs font-semibold outline-none"
          />
        </div>

        <button
          type="button"
          onClick={copyHex}
          class="bg-chip-light dark:bg-chip-dark text-ink-light dark:text-ink-dark shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95"
        >
          نسخ
        </button>

        <label
          title="اختيار من النظام"
          class="bg-chip-light dark:bg-chip-dark text-ink-light dark:text-ink-dark relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl text-xs transition active:scale-95"
        >
          <input
            type="color"
            value={props.value}
            onInput={(e) => props.onChange(e.currentTarget.value)}
            class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
          <span aria-hidden="true">🎨</span>
        </label>
      </div>

      {/* Quick curated swatches */}
      <Show when={props.showSwatches}>
        <div class="flex flex-wrap items-center justify-between gap-1.5" dir="rtl">
          <For each={QUICK_SWATCHES}>
            {(swatch) => {
              const active = () => props.value.toLowerCase() === swatch;
              return (
                <button
                  type="button"
                  title={swatch}
                  onClick={() => props.onChange(swatch)}
                  style={{ "background-color": swatch }}
                  class={`h-6 w-6 rounded-full border-2 transition-transform active:scale-90 ${
                    active()
                      ? "scale-110 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.45)] dark:shadow-[0_0_0_2px_rgba(255,255,255,0.75)]"
                      : "border-transparent"
                  }`}
                />
              );
            }}
          </For>
        </div>
      </Show>

      {/* Live preview + contrast feedback */}
      <Show when={props.showPreview}>
        <div
          class="border-line-light dark:border-line-dark flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
          dir="rtl"
        >
          <div class="flex items-center gap-2">
            <span
              class="rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-sm"
              style={{ "background-color": props.value }}
            >
              زر أساسي
            </span>
            <span
              class="rounded-full px-2.5 py-1 text-[11px] font-bold"
              style={{
                color: props.value,
                "background-color": `color-mix(in srgb, ${props.value} 14%, transparent)`,
              }}
            >
              شارة نشطة
            </span>
          </div>
          <span
            class={`text-[10px] font-semibold tabular-nums ${
              contrastLabel().ok
                ? "text-ink-muted-light dark:text-ink-muted-dark"
                : "text-warn"
            }`}
          >
            {contrastLabel().text}
          </span>
        </div>
      </Show>
    </div>
  );
}

// ───────────── Advanced Per-Token Row ─────────────

function ColorRow(props: {
  name: string;
  label: string;
  open: boolean;
  onToggle: () => void;
}) {
  const c = useColors();
  return (
    <div class="py-1.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm">{props.label}</span>
        <div class="flex items-center gap-2">
          <Show when={c.isOverridden(props.name)}>
            <button
              type="button"
              title="استعادة الافتراضي"
              onClick={() => resetColor(props.name)}
              class="text-ink-muted-light dark:text-ink-muted-dark px-1 text-base leading-none"
            >
              ↺
            </button>
          </Show>
          <span
            dir="ltr"
            class="text-ink-muted-light dark:text-ink-muted-dark w-[4.5rem] text-left font-mono text-[10px]"
          >
            {c.value(props.name)}
          </span>
          <button
            type="button"
            onClick={props.onToggle}
            aria-expanded={props.open}
            aria-label={`تعديل ${props.label}`}
            class={`border-line-light dark:border-line-dark relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-full border-2 transition-transform ${
              props.open ? "ring-main scale-105 ring-2 ring-offset-1" : ""
            }`}
          >
            <span class="block h-full w-full" style={{ background: c.value(props.name) }} />
          </button>
        </div>
      </div>

      <Show when={props.open}>
        <div class="bg-base-light/70 dark:bg-lighter-dark-2/70 mt-2.5 rounded-xl p-3">
          <ModernColorPicker
            value={c.value(props.name)}
            onChange={(hex) => setColor(props.name, hex)}
            compact
          />
        </div>
      </Show>
    </div>
  );
}

// ───────────── Main Card ─────────────

export default function ColorSettings() {
  const c = useColors();
  const [openToken, setOpenToken] = createSignal<string | null>(null);
  let fileInput: HTMLInputElement | undefined;

  const toggleToken = (name: string) => {
    setOpenToken((prev) => (prev === name ? null : name));
  };

  const download = () => {
    const blob = new Blob([exportColors()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nova-colors.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const n = importColors(await file.text());
      toast.success(`تم تطبيق ${n} لون`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر قراءة الملف");
    } finally {
      if (fileInput) fileInput.value = "";
    }
  };

  const reset = () => {
    if (confirm("إعادة كل الألوان إلى الافتراضي؟")) {
      setOpenToken(null);
      resetAllColors();
    }
  };

  return (
    <div
      class="bg-surface-light dark:bg-surface-dark mb-6 w-full rounded-2xl p-5 shadow-sm"
      dir="rtl"
    >
      <div class="mb-3 flex items-center gap-2">
        <span class="text-xl">🔥</span>
        <h3 class="font-bold">الألوان</h3>
      </div>
      <p class="text-ink-muted-light mb-3 text-xs">خصص الألوان كما تريد</p>

      {/* Presets */}
      <div class="dark:bg-lighter-dark-2 flex flex-row-reverse flex-wrap justify-between rounded-lg p-2">
        <For each={PRESETS}>
          {(p) => (
            // data-theme scopes the preset's variables to this button, so the
            // swatch reads its color straight from colors.css.
            <button
              data-theme={p.id}
              title={p.id}
              style={{ color: "var(--color-main)" }}
              onClick={() => setPreset(p.id)}
              class={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition-all duration-200 ${
                c.preset() === p.id && !c.hasCustomBrand()
                  ? "scale-110 border-current shadow-lg"
                  : "border-transparent"
              }`}
            >
              <div class="flex h-8 w-8 items-center justify-center rounded-full bg-current">
                <span class="text-sm font-bold text-white">
                  {p.id[0] + p.id.at(-1)?.toUpperCase()}
                </span>
              </div>
            </button>
          )}
        </For>
      </div>

      {/* Main color interactive HSV picker */}
      <div class="bg-base-light/70 dark:bg-lighter-dark-2/70 mt-3 rounded-xl p-3.5">
        <div class="mb-2.5 flex items-center justify-between gap-2">
          <span class="text-xs font-bold">اللون الأساسي</span>
          <Show when={c.isOverridden("main")}>
            <button
              type="button"
              onClick={() => resetColor("main")}
              class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-semibold hover:underline"
            >
              ↺ استعادة الافتراضي
            </button>
          </Show>
        </div>

        <ModernColorPicker
          value={c.value("main")}
          onChange={(hex) => setColor("main", hex)}
          showSwatches
          showPreview
        />
      </div>

      {/* Toggle colorful quiz tags */}
      <div class="bg-base-light/70 dark:bg-lighter-dark-2/70 mt-3 flex items-center justify-between gap-3 rounded-xl px-3.5 py-3">
        <div class="min-w-0">
          <p class="text-ink-light dark:text-ink-dark text-xs font-bold">
            تلوين وسوم المحاضرات والسنوات
          </p>
          <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-[11px]">
            إعطاء كل سنة ومحاضرة لوناً مختلفاً في الكويزات والمفضلة
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={colorfulQuizTags()}
          aria-label="تلوين وسوم المحاضرات والسنوات"
          onClick={() => setColorfulQuizTags(!colorfulQuizTags())}
          class={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
            colorfulQuizTags() ? "bg-main" : "bg-slate-300 dark:bg-slate-600"
          }`}
        >
          <span
            class={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform duration-200 ${
              colorfulQuizTags() ? "-translate-x-5.5" : "-translate-x-1"
            }`}
          />
        </button>
      </div>

      {/* Advanced */}
      <details class="mt-3">
        <summary class="cursor-pointer py-1 text-sm font-bold">تخصيص متقدم</summary>

        <div class="mt-2">
          <h4 class="text-main mb-1 text-sm">ألوان الهوية</h4>
          <div class="divide-line-light dark:divide-line-dark divide-y">
            <For each={BRAND_TOKENS}>
              {(t) => (
                <ColorRow
                  name={t.name}
                  label={t.label}
                  open={openToken() === t.name}
                  onToggle={() => toggleToken(t.name)}
                />
              )}
            </For>
          </div>

          <h4 class="text-main mt-4 mb-1 text-sm">الوضع الفاتح ☀️</h4>
          <div class="divide-line-light dark:divide-line-dark divide-y">
            <For each={NEUTRAL_TOKENS}>
              {(t) => (
                <ColorRow
                  name={t.light}
                  label={t.label}
                  open={openToken() === t.light}
                  onToggle={() => toggleToken(t.light)}
                />
              )}
            </For>
          </div>

          <h4 class="text-main mt-4 mb-1 text-sm">الوضع الداكن 🌙</h4>
          <div class="divide-line-light dark:divide-line-dark divide-y">
            <For each={NEUTRAL_TOKENS}>
              {(t) => (
                <ColorRow
                  name={t.dark}
                  label={t.label}
                  open={openToken() === t.dark}
                  onToggle={() => toggleToken(t.dark)}
                />
              )}
            </For>
          </div>

          <div class="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={download}
              class="bg-chip-light dark:bg-chip-dark rounded-xl px-3 py-2 text-sm font-bold"
            >
              تصدير
            </button>
            <button
              type="button"
              onClick={() => fileInput?.click()}
              class="bg-chip-light dark:bg-chip-dark rounded-xl px-3 py-2 text-sm font-bold"
            >
              استيراد
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={!c.hasAnyOverride() && c.preset() === "Ola"}
              class="text-warn bg-chip-light dark:bg-chip-dark rounded-xl px-3 py-2 text-sm font-bold disabled:opacity-40"
            >
              إعادة ضبط الكل
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              class="hidden"
              onChange={(e) => upload(e.currentTarget.files?.[0])}
            />
          </div>
        </div>
      </details>
    </div>
  );
}
