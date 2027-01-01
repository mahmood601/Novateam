import { createSignal, createEffect } from "solid-js";
import { colors } from "../constants/themeColors";

const THEME_KEY = "theme-color";
const CUSTOM_COLOR_KEY = "custom-color";
const availableThemes = ["Ola", "Nizar", "Belal", "Rama", "Maram"] as const;

type ThemeT = (typeof availableThemes)[number] | "custom";

export function useTheme() {
  const safeGet = (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };

  const [customColor, setCustomColor] = createSignal<string | null>(
    safeGet(CUSTOM_COLOR_KEY),
  );
  const [theme, setTheme] = createSignal<ThemeT>(
    (safeGet(THEME_KEY) as ThemeT) || "Ola",
  );

  // لون كل ثيم يطابق theme.css

  function applyTheme(newTheme: ThemeT) {
    document.documentElement.setAttribute("data-theme", newTheme);

    if (newTheme === "custom" && customColor()) {
      document.documentElement.style.setProperty(
        "--color-main",
        customColor()!,
      );
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", customColor()!);
    } else {
      document.documentElement.style.removeProperty("--color-main");
      const color = colors[theme()]?.main ?? "#b118d7";
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", color);
    }

    try {
      localStorage.setItem(THEME_KEY, newTheme);
    } catch {
      // Ignore storage errors in strict privacy modes / WebViews.
    }
  }

  createEffect(
    () => [theme(), theme() === "custom" ? customColor() : undefined] as const,
    ([currentTheme]) => {
      applyTheme(currentTheme);
    },
  );

  return {
    theme,
    setTheme,
    applyTheme,
    availableThemes,
    setCustomColor,
    customColor,
  };
}
