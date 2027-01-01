import { createSignal, flush, Show } from "solid-js";
import { syncTelegramTheme } from "../../lib/telegram";

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "iconify-icon": {
        icon: string;
        width?: string | number;
        height?: string | number;
        class?: string;
        "aria-hidden"?: boolean | "true" | "false";
      };
    }
  }
}

const ThemeBtn = () => {
  const readTheme = () => {
    try {
      return localStorage.getItem("theme") || "light";
    } catch {
      return document.documentElement.classList.contains("dark") ? "dark" : "light";
    }
  };

  const [theme, setTheme] = createSignal(readTheme());
  const isDark = () => theme() === "dark";

  const applyMode = (next: "light" | "dark") => {
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Ignore storage errors in strict privacy modes / WebViews.
    }
    setTheme(next);
    syncTelegramTheme(next);
    flush();
  };

  const onClickTheme = (e: MouseEvent) => {
    e.stopPropagation();
    const next: "light" | "dark" = isDark() ? "light" : "dark";
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (!document.startViewTransition || reduceMotion) {
      applyMode(next);
      return;
    }

    const btn = e.currentTarget as HTMLElement;
    const rect = btn.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const html = document.documentElement;
    html.classList.add("theme-transitioning");
    html.style.setProperty("--theme-vt-x", `${x}px`);
    html.style.setProperty("--theme-vt-y", `${y}px`);
    html.style.setProperty("--theme-vt-r", `${endRadius}px`);

    const transition = document.startViewTransition(() => {
      applyMode(next);
    });

    transition.finished.finally(() => {
      html.classList.remove("theme-transitioning");
      html.style.removeProperty("--theme-vt-x");
      html.style.removeProperty("--theme-vt-y");
      html.style.removeProperty("--theme-vt-r");
    });
  };

  return (
    <button
      type="button"
      onClick={onClickTheme}
      aria-label={isDark() ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن"}
      title={isDark() ? "الوضع الفاتح" : "الوضع الداكن"}
      class="text-main-dark dark:text-main-light flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-transform duration-300 active:scale-90"
    >
      <Show
        when={isDark()}
        fallback={
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="1.5em"
            height="1.5em"
            viewBox="0 0 24 24"
          >
            <path d="M0 0h24v24H0z" fill="none" />
            <defs>
              <mask id="SVGHXYFDcmX">
                <path
                  fill="#fff"
                  d="M12 2c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10Z"
                >
                  <animate
                    fill="freeze"
                    attributeName="d"
                    dur="0.4s"
                    values="M12 6c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6Z;M12 2c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10Z"
                  />
                  <set
                    fill="freeze"
                    attributeName="opacity"
                    begin="0.4s"
                    to="0"
                  />
                </path>
                <path d="M18 -4c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10ZM12 4c4.42 0 8 3.58 8 8c0 4.42 -3.58 8 -8 8c-4.42 0 -8 -3.58 -8 -8c0 -4.42 3.58 -8 8 -8Z">
                  <animate
                    fill="freeze"
                    attributeName="d"
                    dur="0.4s"
                    values="M22 -4c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6ZM12 8c2.21 0 4 1.79 4 4c0 2.21 -1.79 4 -4 4c-2.21 0 -4 -1.79 -4 -4c0 -2.21 1.79 -4 4 -4Z;M18 -4c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10ZM12 4c4.42 0 8 3.58 8 8c0 4.42 -3.58 8 -8 8c-4.42 0 -8 -3.58 -8 -8c0 -4.42 3.58 -8 8 -8Z"
                  />
                  <set
                    fill="freeze"
                    attributeName="opacity"
                    begin="0.4s"
                    to="0"
                  />
                </path>
              </mask>
              <mask id="SVGYzLhkdyh">
                <path
                  fill="#fff"
                  d="M18 -6c6.62 0 12 5.38 12 12c0 6.62 -5.38 12 -12 12c-6.62 0 -12 -5.38 -12 -12c0 -6.62 5.38 -12 12 -12Z"
                >
                  <animate
                    fill="freeze"
                    attributeName="d"
                    dur="0.4s"
                    values="M22 -6c4.42 0 8 3.58 8 8c0 4.42 -3.58 8 -8 8c-4.42 0 -8 -3.58 -8 -8c0 -4.42 3.58 -8 8 -8Z;M18 -6c6.62 0 12 5.38 12 12c0 6.62 -5.38 12 -12 12c-6.62 0 -12 -5.38 -12 -12c0 -6.62 5.38 -12 12 -12Z"
                  />
                  <set
                    fill="freeze"
                    attributeName="opacity"
                    begin="0.4s"
                    to="0"
                  />
                </path>
                <path d="M18 -4c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10ZM2 12v-20h30v30h-20c5.52 0 10 -4.48 10 -10c0 -5.52 -4.48 -10 -10 -10c-5.52 0 -10 4.48 -10 10Z">
                  <animate
                    fill="freeze"
                    attributeName="d"
                    dur="0.4s"
                    values="M22 -4c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6ZM6 12v-20h26v26h-20c3.31 0 6 -2.69 6 -6c0 -3.31 -2.69 -6 -6 -6c-3.31 0 -6 2.69 -6 6Z;M18 -4c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10ZM2 12v-20h30v30h-20c5.52 0 10 -4.48 10 -10c0 -5.52 -4.48 -10 -10 -10c-5.52 0 -10 4.48 -10 10Z"
                  />
                  <set
                    fill="freeze"
                    attributeName="opacity"
                    begin="0.4s"
                    to="0"
                  />
                </path>
              </mask>
            </defs>
            <path
              fill="none"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 21v1M21 12h1M12 3v-1M3 12h-1M18.5 18.5l0.5 0.5M18.5 5.5l0.5 -0.5M5.5 5.5l-0.5 -0.5M5.5 18.5l-0.5 0.5"
            >
              <animate
                fill="freeze"
                attributeName="opacity"
                dur="0.4s"
                values="1;0"
              />
            </path>
            <g fill="currentColor">
              <path d="M0 0h24v24H0z" mask="url(#SVGHXYFDcmX)" />
              <path d="M0 0h24v24H0z" mask="url(#SVGYzLhkdyh)" />
            </g>
            <path
              fill="none"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M7 6c0 6.08 4.92 11 11 11c0.53 0 1.05 -0.04 1.56 -0.11c-1.61 2.47 -4.39 4.11 -7.56 4.11c-4.97 0 -9 -4.03 -9 -9c0 -3.17 1.64 -5.95 4.11 -7.56c-0.07 0.51 -0.11 1.03 -0.11 1.56Z"
              opacity="0"
            >
              <set fill="freeze" attributeName="opacity" begin="0.4s" to="1" />
            </path>
            <g fill="currentColor">
              <path
                d="M15.22 6.03l2.53 -1.94l-3.19 -0.09l-1.06 -3l-1.06 3l-3.19 0.09l2.53 1.94l-0.91 3.06l2.63 -1.81l2.63 1.81l-0.91 -3.06Z"
                opacity="0"
              >
                <animate
                  attributeName="opacity"
                  begin="0.4s"
                  dur="6s"
                  keyTimes="0;0.1;0.4;0.5;1"
                  repeatCount="indefinite"
                  values="0;1;1;0;0"
                />
              </path>
              <path
                d="M19.61 12.25l1.64 -1.25l-2.06 -0.05l-0.69 -1.95l-0.69 1.95l-2.06 0.05l1.64 1.25l-0.59 1.98l1.7 -1.17l1.7 1.17l-0.59 -1.98Z"
                opacity="0"
              >
                <animate
                  attributeName="opacity"
                  begin="0.4s"
                  dur="6s"
                  keyTimes="0;0.2;0.3;0.6;0.7;1"
                  repeatCount="indefinite"
                  values="0;0;1;1;0;0"
                />
              </path>
              <path
                d="M13.61 5.25l1.64 -1.25l-2.06 -0.05l-0.69 -1.95l-0.69 1.95l-2.06 0.05l1.64 1.25l-0.59 1.98l1.7 -1.17l1.7 1.17Z"
                opacity="0"
              >
                <animate
                  attributeName="opacity"
                  begin="3.4s"
                  dur="6s"
                  keyTimes="0;0.1;0.4;0.5;1"
                  repeatCount="indefinite"
                  values="0;1;1;0;0"
                />
              </path>
              <path
                d="M20.83 9.73l1.88 -1.44l-2.37 -0.07l-0.79 -2.22l-0.79 2.23l-2.37 0.07l1.88 1.44l-0.68 2.27l1.95 -1.34l1.95 1.34Z"
                opacity="0"
              >
                <animate
                  attributeName="opacity"
                  begin="3.4s"
                  dur="6s"
                  keyTimes="0;0.2;0.3;0.6;0.7;1"
                  repeatCount="indefinite"
                  values="0;0;1;1;0;0"
                />
              </path>
            </g>
          </svg>
        }
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
            width="1.5em"
            height="1.5em"
          viewBox="0 0 24 24"
        >
          <path d="M0 0h24v24H0z" fill="none" />
          <defs>
            <mask id="SVGUXuaaerw">
              <path
                fill="#fff"
                d="M12 6c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6Z"
              >
                <animate
                  fill="freeze"
                  attributeName="d"
                  dur="0.4s"
                  values="M12 2c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10Z;M12 6c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6Z"
                />
              </path>
              <path d="M22 -4c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6Z">
                <animate
                  fill="freeze"
                  attributeName="d"
                  dur="0.4s"
                  values="M18 -4c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10Z;M22 -4c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6Z"
                />
                <set
                  fill="freeze"
                  attributeName="opacity"
                  begin="0.4s"
                  to="0"
                />
              </path>
              <path d="M12 8c2.21 0 4 1.79 4 4c0 2.21 -1.79 4 -4 4c-2.21 0 -4 -1.79 -4 -4c0 -2.21 1.79 -4 4 -4Z">
                <animate
                  fill="freeze"
                  attributeName="d"
                  dur="0.4s"
                  values="M12 4c4.42 0 8 3.58 8 8c0 4.42 -3.58 8 -8 8c-4.42 0 -8 -3.58 -8 -8c0 -4.42 3.58 -8 8 -8Z;M12 8c2.21 0 4 1.79 4 4c0 2.21 -1.79 4 -4 4c-2.21 0 -4 -1.79 -4 -4c0 -2.21 1.79 -4 4 -4Z"
                />
              </path>
            </mask>
            <mask id="SVGjqg97bFZ">
              <path
                fill="#fff"
                d="M22 -6c4.42 0 8 3.58 8 8c0 4.42 -3.58 8 -8 8c-4.42 0 -8 -3.58 -8 -8c0 -4.42 3.58 -8 8 -8Z"
              >
                <animate
                  fill="freeze"
                  attributeName="d"
                  dur="0.4s"
                  values="M18 -6c6.62 0 12 5.38 12 12c0 6.62 -5.38 12 -12 12c-6.62 0 -12 -5.38 -12 -12c0 -6.62 5.38 -12 12 -12Z;M22 -6c4.42 0 8 3.58 8 8c0 4.42 -3.58 8 -8 8c-4.42 0 -8 -3.58 -8 -8c0 -4.42 3.58 -8 8 -8Z"
                />
                <set
                  fill="freeze"
                  attributeName="opacity"
                  begin="0.4s"
                  to="0"
                />
              </path>
              <path d="M22 -4c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6ZM6 12v-20h26v26h-20c3.31 0 6 -2.69 6 -6c0 -3.31 -2.69 -6 -6 -6c-3.31 0 -6 2.69 -6 6Z">
                <animate
                  fill="freeze"
                  attributeName="d"
                  dur="0.4s"
                  values="M18 -4c5.52 0 10 4.48 10 10c0 5.52 -4.48 10 -10 10c-5.52 0 -10 -4.48 -10 -10c0 -5.52 4.48 -10 10 -10ZM2 12v-20h30v30h-20c5.52 0 10 -4.48 10 -10c0 -5.52 -4.48 -10 -10 -10c-5.52 0 -10 4.48 -10 10Z;M22 -4c3.31 0 6 2.69 6 6c0 3.31 -2.69 6 -6 6c-3.31 0 -6 -2.69 -6 -6c0 -3.31 2.69 -6 6 -6ZM6 12v-20h26v26h-20c3.31 0 6 -2.69 6 -6c0 -3.31 -2.69 -6 -6 -6c-3.31 0 -6 2.69 -6 6Z"
                />
                <set
                  fill="freeze"
                  attributeName="opacity"
                  begin="0.4s"
                  to="0"
                />
              </path>
            </mask>
          </defs>
          <g fill="currentColor">
            <path d="M0 0h24v24H0z" mask="url(#SVGUXuaaerw)" />
            <path d="M0 0h24v24H0z" mask="url(#SVGjqg97bFZ)" />
          </g>
          <g
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
          >
            <path d="M12 21v1M21 12h1M12 3v-1M3 12h-1" opacity="0">
              <animateTransform
                attributeName="transform"
                dur="30s"
                repeatCount="indefinite"
                type="rotate"
                values="0 12 12;360 12 12"
              />
              <set fill="freeze" attributeName="opacity" begin="0.4s" to="1" />
              <animate
                fill="freeze"
                attributeName="d"
                begin="0.4s"
                dur="0.2s"
                values="M12 19v1M19 12h1M12 5v-1M5 12h-1;M12 21v1M21 12h1M12 3v-1M3 12h-1"
              />
            </path>
            <path
              d="M18.5 18.5l0.5 0.5M18.5 5.5l0.5 -0.5M5.5 5.5l-0.5 -0.5M5.5 18.5l-0.5 0.5"
              opacity="0"
            >
              <animateTransform
                attributeName="transform"
                dur="30s"
                repeatCount="indefinite"
                type="rotate"
                values="0 12 12;360 12 12"
              />
              <set fill="freeze" attributeName="opacity" begin="0.6s" to="1" />
              <animate
                fill="freeze"
                attributeName="d"
                begin="0.6s"
                dur="0.2s"
                values="M17 17l0.5 0.5M17 7l0.5 -0.5M7 7l-0.5 -0.5M7 17l-0.5 0.5;M18.5 18.5l0.5 0.5M18.5 5.5l0.5 -0.5M5.5 5.5l-0.5 -0.5M5.5 18.5l-0.5 0.5"
              />
            </path>
          </g>
        </svg>
      </Show>
    </button>
  );
};

export default ThemeBtn;
