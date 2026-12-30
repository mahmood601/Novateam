import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import LectureBreadcrumb, { type BreadcrumbItem } from "./LectureBreadcrumb";
import LectureProgressBar from "./LectureProgressBar";

const FONT_SCALE_KEY = "nova_lecture_font_scale";
const FONT_SCALE_MIN = 85;
const FONT_SCALE_MAX = 135;
const FONT_SCALE_STEP = 10;

function readInitialScale(): number {
  try {
    const raw = window.localStorage.getItem(FONT_SCALE_KEY);
    const parsed = raw ? Number(raw) : 100;
    if (Number.isFinite(parsed) && parsed >= FONT_SCALE_MIN && parsed <= FONT_SCALE_MAX) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return 100;
}

interface Props {
  breadcrumb: BreadcrumbItem[];
  children: JSX.Element;
  // Optional TOC (renders its own mobile bar + desktop column)
  toc?: JSX.Element;
}

export default function LecturesLayout(props: Props) {
  const [fontScale, setFontScale] = createSignal(readInitialScale());

  const updateScale = (next: number) => {
    const clamped = Math.max(FONT_SCALE_MIN, Math.min(FONT_SCALE_MAX, next));
    setFontScale(clamped);
    try {
      window.localStorage.setItem(FONT_SCALE_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div class="lecture-view pt-15">
      <LectureProgressBar />
      {/* Mobile TOC bar is sticky above the scroller; desktop TOC is a side column */}
      {props.toc}
      <main class="lecture-content" dir="rtl">
        <div
          class="lecture-inner"
          style={{ "--lecture-font-scale": `${fontScale() / 100}` }}
        >
          <Show when={props.breadcrumb.length > 0}>
            <div class="lecture-top-bar">
              <LectureBreadcrumb items={props.breadcrumb} />
              <div
                class="lecture-font-controls"
                role="group"
                aria-label="حجم خط القراءة"
              >
                <button
                  type="button"
                  class="lecture-font-btn"
                  aria-label="تصغير الخط"
                  disabled={fontScale() <= FONT_SCALE_MIN}
                  onClick={() => updateScale(fontScale() - FONT_SCALE_STEP)}
                >
                  أ-
                </button>
                <button
                  type="button"
                  class="lecture-font-pct"
                  title="إعادة الحجم الافتراضي"
                  aria-label={`حجم الخط ${fontScale()}% — اضغط لإعادة الضبط`}
                  onClick={() => updateScale(100)}
                >
                  {fontScale()}%
                </button>
                <button
                  type="button"
                  class="lecture-font-btn"
                  aria-label="تكبير الخط"
                  disabled={fontScale() >= FONT_SCALE_MAX}
                  onClick={() => updateScale(fontScale() + FONT_SCALE_STEP)}
                >
                  أ+
                </button>
              </div>
            </div>
          </Show>
          {props.children}
        </div>
      </main>
    </div>
  );
}
