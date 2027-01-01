import { lazy, type Component, type ComponentProps } from "solid-js";

const CHUNK_RELOAD_KEY = "nova:chunk-reload-ts";
const RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_ERROR_PATTERNS = [
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
  "unable to preload css",
  "loading chunk",
  "chunkloaderror",
  "mime type",
  "expected a javascript",
];

/**
 * يتحقق مما إذا كان الخطأ ناتجاً عن فشل تحميل حزمة/موديول ديناميكي
 * (بسبب ضعف الإنترنت أو وجود إصدار جديد على الخادم بعد النشر).
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : "";
  if (name === "ChunkLoadError") return true;

  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String(error);

  const normalized = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((pattern) => normalized.includes(pattern));
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * يعيد تحميل الصفحة مرة واحدة فقط خلال نافذة زمنية قصيرة لمنع حلقة التحديث اللانهائية.
 * يرجع true إذا تم بدء إعادة التحميل.
 */
export function reloadOnceForChunkError(): boolean {
  if (typeof window === "undefined" || !navigator.onLine) return false;

  try {
    const raw = sessionStorage.getItem(CHUNK_RELOAD_KEY);
    const lastTs = raw ? Number(raw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastTs) && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // في حال كان sessionStorage محظوراً لا نجازف بحلقة إعادة تحميل لانهائية
    return false;
  }

  void activateUpdateAndReload();
  return true;
}

/**
 * يفعّل أي Service Worker منتظِر (نسخة جديدة جاهزة) ثم يعيد تحميل الصفحة
 * حتى لا يعود المتصفح لتحميل index.html قديم يطلب ملفات حُذفت بعد النشر.
 */
export async function activateUpdateAndReload(): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        // اطلب فحص تحديث سريع إن لم يكن هناك SW منتظر بالفعل
        if (!reg.waiting && !reg.installing) {
          await reg.update().catch(() => {});
        }
        // إذا كان هناك SW قيد التنزيل، انتظره حتى يصبح جاهزاً (بحد أقصى 4 ثوانٍ)
        if (!reg.waiting && reg.installing) {
          const installing = reg.installing;
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, 4000);
            const onState = () => {
              if (installing.state === "installed" || installing.state === "redundant") {
                installing.removeEventListener("statechange", onState);
                window.clearTimeout(timeout);
                resolve();
              }
            };
            installing.addEventListener("statechange", onState);
          });
        }
        if (reg.waiting) {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              resolve();
            };
            navigator.serviceWorker.addEventListener("controllerchange", finish, {
              once: true,
            });
            window.setTimeout(finish, 2000);
            reg.waiting!.postMessage({ type: "SKIP_WAITING" });
          });
        }
      }
    }
  } catch {
    // في حال فشل التفاعل مع SW ننتقل مباشرة لإعادة التحميل
  }

  window.location.reload();
}

export interface LazyWithRetryOptions {
  /** عدد محاولات إعادة الجلب بعد الفشل الأول (الافتراضي: 2) */
  retries?: number;
  /** التأخير الأساسي بالمللي ثانية قبل إعادة المحاولة (الافتراضي: 600) */
  retryDelayMs?: number;
  /** إعادة تحميل الصفحة مرة واحدة عند فشل كل المحاولات أثناء الاتصال */
  reloadOnFinalFailure?: boolean;
}

/**
 * بديل آمن لـ `lazy()` يعيد محاولة استيراد الموديول تلقائياً عند ضعف الإنترنت،
 * ويجري إعادة تحميل واحدة محمية إذا فشل التحميل بسبب نسخة قديمة بعد النشر.
 */
export function lazyWithRetry<T extends Component<any>>(
  importer: () => Promise<{ default: T }>,
  options: LazyWithRetryOptions = {},
): Component<ComponentProps<T>> {
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 600;
  const reloadOnFinalFailure = options.reloadOnFinalFailure ?? true;

  return lazy(async () => {
    let lastError: unknown;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isChunkLoadError(err)) {
          throw err;
        }
        if (attempt < retries) {
          await wait(retryDelayMs * (attempt + 1));
        }
      }
    }

    if (reloadOnFinalFailure && reloadOnceForChunkError()) {
      // ننتظر حتى ينفّذ المتصفح إعادة التحميل بدل إظهار شاشة الخطأ لحظياً
      return new Promise<{ default: T }>(() => {});
    }

    throw lastError;
  });
}
