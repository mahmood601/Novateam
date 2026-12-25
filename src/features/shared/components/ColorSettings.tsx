// Settings card: brand presets + hue-only main color slider + advanced per-color customisation.
// State and storage live in lib/colorOverrides.ts; defaults live in
// styles/colors.css. This file is only the UI.

import { For, Show, createMemo } from "solid-js";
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

// Fixed saturation & lightness for the main color hue picker.
// Keeps every chosen hue visually balanced and readable in both light & dark modes.
const MAIN_SATURATION = 68;
const MAIN_LIGHTNESS = 52;

const HUE_GRADIENT = `linear-gradient(to left, ${Array.from(
  { length: 13 },
  (_, i) => `hsl(${i * 30}, ${MAIN_SATURATION}%, ${MAIN_LIGHTNESS}%)`,
).join(", ")})`;

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToHue(hex: string): number {
  const clean = hex.trim().replace("#", "");
  if (clean.length !== 6) return 270;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;

  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;

  h = Math.round(h * 60);
  return h < 0 ? h + 360 : h;
}

function ColorRow(props: { name: string; label: string }) {
  const c = useColors();
  return (
    <div class="flex items-center justify-between gap-2 py-1.5">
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
        <label class="border-line-light dark:border-line-dark relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-full border-2">
          <input
            type="color"
            value={c.value(props.name)}
            onInput={(e) => setColor(props.name, e.currentTarget.value)}
            class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
          <span class="block h-full w-full" style={{ background: c.value(props.name) }} />
        </label>
      </div>
    </div>
  );
}

export default function ColorSettings() {
  const c = useColors();
  let fileInput: HTMLInputElement | undefined;

  const mainHue = createMemo(() => hexToHue(c.value("main")));

  const onHueInput = (hueValue: number) => {
    const hex = hslToHex(hueValue, MAIN_SATURATION, MAIN_LIGHTNESS);
    setColor("main", hex);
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
    if (confirm("إعادة كل الألوان إلى الافتراضي؟")) resetAllColors();
  };

  return (
    <div class="bg-surface-light dark:bg-surface-dark mb-6 w-full rounded-2xl p-5 shadow-sm" dir="rtl">
      <div class="mb-3 flex items-center gap-2">
        <span class="text-xl">🔥</span>
        <h3 class="font-bold">الألوان</h3>
      </div>
      <p class="text-ink-muted-light mb-3 text-xs">خصص الالوان كما تريد </p>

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

      {/* Hue-only slider for main color (fixed saturation & lightness) */}
      <div class="bg-base-light/70 dark:bg-lighter-dark-2/70 mt-3 rounded-xl px-3.5 py-3">
        <div class="mb-2 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span
              class="border-line-light dark:border-line-dark h-5 w-5 shrink-0 rounded-full border"
              style={{ "background-color": c.value("main") }}
            />
            <span class="text-xs font-bold">درجة اللون الأساسي</span>
          </div>
          <span
            dir="ltr"
            class="text-ink-muted-light dark:text-ink-muted-dark font-mono text-[11px] tabular-nums"
          >
            {mainHue()}°
          </span>
        </div>

        <input
          type="range"
          min="0"
          max="359"
          step="1"
          value={mainHue()}
          aria-label="درجة اللون الأساسي"
          onInput={(e) => onHueInput(Number(e.currentTarget.value))}
          style={{ background: HUE_GRADIENT }}
          class="h-3.5 w-full cursor-pointer appearance-none rounded-full outline-none [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-md [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-md"
        />
      </div>

      {/* Advanced */}
      <details class="mt-3">
        <summary class="cursor-pointer py-1 text-sm font-bold">تخصيص متقدم</summary>

        <div class="mt-2">
          <h4 class="text-main mb-1 text-sm">ألوان الهوية</h4>
          <div class="divide-line-light dark:divide-line-dark divide-y">
            <For each={BRAND_TOKENS}>{(t) => <ColorRow name={t.name} label={t.label} />}</For>
          </div>

          <h4 class="text-main mt-4 mb-1 text-sm">الوضع الفاتح ☀️</h4>
          <div class="divide-line-light dark:divide-line-dark divide-y">
            <For each={NEUTRAL_TOKENS}>{(t) => <ColorRow name={t.light} label={t.label} />}</For>
          </div>

          <h4 class="text-main mt-4 mb-1 text-sm">الوضع الداكن 🌙</h4>
          <div class="divide-line-light dark:divide-line-dark divide-y">
            <For each={NEUTRAL_TOKENS}>{(t) => <ColorRow name={t.dark} label={t.label} />}</For>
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
