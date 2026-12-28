export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

export interface TelegramInitDataUnsafe {
  user?: TelegramUser;
  auth_date?: number;
  start_param?: string;
}

export interface TelegramBackButton {
  isVisible: boolean;
  show: () => void;
  hide: () => void;
  onClick: (callback: () => void) => void;
  offClick: (callback: () => void) => void;
}

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: TelegramInitDataUnsafe;
  version?: string;
  platform?: string;
  colorScheme?: "light" | "dark";
  isExpanded?: boolean;
  isFullscreen?: boolean;
  BackButton?: TelegramBackButton;
  ready: () => void;
  expand: () => void;
  close: () => void;
  exitFullscreen?: () => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

const TG_PHOTO_CACHE_KEY = "tg_photo_url";

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  return window.Telegram?.WebApp ?? null;
}

export function isTelegramMiniApp(): boolean {
  const wa = getTelegramWebApp();
  return Boolean(wa && wa.initData && wa.initData.length > 0);
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData ?? "";
}

export function getTelegramUser(): TelegramUser | null {
  if (!isTelegramMiniApp()) return null;
  return getTelegramWebApp()?.initDataUnsafe?.user ?? null;
}

export function getTelegramStartParam(): string | null {
  const fromInit = getTelegramWebApp()?.initDataUnsafe?.start_param?.trim();
  if (fromInit) return fromInit;

  if (typeof window !== "undefined") {
    const fromQuery = new URLSearchParams(window.location.search)
      .get("tgWebAppStartParam")
      ?.trim();
    if (fromQuery) return fromQuery;
  }

  return null;
}

export function getTelegramLinkCode(): string | null {
  const param = getTelegramStartParam();
  if (!param || !param.startsWith("link_")) return null;
  const code = param.slice("link_".length).trim();
  return code.length > 0 ? code : null;
}

/**
 * يرجع رابط صورة تلجرام مباشرة من WebApp دون رفعها أو حفظها على Supabase.
 * يخزّن الرابط محلياً فقط في localStorage لتجنب وميض الاختفاء أثناء التصفح.
 */
export function getTelegramPhotoUrl(): string | null {
  const freshUrl = getTelegramUser()?.photo_url?.trim();
  if (freshUrl) {
    try {
      localStorage.setItem(TG_PHOTO_CACHE_KEY, freshUrl);
    } catch {
      // ignore storage errors
    }
    return freshUrl;
  }

  try {
    return localStorage.getItem(TG_PHOTO_CACHE_KEY);
  } catch {
    return null;
  }
}

export function syncTelegramTheme(theme?: "light" | "dark"): void {
  const wa = getTelegramWebApp();
  if (!wa || !isTelegramMiniApp()) return;

  const resolvedTheme =
    theme ?? (localStorage.getItem("theme") === "dark" ? "dark" : "light");
  const color = resolvedTheme === "dark" ? "#131a2b" : "#ffffff";

  wa.setHeaderColor?.(color);
  wa.setBackgroundColor?.(color);
}

export function initTelegramMiniApp(): void {
  if (!isTelegramMiniApp()) return;
  const wa = getTelegramWebApp();
  if (!wa) return;

  wa.ready();
  // نستخدم expand() بدلاً من requestFullscreen() حتى لا تطفو أزرار تلجرام فوق هيدر التطبيق
  if (wa.isFullscreen) {
    try {
      wa.exitFullscreen?.();
    } catch {
      // ignore
    }
  }
  wa.expand();
  syncTelegramTheme();

  try {
    wa.disableVerticalSwipes?.();
  } catch {
    // unsupported client
  }

  const root = document.documentElement;
  root.classList.add("is-tg-mini-app");
  root.style.setProperty("--tg-top-inset", "0px");
  root.style.setProperty("--tg-bottom-inset", "0px");

  // حدّث الكاش المحلي لرابط الصورة فقط (لا يُرسل إلى Supabase)
  getTelegramPhotoUrl();
}

export function openExternalOrLink(url: string): void {
  const wa = getTelegramWebApp();
  if (isTelegramMiniApp() && wa?.openLink) {
    wa.openLink(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
