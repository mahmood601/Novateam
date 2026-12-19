import {
  Accessor,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onSettled,
  Show,
} from "solid-js";
import Atom from "../Icons/Atom";
import './AppNameStyle.css'

// One signal drives the whole component:
//   offline -> atom icon
//   ok      -> "متصل" (shown for 2s after the connection returns)
//   nova    -> the app name
type View = "offline" | "ok" | "nova";

export type SeasonEventId = "christmas" | "new-year" | "ramadan" | "eid";

interface MonthDay {
  month: number; // 1–12
  day: number; // 1–31
}

interface SeasonEvent {
  id: SeasonEventId;
  start: MonthDay;
  end: MonthDay;
  /** كلاس إضافي يُضاف إلى حاوية الاسم عند تفعيل المناسبة */
  wrapperClass?: string;
}

// ── سجلّ المناسبات: أضف أي مناسبة جديدة هنا فقط ───────────────────────────
const SEASONAL_EVENTS: SeasonEvent[] = [
  {
    id: "christmas",
    start: { month: 12, day: 18 },
    end: { month: 12, day: 28 },
    wrapperClass: "nova-christmas",
  },
  // أمثلة جاهزة لتفعيلها لاحقاً:
  // { id: "new-year", start: { month: 12, day: 29 }, end: { month: 1, day: 2 } },
];

const toMMDD = ({ month, day }: MonthDay) => month * 100 + day;

function getActiveEvent(now = new Date()): SeasonEvent | null {
  const current = (now.getMonth() + 1) * 100 + now.getDate();
  return (
    SEASONAL_EVENTS.find((ev) => {
      const start = toMMDD(ev.start);
      const end = toMMDD(ev.end);
      // يدعم الفترات التي تعبر رأس السنة (مثلاً 12/29 ← 1/2)
      return start <= end
        ? current >= start && current <= end
        : current >= start || current <= end;
    }) ?? null
  );
}

const CONNECTED_DELAY_MS = 2000;

const layer =
  "col-start-1 row-start-1 flex items-center justify-center transition-opacity duration-300 pointer-events-none";

export default function AppName(props: {
  hide?: Accessor<boolean>;
  /** اختياري: لتجربة أي تأثير فوراً بدون تغيير تاريخ الجهاز */
  forceEvent?: SeasonEventId | null;
}) {
  const [view, setView] = createSignal<View>(
    navigator.onLine ? "nova" : "offline",
  );
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const activeEvent = createMemo(() => {
    if (props.forceEvent === null) return null;
    if (props.forceEvent) {
      return SEASONAL_EVENTS.find((ev) => ev.id === props.forceEvent) ?? null;
    }
    return getActiveEvent();
  });

  const clearTimer = () => {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = undefined;
  };

  const handleOnline = () => {
    clearTimer();
    setView("ok");
    timeoutId = setTimeout(() => setView("nova"), CONNECTED_DELAY_MS);
  };

  const handleOffline = () => {
    clearTimer();
    setView("offline");
  };

  onSettled(() => {
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
  });

  onCleanup(() => {
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
    clearTimer();
  });

  const vis = (v: View) => (view() === v ? "opacity-100" : "opacity-0");
  const isChristmas = () => activeEvent()?.id === "christmas";

  return (
    <div
      role="status"
      data-event={activeEvent()?.id}
      class={`bg-main-light dark:bg-main-dark relative grid w-fit rounded-full py-2 text-xl font-bold ${activeEvent()?.wrapperClass ?? ""}`}
    >
      {/* Offline: spinning atom */}
      <span
        class={`${layer} ${vis("offline")} dark:text-ink-dark`}
        aria-hidden={view() !== "offline"}
      >
        <span class="block w-8">
          <Atom />
        </span>
      </span>

      {/* Connected: green dot + ripple ring */}
      <span
        class={`${layer} ${vis("ok")} text-main gap-1.5`}
        aria-hidden={view() !== "ok"}
      >
        <i class="bg-true block h-2.25 w-2.25 rounded-full" />
        متصل
      </span>
      <Show when={view() === "ok"}>
        <span class="nova-ring" aria-hidden="true" />
      </Show>

      {/* App name + seasonal effects */}
      <span
        dir="ltr"
        class={`${layer} ${vis("nova")} font-sora text-ink-light dark:text-ink-dark relative`}
        aria-hidden={view() !== "nova"}
      >
        <Show when={view() === "nova"}>
          {/* ثلج خفيف حول الاسم في فترة الكريسماس */}
          <Show when={isChristmas()}>
            <span class="nova-snow" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          </Show>

          <For each={"Nova".split("")}>
            {(char, i) => (
              <span
                class="nova-letter relative inline-block"
                style={{ "animation-delay": `${i() * 70}ms` }}
              >
                {/* قبعة سانتا فوق حرف (O) */}
                <Show when={isChristmas() && i() === 1}>
                  <SantaHat />
                </Show>
                <span
                // class={
                //   isChristmas()
                //     ? i() % 2 === 0
                //       ? "text-red-500 dark:text-red-400"
                //       : "text-emerald-600 dark:text-emerald-400"
                //     : ""
                // }
                >
                  {char}
                </span>
              </span>
            )}
          </For>
        </Show>
      </span>
    </div>
  );
}

function SantaHat() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 24"
      class="nova-santa-hat pointer-events-none absolute -top-1 left-0 h-5 w-5"
    >
      <path d="M0 0h24v24H0z" fill="none" />
      <path
        fill="#e0412e"
        d="M5 17.5C5 10 7.5 4 12.5 4c3.5 0 5.5 2.5 6 5.5l-3 1C15 9 14.25 8 13.5 7.75c0 3.25 1 6.75 3 9.75Z"
        class="wm-k"
      />
      <path
        fill="#151515"
        d="M13.33 8.35a.63.63 0 0 1 .34-1.2l.55.21l.34.2l.31.26l.42.47l.23.35l.28.6l.15.44l.16.71a.63.63 0 0 1-1.22.22l-.09-.39l-.1-.36l-.12-.31l-.22-.41l-.17-.22l-.26-.27l-.28-.18z"
        class="wm-k"
      />
      <path
        fill="#f3ebdd"
        d="M15.75 10.5a2.75 2.75 0 0 1 5.5 0a2.75 2.75 0 0 1-5.5 0"
        class="wm-a"
      />
      <path
        fill="#151515"
        d="M16.37 10.52a.63.63 0 0 1-1.24-.04l.03-.46l.04-.24l.06-.23l.17-.45l.23-.42l.29-.39l.16-.18l.37-.31l.2-.14l.42-.23l.45-.17l.23-.06l.24-.04l.48-.03l.48.03l.24.04l.23.06l.45.17l.42.23l.2.14l.37.31l.16.18l.29.39l.12.2l.2.44l.14.46l.04.24l.04.48l-.04.48l-.04.24l-.06.23l-.17.45l-.23.42l-.29.39l-.16.18l-.37.31l-.2.14l-.42.23l-.22.09l-.46.14l-.48.07l-.24.01l-.24-.01l-.48-.07l-.23-.06l-.45-.17l-.42-.23l-.2-.14l-.37-.31l-.16-.18l-.29-.39l-.23-.42l-.09-.22l-.14-.46l-.04-.24l-.03-.46a.63.63 0 0 1 1.24-.04l.03.32l.11.44l.2.41l.29.35l.35.29l.27.14l.43.15l.45.05l.3-.03l.44-.11l.41-.2L20 12l.29-.35l.2-.41l.09-.29l.05-.45l-.05-.45l-.09-.29l-.2-.41L20 9l-.35-.29l-.27-.14l-.43-.15l-.45-.04l-.45.04l-.43.15l-.27.14L17 9l-.29.35l-.2.41l-.11.44z"
        class="wm-a"
      />
      <path
        fill="#f3ebdd"
        d="M5.75 16h12.5A2.75 2.75 0 0 1 21 18.75a2.75 2.75 0 0 1-2.75 2.75H5.75A2.75 2.75 0 0 1 3 18.75A2.75 2.75 0 0 1 5.75 16"
        class="wm-k"
      />
      <path
        fill="#151515"
        d="M5.75 16.63a.63.63 0 0 1 0-1.25h12.5l.48.03l.47.1l.45.17l.42.23l.2.14l.37.31l.16.18l.29.39l.12.2l.2.44l.08.23l.1.47l.04.48l-.01.24l-.03.24l-.1.47l-.17.45l-.23.42l-.29.39l-.34.34l-.39.29l-.42.23l-.45.17l-.47.1l-.48.03H5.75l-.48-.03l-.47-.1l-.45-.17l-.42-.23l-.2-.14l-.37-.31l-.16-.18l-.29-.39l-.23-.42l-.17-.45l-.06-.23l-.04-.24l-.03-.48l.03-.48l.1-.47l.17-.45l.11-.22l.12-.2l.29-.39l.34-.34l.39-.29l.2-.12l.44-.2l.46-.14l.24-.04l.46-.03a.63.63 0 0 1 .04 1.24l-.32.03l-.44.11l-.28.12l-.37.26l-.31.34l-.23.39l-.15.43l-.04.3l.02.45l.11.44l.12.28l.26.37l.22.22l.37.26l.42.17l.3.06l.3.03h12.5l.3-.03l.3-.06l.28-.11l.39-.23l.23-.2l.2-.23l.23-.39l.11-.28l.06-.3l.02-.45l-.08-.45l-.11-.28l-.23-.39l-.31-.34l-.24-.18l-.41-.2l-.44-.11l-.3-.03z"
        class="wm-k"
      />
    </svg>
  );
}
