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
  BackButton?: TelegramBackButton;
  ready: () => void;
  expand: () => void;
  close: () => void;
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

/**
 * يرجع رابط صورة تلجرام مباشرة من WebApp دون رفعها أو حفظها على Supabase.
 * يخزّن الرابط محلياً فقط في localStorage لتجنب وميض الاختفاء أثناء التصفح.
 */
export function getTelegramPhotoUrl(): string | null {
  const freshUrl = getTelegramUser()?.photo_url;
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
  wa.expand();
  syncTelegramTheme();

  // حدّث الكاش المحلي لرابط الصورة فقط (لا يُرسل إلى Supabase)
  getTelegramPhotoUrl();

  document.documentElement.classList.add("is-tg-mini-app");
}

export function openExternalOrLink(url: string): void {
  const wa = getTelegramWebApp();
  if (isTelegramMiniApp() && wa?.openLink) {
    wa.openLink(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
