import { createMemo, onSettled, Show } from "solid-js";
import {
  isChristmasActive,
  type SeasonEventId,
} from "../../lib/seasonalEvents";
import "./SnowStyle.css";

interface CanvasFlake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftAmp: number;
  driftPhase: number;
  driftSpeed: number;
  opacity: number;
}

function buildCanvasFlakes(
  count: number,
  width: number,
  height: number,
): CanvasFlake[] {
  const flakes: CanvasFlake[] = [];
  for (let i = 0; i < count; i++) {
    const seed = (i * 37 + 13) % 100;
    const seed2 = (i * 53 + 7) % 100;
    const seed3 = (i * 29 + 19) % 100;
    const isForeground = i % 3 === 0;

    flakes.push({
      x: (((i * 100) / count + (seed % 7) - 3.5 + 100) % 100) * (width / 100),
      y: (seed2 / 100) * height,
      r: isForeground ? 2.4 + (seed % 1.4) : 1.2 + (seed2 % 1.1),
      speedY: isForeground ? 38 + (seed2 % 20) : 20 + (seed3 % 16),
      driftAmp: isForeground ? 16 + (seed3 % 12) : 10 + (seed % 10),
      driftPhase: (i * 1.37) % (Math.PI * 2),
      driftSpeed: 0.65 + (seed % 5) * 0.14,
      opacity: isForeground ? 0.85 : 0.45 + (seed % 25) / 100,
    });
  }
  return flakes;
}

/**
 * ثلوج متساقطة عبر عنصر <canvas> واحد خفيف بدلاً من 25 طبقة DOM/GPU منفصلة.
 * يتوقف تلقائياً عند تقليل الحركة، إخفاء التبويب، أو الخروج من الصفحات المسموحة.
 */
export function Snowfall(props: {
  count?: number;
  /** اختياري: لتجربة التأثير فوراً بدون تغيير تاريخ الجهاز */
  forceEvent?: SeasonEventId | null;
}) {
  const show = createMemo(() => isChristmasActive(props.forceEvent));

  return (
    <Show when={show()}>
      <SnowfallCanvas count={props.count ?? 25} />
    </Show>
  );
}

function SnowfallCanvas(props: { count: number }) {
  let canvasRef: HTMLCanvasElement | undefined;

  onSettled(() => {
    const canvas = canvasRef;
    if (!canvas) return;

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (motionQuery?.matches) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const flakes = buildCanvasFlakes(props.count, width, height);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let isDark = document.documentElement.classList.contains("dark");

    // تحديث حالة الوضع الداكن دون قراءة DOM في كل إطار
    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains("dark");
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.speedY * dt;
        if (f.y - f.r > height) {
          f.y = -f.r;
          f.x = ((f.x + width * 0.37) % width);
        }

        const drawX = f.x + Math.sin(elapsed * f.driftSpeed + f.driftPhase) * f.driftAmp;

        ctx.beginPath();
        ctx.arc(drawX, f.y, f.r, 0, Math.PI * 2);
        if (isDark) {
          ctx.fillStyle = `rgba(240, 248, 255, ${f.opacity})`;
        } else {
          ctx.fillStyle = `rgba(186, 214, 245, ${Math.min(1, f.opacity + 0.1)})`;
        }
        ctx.fill();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    const start = () => {
      if (rafId || document.visibilityState === "hidden") return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };

    const stop = () => {
      if (!rafId) return;
      cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") stop();
      else start();
    };

    window.addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);
    start();

    return () => {
      stop();
      themeObserver.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  });

  return <canvas ref={canvasRef} class="nova-snowfall" aria-hidden="true" />;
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
 * طبقة ثلج ثابتة وخفيفة فوق الحافة العلوية لصندوق المادة (Box)
 * بدون <linearGradient> مكرر أو drop-shadow أو أنيميشن مستمر.
 */
export function BoxSnowCap(props: {
  seed?: string;
  forceEvent?: SeasonEventId | null;
}) {
  const show = createMemo(() => isChristmasActive(props.forceEvent));
  const variant = createMemo(
    () => hashString(props.seed ?? "nova") % SNOW_CAP_PATHS.length,
  );

  return (
    <Show when={show()}>
      <div class="nova-box-snow" aria-hidden="true">
        <svg
          class="nova-box-snow-svg"
          viewBox="0 0 320 20"
          preserveAspectRatio="none"
        >
          <path
            d={SNOW_CAP_PATHS[variant()]}
            class="nova-box-snow-path"
            stroke="rgba(186, 214, 245, 0.55)"
            stroke-width="0.6"
          />
          <path
            d="M 18 4 C 46 2, 76 3, 108 2 M 160 3 C 194 2, 224 3, 258 2"
            stroke="rgba(255, 255, 255, 0.85)"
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
