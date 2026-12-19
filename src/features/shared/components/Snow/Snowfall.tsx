import { createMemo, For, Show } from "solid-js";
import {
  isChristmasActive,
  type SeasonEventId,
} from "../../lib/seasonalEvents";
import "./SnowStyle.css";

interface FlakeConfig {
  x: string;
  size: string;
  dur: string;
  delay: string;
  drift: string;
  opacity: string;
}

// توزيع حتمي متوازن لتفادي أي تذبذب عند إعادة الرسم
function buildFlakes(count: number): FlakeConfig[] {
  const flakes: FlakeConfig[] = [];
  for (let i = 0; i < count; i++) {
    const seed = (i * 37 + 13) % 100;
    const seed2 = (i * 53 + 7) % 100;
    const seed3 = (i * 29 + 19) % 100;
    const isForeground = i % 3 === 0;

    const x = ((i * 100) / count + (seed % 7) - 3.5 + 100) % 100;
    const size = isForeground ? 5 + (seed % 3.5) : 2.5 + (seed2 % 2.2);
    const dur = isForeground ? 7 + (seed2 % 4.5) : 10.5 + (seed3 % 5.5);
    const delay = -((i * 1.13 + (seed % 5) * 0.4) % dur);
    const drift = (i % 2 === 0 ? 1 : -1) * (10 + (seed3 % 18));
    const opacity = isForeground ? 0.85 : 0.48 + (seed % 25) / 100;

    flakes.push({
      x: `${x.toFixed(1)}%`,
      size: `${size.toFixed(1)}px`,
      dur: `${dur.toFixed(2)}s`,
      delay: `${delay.toFixed(2)}s`,
      drift: `${drift.toFixed(0)}px`,
      opacity: opacity.toFixed(2),
    });
  }
  return flakes;
}

/**
 * ثلوج متساقطة ناعمة على كامل الشاشة الرئيسية في فترة الكريسماس.
 * تتطابق تماماً مع نفس منطق المناسبات المستخدم في AppName.
 */
export function Snowfall(props: {
  count?: number;
  /** اختياري: لتجربة التأثير فوراً بدون تغيير تاريخ الجهاز */
  forceEvent?: SeasonEventId | null;
}) {
  const show = createMemo(() => isChristmasActive(props.forceEvent));
  const flakes = createMemo(() => buildFlakes(props.count ?? 36));

  return (
    <Show when={show()}>
      <div class="nova-snowfall" aria-hidden="true">
        <For each={flakes()}>
          {(f) => (
            <span
              class="nova-snowflake"
              style={{
                "--x": f.x,
                "--size": f.size,
                "--dur": f.dur,
                "--delay": f.delay,
                "--drift": f.drift,
                "--opacity": f.opacity,
              }}
            />
          )}
        </For>
      </div>
    </Show>
  );
}

// أشكال متعددة لتراكم الثلج حتى لا تتشابه كل الصناديق تماماً
const SNOW_CAP_PATHS: string[] = [
  "M 2 14 C 2 5, 10 1, 20 2 C 34 3, 46 0, 64 2 C 80 4, 96 0, 114 3 C 134 6, 152 1, 174 2 C 194 3, 212 0, 232 3 C 252 6, 272 1, 290 2 C 304 2, 314 5, 316 14 C 312 12, 304 10, 294 12 C 282 15, 272 9, 258 11 C 242 13, 230 16, 214 11 C 198 7, 186 14, 170 11 C 154 8, 140 16, 122 11 C 106 7, 94 13, 78 11 C 62 9, 48 16, 34 11 C 20 7, 10 11, 2 14 Z",
  "M 2 13 C 4 4, 14 1, 26 2 C 44 3, 58 1, 78 3 C 96 5, 114 0, 134 2 C 156 4, 172 1, 192 2 C 210 3, 228 0, 248 2 C 266 4, 286 1, 300 3 C 309 4, 315 7, 316 14 C 310 11, 300 13, 288 10 C 274 7, 262 15, 246 11 C 230 7, 216 12, 200 14 C 184 16, 168 9, 150 11 C 132 13, 118 8, 100 12 C 84 16, 68 8, 50 11 C 34 14, 18 9, 2 13 Z",
  "M 2 14 C 3 5, 11 1, 22 1 C 38 1, 52 4, 70 2 C 88 0, 106 4, 126 2 C 146 0, 166 3, 186 1 C 206 0, 222 4, 242 2 C 262 0, 280 3, 296 2 C 307 1, 315 5, 316 14 C 311 10, 301 12, 289 15 C 275 18, 260 9, 244 11 C 228 13, 214 8, 198 11 C 180 14, 164 17, 148 11 C 132 6, 116 14, 98 11 C 80 8, 66 15, 48 11 C 32 7, 16 12, 2 14 Z",
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * طبقة ثلج متراكمة فوق الحافة العلوية لصندوق المادة (Box).
 */
export function BoxSnowCap(props: {
  seed?: string;
  forceEvent?: SeasonEventId | null;
}) {
  const show = createMemo(() => isChristmasActive(props.forceEvent));
  const variant = createMemo(() =>
    hashString(props.seed ?? "nova") % SNOW_CAP_PATHS.length,
  );
  const gradId = createMemo(() => `nova-snow-grad-${hashString(props.seed ?? "nova")}`);

  return (
    <Show when={show()}>
      <div class="nova-box-snow" aria-hidden="true">
        <svg
          class="nova-box-snow-svg"
          viewBox="0 0 320 20"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id={gradId()} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#ffffff" />
              <stop offset="68%" stop-color="#f2f8ff" />
              <stop offset="100%" stop-color="#d9ebff" />
            </linearGradient>
          </defs>
          <path
            d={SNOW_CAP_PATHS[variant()]}
            fill={`url(#${gradId()})`}
            stroke="rgba(186, 214, 245, 0.55)"
            stroke-width="0.6"
          />
          {/* لمعة ناعمة أعلى كومة الثلج */}
          <path
            d="M 18 4 C 46 2, 76 3, 108 2 M 160 3 C 194 2, 224 3, 258 2"
            stroke="rgba(255, 255, 255, 0.9)"
            stroke-width="1.2"
            stroke-linecap="round"
            fill="none"
          />
        </svg>
        <span class="nova-box-snow-puff" />
        <span class="nova-box-snow-puff" />
      </div>
    </Show>
  );
}
