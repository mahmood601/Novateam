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

export type TelegramHapticImpactStyle =
  | "light"
  | "medium"
  | "heavy"
  | "rigid"
  | "soft";

export type TelegramHapticNotificationType = "error" | "success" | "warning";

export interface TelegramHapticFeedback {
  impactOccurred: (style: TelegramHapticImpactStyle) => void;
  notificationOccurred: (type: TelegramHapticNotificationType) => void;
  selectionChanged: () => void;
}

export type TelegramHomeScreenStatus =
  | "unsupported"
  | "unknown"
  | "added"
  | "missed";

export interface TelegramSafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: TelegramInitDataUnsafe;
  version?: string;
  platform?: string;
  colorScheme?: "light" | "dark";
  isExpanded?: boolean;
  isFullscreen?: boolean;
  viewportStableHeight?: number;
  safeAreaInset?: TelegramSafeAreaInset;
  contentSafeAreaInset?: TelegramSafeAreaInset;
  isClosingConfirmationEnabled?: boolean;
  BackButton?: TelegramBackButton;
  HapticFeedback?: TelegramHapticFeedback;
  ready: () => void;
  expand: () => void;
  close: () => void;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  addToHomeScreen?: () => void;
  checkHomeScreenStatus?: (
    callback?: (status: TelegramHomeScreenStatus) => void,
  ) => void;
  onEvent?: (eventType: string, eventHandler: () => void) => void;
  offEvent?: (eventType: string, eventHandler: () => void) => void;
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
 * يحوّل معامل startapp في تلجرام إلى مسار داخلي للتطبيق.
 * الأمثلة المدعومة:
 * - lec_<subject>_<season>  => /<subject>/lectures/<season>
 * - lec_<subject>           => /<subject>/lectures
 * - quiz_<subject>_<section> => /<subject>/<section>
 * - quiz_<subject>          => /<subject>/quiz
 * - sub_<subject>           => /<subject>
 */
export function parseTelegramStartRoute(
  rawParam?: string | null,
): string | null {
  const param = (rawParam ?? getTelegramStartParam())?.trim();
  if (!param || param.startsWith("link_")) return null;

  const firstSep = param.indexOf("_");
  if (firstSep <= 0) return null;

  const prefix = param.slice(0, firstSep);
  const rest = param.slice(firstSep + 1).trim();
  if (!rest) return null;

  if (prefix === "lec") {
    const splitIdx = rest.lastIndexOf("_");
    if (splitIdx > 0 && splitIdx < rest.length - 1) {
      const subject = rest.slice(0, splitIdx);
      const season = rest.slice(splitIdx + 1);
      return `/${encodeURIComponent(subject)}/lectures/${encodeURIComponent(season)}`;
    }
    return `/${encodeURIComponent(rest)}/lectures`;
  }

  if (prefix === "quiz") {
    const splitIdx = rest.lastIndexOf("_");
    if (splitIdx > 0 && splitIdx < rest.length - 1) {
      const subject = rest.slice(0, splitIdx);
      const section = rest.slice(splitIdx + 1);
      return `/${encodeURIComponent(subject)}/${encodeURIComponent(section)}`;
    }
    return `/${encodeURIComponent(rest)}/quiz`;
  }

  if (prefix === "sub") {
    return `/${encodeURIComponent(rest)}`;
  }

  return null;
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
  wa.setBottomBarColor?.(color);
}

export function hapticImpact(
  style: TelegramHapticImpactStyle = "light",
): void {
  if (!isTelegramMiniApp()) return;
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred(style);
  } catch {
    // unsupported client
  }
}

export function hapticNotification(
  type: TelegramHapticNotificationType,
): void {
  if (!isTelegramMiniApp()) return;
  try {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred(type);
  } catch {
    // unsupported client
  }
}

export function hapticSelection(): void {
  if (!isTelegramMiniApp()) return;
  try {
    getTelegramWebApp()?.HapticFeedback?.selectionChanged();
  } catch {
    // unsupported client
  }
}

export function setTelegramClosingConfirmation(enabled: boolean): void {
  const wa = getTelegramWebApp();
  if (!wa || !isTelegramMiniApp()) return;

  try {
    if (enabled) {
      wa.enableClosingConfirmation?.();
    } else {
      wa.disableClosingConfirmation?.();
    }
  } catch {
    // unsupported client
  }
}

export function checkTelegramHomeScreenStatus(): Promise<TelegramHomeScreenStatus> {
  const wa = getTelegramWebApp();
  if (
    !wa ||
    !isTelegramMiniApp() ||
    typeof wa.checkHomeScreenStatus !== "function"
  ) {
    return Promise.resolve("unsupported");
  }

  return new Promise((resolve) => {
    try {
      wa.checkHomeScreenStatus!((status) => {
        resolve(status ?? "unsupported");
      });
    } catch {
      resolve("unsupported");
    }
  });
}

export function addTelegramToHomeScreen(): boolean {
  const wa = getTelegramWebApp();
  if (!wa || !isTelegramMiniApp() || typeof wa.addToHomeScreen !== "function") {
    return false;
  }

  try {
    wa.addToHomeScreen();
    return true;
  } catch {
    return false;
  }
}

let safeAreaListenersBound = false;

const DESKTOP_PLATFORMS = new Set([
  "tdesktop",
  "macos",
  "web",
  "weba",
  "webk",
  "unigram",
]);

export function applyTelegramSafeAreaInsets(): void {
  const wa = getTelegramWebApp();
  if (!wa || !isTelegramMiniApp()) return;

  const root = document.documentElement;
  const isFs = Boolean(wa.isFullscreen);
  const platform = (wa.platform ?? "").toLowerCase();
  const isDesktop = DESKTOP_PLATFORMS.has(platform);

  root.classList.toggle("is-tg-fullscreen", isFs);

  const safeTop = Math.max(0, Number(wa.safeAreaInset?.top ?? 0));
  const contentTop = Math.max(0, Number(wa.contentSafeAreaInset?.top ?? 0));
  const safeBottom = Math.max(0, Number(wa.safeAreaInset?.bottom ?? 0));
  const contentBottom = Math.max(0, Number(wa.contentSafeAreaInset?.bottom ?? 0));
  const safeLeft = Math.max(0, Number(wa.safeAreaInset?.left ?? 0));
  const contentLeft = Math.max(0, Number(wa.contentSafeAreaInset?.left ?? 0));
  const safeRight = Math.max(0, Number(wa.safeAreaInset?.right ?? 0));
  const contentRight = Math.max(0, Number(wa.contentSafeAreaInset?.right ?? 0));

  const headerHeight = isFs && contentTop > 0 ? Math.round(contentTop) : 60;
  const topInset = isFs ? safeTop + contentTop : contentTop;
  const bottomInset = isFs ? safeBottom + contentBottom : contentBottom;

  // إزالة الفراغ المضاعف: الصفحات تحتوي أصلاً على pt-20 (بما يغطي هيدر المتصفح 60px + 20px فراغ)
  // لذلك نعوّض الفرق فقط ليطابق تلجرام شكل المتصفح تماماً دون تغيير أي شيء في المتصفح
  const pageTopDelta = Math.max(0, Math.round((isFs ? safeTop : 0) + headerHeight - 60));

  root.style.setProperty("--tg-safe-top", `${Math.round(safeTop)}px`);
  root.style.setProperty("--tg-content-top", `${Math.round(contentTop)}px`);
  root.style.setProperty("--tg-header-height", `${headerHeight}px`);
  root.style.setProperty("--tg-top-inset", `${Math.round(topInset)}px`);
  root.style.setProperty("--tg-page-top", `${pageTopDelta}px`);
  root.style.setProperty("--tg-bottom-inset", `${Math.round(bottomInset)}px`);

  // مسافة أفقية في وضع ملء الشاشة على الهواتف ليجلس الهيدر بين أزرار تلجرام العائمة
  if (isFs && !isDesktop) {
    const padLeft = Math.max(88, Math.round(safeLeft + contentLeft));
    const padRight = Math.max(88, Math.round(safeRight + contentRight));
    root.style.setProperty("--tg-header-pad-left", `${padLeft}px`);
    root.style.setProperty("--tg-header-pad-right", `${padRight}px`);
  } else {
    root.style.setProperty("--tg-header-pad-left", "1.25rem");
    root.style.setProperty("--tg-header-pad-right", "1.25rem");
  }

  if (typeof wa.viewportStableHeight === "number" && wa.viewportStableHeight > 0) {
    root.style.setProperty(
      "--tg-viewport-stable-height",
      `${Math.round(wa.viewportStableHeight)}px`,
    );
  }
}

export function initTelegramMiniApp(): void {
  if (!isTelegramMiniApp()) return;
  const wa = getTelegramWebApp();
  if (!wa) return;

  wa.ready();
  wa.expand();
  // تفعيل وضع ملء الشاشة (Bot API 8.0+) ليحل هيدر نوفا محل شريط تلجرام العلوي
  if (!wa.isFullscreen && typeof wa.requestFullscreen === "function") {
    try {
      wa.requestFullscreen();
    } catch {
      // unsupported client
    }
  }
  syncTelegramTheme();

  try {
    wa.disableVerticalSwipes?.();
  } catch {
    // unsupported client
  }

  const root = document.documentElement;
  root.classList.add("is-tg-mini-app");
  applyTelegramSafeAreaInsets();

  if (!safeAreaListenersBound && typeof wa.onEvent === "function") {
    safeAreaListenersBound = true;
    const sync = () => applyTelegramSafeAreaInsets();
    wa.onEvent("safeAreaChanged", sync);
    wa.onEvent("contentSafeAreaChanged", sync);
    wa.onEvent("fullscreenChanged", sync);
    wa.onEvent("viewportChanged", sync);
  }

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
