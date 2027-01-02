import { toast } from "solid-sonner";
import { db, SCHEMA_KEY, SCHEMA_VERSION } from "./db";
import { clearPassages } from "./passage";
import { clearQuestions } from "./questions";
import { clearSections, clearSubjects } from "./sections";

/**
 * إصدار منفصل خاص ببنية كاش الأسئلة والنصوص السريرية فقط.
 * لا يُرفع هذا الرقم إلا إذا تغيّر شكل صفوف `questions` أو `passages` بشكل غير متوافق،
 * حتى لا تُمسح الأسئلة المحمّلة محلياً عند إضافة جداول أخرى في Dexie (مثل المحاضرات).
 */
const QUESTIONS_CACHE_VERSION = 1;
const QUESTIONS_CACHE_KEY = "questions_cache_version";

export async function checkAndMigrateIfNeeded(): Promise<void> {
  // تحديث رقم السكيما العام بدون مسح الأسئلة عند تغيّر جداول غير مرتبطة
  const savedSchema = parseInt(localStorage.getItem(SCHEMA_KEY) ?? "0", 10);
  if (!savedSchema || savedSchema < SCHEMA_VERSION) {
    localStorage.setItem(SCHEMA_KEY, String(SCHEMA_VERSION));
  }

  const savedCache = parseInt(localStorage.getItem(QUESTIONS_CACHE_KEY) ?? "0", 10);
  if (!savedCache) {
    localStorage.setItem(QUESTIONS_CACHE_KEY, String(QUESTIONS_CACHE_VERSION));
    return;
  }

  if (savedCache < QUESTIONS_CACHE_VERSION) {
    // حماية بيانات المستخدم الأوفلاين: لا تمسح الكاش أبداً بدون اتصال بالإنترنت
    if (!navigator.onLine) return;

    toast.loading("جاري تحديث قاعدة البيانات...", { id: "migration" });
    await db.questions.clear();
    await db.passages.clear();

    Object.keys(localStorage)
      .filter((k) => k.startsWith("sync_") || k.startsWith("passages_sync_"))
      .forEach((k) => localStorage.removeItem(k));

    localStorage.setItem(QUESTIONS_CACHE_KEY, String(QUESTIONS_CACHE_VERSION));

    console.log(`Questions cache migrated to v${QUESTIONS_CACHE_VERSION}`);
    toast.success("تم تحديث قاعدة البيانات", {
      id: "migration",
      duration: 2000,
    });
  }
}

export async function clearAllSyncKeys(): Promise<boolean> {
  try {
    const keys = Object.keys(localStorage).filter(
      (key) => key.startsWith("sync_") || key.startsWith("passages_sync_"),
    );
    keys.forEach((key) => localStorage.removeItem(key));
    return true;
  } catch {
    return false;
  }
}

export async function clearDBAfterChangeYear() {
  try {
    await clearQuestions();
    await clearSections();
    await clearSubjects();
    await clearPassages();
    await clearAllSyncKeys();

    return true;
  } catch {
    return false;
  }
}
