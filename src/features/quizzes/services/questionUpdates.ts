/**
 * questionUpdates.ts
 * ──────────────────
 * يكتشف التغييرات (إضافة / تعديل / حذف) لمادة معينة ويملأ الـ store
 * مع مقارنة دقيقة بين النسخة المحلية والنسخة الجديدة لكل سؤال معدّل
 * بدون تطبيق أي شيء — المستخدم هو من يقرر التحديث
 */

import { supabase } from "../../shared/services/supabase";
import { db, toQuestion, type Question } from "./local/indexeddb";
import {
  setUpdateStore,
  updateStore,
  type OptionDiffChange,
  type QuestionChange,
  type QuestionDiffField,
  type TextDiffToken,
} from "../stores/stores/updateStore";

// ─── Version helpers ───────────────────────────────────────────────────────────

const VERSION_KEY = (subject: string) => `questions_version_${subject}`;

function saveLocalVersion(subject: string, version: number) {
  localStorage.setItem(VERSION_KEY(subject), String(version));
}

export function resetVersion(subject: string) {
  localStorage.removeItem(VERSION_KEY(subject));
}
export function resetAllVersions() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith("questions_version_"))
    .forEach((k) => localStorage.removeItem(k));
}

// ─── Diff helpers ──────────────────────────────────────────────────────────────

function normText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function sectionLabel(
  id: number | null | undefined,
  name: string | null | undefined,
  kind: "فصل" | "سنة",
): string {
  if (name && name.trim()) return name.trim();
  if (id === null || id === undefined) return "بدون تحديد";
  return `${kind} #${id}`;
}

/**
 * مقارنة كلمة بكلمة (LCS خفيفة) لإظهار الكلمات المضافة والمحذوفة بوضوح.
 * إذا كان النص طويلاً جداً يعود لمقارنة كاملة (محذوف/مضاف) لتجنب إبطاء الواجهة.
 */
function diffWords(oldRaw: string, newRaw: string): TextDiffToken[] {
  const oldText = normText(oldRaw);
  const newText = normText(newRaw);
  if (oldText === newText) return [{ text: newText, kind: "same" }];
  if (!oldText) return [{ text: newText, kind: "added" }];
  if (!newText) return [{ text: oldText, kind: "removed" }];

  const a = oldText.split(/\s+/);
  const b = newText.split(/\s+/);

  // حد أمان للأداء مع التفسيرات الطويلة جداً
  if (a.length * b.length > 16000) {
    return [
      { text: oldText, kind: "removed" },
      { text: newText, kind: "added" },
    ];
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from(
    { length: m + 1 },
    () => new Uint16Array(n + 1),
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const tokens: TextDiffToken[] = [];
  const pushToken = (text: string, kind: TextDiffToken["kind"]) => {
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) {
      last.text = `${last.text} ${text}`;
    } else {
      tokens.push({ text, kind });
    }
  };

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      pushToken(a[i], "same");
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      pushToken(a[i], "removed");
      i++;
    } else {
      pushToken(b[j], "added");
      j++;
    }
  }
  while (i < m) {
    pushToken(a[i], "removed");
    i++;
  }
  while (j < n) {
    pushToken(b[j], "added");
    j++;
  }

  return tokens;
}

function compareQuestion(
  local: Question,
  remoteRow: any,
): { summary: string[]; diffs: QuestionDiffField[] } {
  const summary: string[] = [];
  const diffs: QuestionDiffField[] = [];

  // 1) نقل بين الفصول
  const oldSeasonId = local.season_id ?? null;
  const newSeasonId = remoteRow.season_id ?? null;
  if (oldSeasonId !== newSeasonId) {
    summary.push("نقل فصل");
    diffs.push({
      field: "season",
      label: "الفصل",
      from: sectionLabel(oldSeasonId, local.seasonName, "فصل"),
      to: sectionLabel(newSeasonId, remoteRow.season?.name, "فصل"),
    });
  }

  // 2) نقل بين السنوات / الدورات
  const oldYearId = local.year_id ?? null;
  const newYearId = remoteRow.year_id ?? null;
  if (oldYearId !== newYearId) {
    summary.push("نقل سنة");
    diffs.push({
      field: "year",
      label: "السنة / الدورة",
      from: sectionLabel(oldYearId, local.yearName, "سنة"),
      to: sectionLabel(newYearId, remoteRow.year?.name, "سنة"),
    });
  }

  // 3) تعديل نص السؤال
  const oldQ = normText(local.question);
  const newQ = normText(remoteRow.question);
  if (oldQ !== newQ) {
    summary.push("تعديل النص");
    diffs.push({
      field: "question",
      label: "نص السؤال",
      from: oldQ,
      to: newQ,
      tokens: diffWords(oldQ, newQ),
    });
  }

  // 4) تعديل الخيارات
  const oldOpts: string[] = Array.isArray(local.options) ? local.options : [];
  const newOpts: string[] = Array.isArray(remoteRow.options) ? remoteRow.options : [];
  const maxOpts = Math.max(oldOpts.length, newOpts.length);
  const optionChanges: OptionDiffChange[] = [];
  for (let idx = 0; idx < maxOpts; idx++) {
    const o = normText(oldOpts[idx]);
    const n = normText(newOpts[idx]);
    if (o !== n) {
      optionChanges.push({
        index: idx,
        from: o || undefined,
        to: n || undefined,
        tokens: o && n ? diffWords(o, n) : undefined,
      });
    }
  }
  if (optionChanges.length > 0) {
    summary.push(
      optionChanges.length === 1 ? "تعديل خيار" : `تعديل ${optionChanges.length} خيارات`,
    );
    diffs.push({
      field: "options",
      label: "الخيارات",
      optionChanges,
    });
  }

  // 5) تغيير الإجابة الصحيحة
  const oldCorrect = Number(local.correctIndex);
  const newCorrect = Number(remoteRow.correct_index);
  if (Number.isFinite(oldCorrect) && Number.isFinite(newCorrect) && oldCorrect !== newCorrect) {
    const oldOptText = truncate(normText(oldOpts[oldCorrect]), 45);
    const newOptText = truncate(normText(newOpts[newCorrect]), 45);
    summary.push("تغيير الإجابة");
    diffs.push({
      field: "correctIndex",
      label: "الإجابة الصحيحة",
      from: oldOptText ? `(${oldCorrect + 1}) ${oldOptText}` : `خيار ${oldCorrect + 1}`,
      to: newOptText ? `(${newCorrect + 1}) ${newOptText}` : `خيار ${newCorrect + 1}`,
    });
  }

  // 6) تعديل التفسير
  const oldExp = normText(local.explanation);
  const newExp = normText(remoteRow.explanation);
  if (oldExp !== newExp) {
    if (!oldExp && newExp) summary.push("إضافة تفسير");
    else if (oldExp && !newExp) summary.push("حذف تفسير");
    else summary.push("تعديل التفسير");
    diffs.push({
      field: "explanation",
      label: "التفسير",
      from: oldExp || undefined,
      to: newExp || undefined,
      tokens: oldExp && newExp ? diffWords(oldExp, newExp) : undefined,
    });
  }

  // 7) تعديل الصورة
  const oldImg = normText(local.image_url);
  const newImg = normText(remoteRow.image_url);
  if (oldImg !== newImg) {
    const action = !oldImg ? "إضافة صورة" : !newImg ? "حذف صورة" : "تغيير صورة";
    summary.push(action);
    diffs.push({
      field: "image",
      label: "الصورة",
      from: oldImg ? "صورة موجودة" : "بدون صورة",
      to: newImg ? "صورة جديدة" : "بدون صورة",
    });
  }

  // 8) تعديل النص / الحالة السريرية المرفقة
  const oldPassage = normText(local.passage_id);
  const newPassage = normText(remoteRow.passage_id);
  if (oldPassage !== newPassage) {
    const action = !oldPassage
      ? "ربط بنص/حالة"
      : !newPassage
        ? "فصل عن نص/حالة"
        : "نقل لنص/حالة أخرى";
    summary.push(action);
    diffs.push({
      field: "passage",
      label: "النص / الحالة السريرية",
      from: oldPassage ? "مرتبط بحالة" : "بدون حالة",
      to: newPassage ? "مرتبط بحالة جديدة" : "بدون حالة",
    });
  }

  if (summary.length === 0) {
    summary.push("تحديث داخلي");
  }

  return { summary, diffs };
}

// ─── Main: check one subject ───────────────────────────────────────────────────

/**
 * checkSubjectForUpdates
 * ─────────────────────
 * - يستعلم عن version المادة في Supabase
 * - إن كانت أعلى من المحلية → يجلب التغييرات ويملأ الـ store
 * - لا يُطبّق أي تحديث — فقط يعرض للمستخدم
 */
export async function checkSubjectForUpdates(
  subject: string,
  subjectName: string,
): Promise<void> {
  if (!navigator.onLine) return;

  const lastSync = localStorage.getItem(`sync_${subject}`);
  if (!lastSync) return; // المادة لم تُنزَّل بعد

  try {
    // ─── طلب واحد خفيف فقط ───────────────────────
    const { data, error } = await supabase
      .from("subjects")
      .select("questions_last_modified")
      .eq("id", subject)
      .single();

    if (error || !data) return;

    const remoteModified = data.questions_last_modified;

    // مقارنة مباشرة — لا تحديث إن كان نفس الوقت أو أقدم
    if (!remoteModified || remoteModified <= lastSync) return;

    // ─── في تحديث — اكتشف ماذا تغيّر ─────────────
    const changes = await diffSubject(subject, lastSync);
    if (changes.length === 0) {
      // Something bumped the subject's timestamp but nothing the student can see
      // changed (e.g. staff edited pending/draft rows). Advance the marker, or
      // this whole diff (3 requests + a full local scan) repeats on every visit.
      localStorage.setItem(`sync_${subject}`, remoteModified);
      return;
    }

    const alreadyPending = updateStore.pending.some(
      (p) => p.subject === subject,
    );

    if (!alreadyPending) {
      setUpdateStore((draft) => {
        draft.pending.push({ subject, subjectName, remoteModified, changes });
      });
    }
  } catch (e) {
    console.error("checkSubjectForUpdates error:", e);
  }
}

// NOTE (permissions): every query below filters status = "published".
// Students never receive other rows anyway (RLS hides them), but staff CAN read
// pending/draft rows — without this filter those would land in the local quiz cache.
async function diffSubject(
  subject: string,
  lastSync: string,
): Promise<QuestionChange[]> {
  const DIFF_SELECT = `
    id,
    question,
    options,
    correct_index,
    explanation,
    season_id,
    year_id,
    image_url,
    passage_id,
    season:sections!season_id(id,name,value),
    year:sections!year_id(id,name,value)
  `;

  // جلب المعدّلة/المضافة بعد lastSync مع الحقول اللازمة للمقارنة
  const { data: changed, error } = await supabase
    .from("questions")
    .select(DIFF_SELECT)
    .eq("subject_id", subject)
    .eq("status", "published")
    .gt("updated_at", lastSync);

  if (error || !changed) return [];

  // قراءة النسخة المحلية مرة واحدة فقط للمقارنة وكشف المحذوفات
  const localQuestions = await db.questions
    .where("subject")
    .equals(subject)
    .toArray();
  const localMap = new Map(localQuestions.map((q) => [q.$id, q]));

  const changes: QuestionChange[] = changed.map((row: any) => {
    const local = localMap.get(row.id);
    if (!local) {
      return {
        id: row.id,
        type: "added" as const,
        question: truncate(row.question),
        subject,
      };
    }

    const { summary, diffs } = compareQuestion(local, row);
    return {
      id: row.id,
      type: "modified" as const,
      question: truncate(row.question),
      subject,
      summary,
      diffs,
    };
  });

  // كشف المحذوفات عبر المقارنة العددية
  const { data: remoteIds } = await supabase
    .from("questions")
    .select("id")
    .eq("subject_id", subject)
    .eq("status", "published");

  const remoteIdSet = new Set(remoteIds?.map((r: any) => r.id) ?? []);
  const deleted = localQuestions.filter((q) => !remoteIdSet.has(q.$id));

  for (const q of deleted) {
    changes.push({
      id: q.$id,
      type: "deleted",
      question: truncate(q.question),
      subject,
    });
  }

  return changes;
}

// ─── Apply: طبّق التحديث لمادة واحدة ─────────────────────────────────────────

export async function applyUpdate(
  subject: string,
  onDone?: () => void,
): Promise<boolean> {
  const pending = updateStore.pending.find((p) => p.subject === subject);
  if (!pending) return false;

  try {
    const SELECT = `
      *,
      season:sections!season_id(id,name,value),
      year:sections!year_id(id,name,value)
    `;

    const lastSync = localStorage.getItem(`sync_${subject}`);

    if (lastSync) {
      // Incremental: جلب المعدّلة فقط
      const { data: updated, error } = await supabase
        .from("questions")
        .select(SELECT)
        .eq("subject_id", subject)
        .eq("status", "published")
        .gt("updated_at", lastSync);

      if (!error && updated && updated.length > 0) {
        const mapped = updated.map((row: any) => toQuestion(row, subject));
        await db.questions.bulkPut(mapped);
      }

      // احذف المحذوفات
      const deletedIds = pending.changes
        .filter((c) => c.type === "deleted")
        .map((c) => c.id);
      if (deletedIds.length > 0) {
        await db.questions.bulkDelete(deletedIds);
      }
    } else {
      // Full sync لأول مرة
      const { data, error } = await supabase
        .from("questions")
        .select(SELECT)
        .eq("subject_id", subject)
        .eq("status", "published");

      if (error || !data) return false;

      const questions = data.map((row: any) => toQuestion(row, subject));
      await db.questions.where("subject").equals(subject).delete();
      if (questions.length > 0) {
        await db.questions.bulkPut(questions);
      }
    }

    // حفّظ الإصدار والـ sync time
    localStorage.setItem(
      `sync_${subject}`,
      `${pending.remoteModified ?? new Date().toISOString()}`,
    );

    // أزل من الـ store
    setUpdateStore((draft) => {
      draft.pending = draft.pending.filter((p) => p.subject !== subject);
    });

    onDone?.();
    return true;
  } catch (e) {
    console.error("applyUpdate error:", e);
    return false;
  }
}

// ─── Apply All ─────────────────────────────────────────────────────────────────

export async function applyAllUpdates(): Promise<boolean> {
  setUpdateStore((draft) => {
    draft.applying = true;
  });
  const subjects = updateStore.pending.map((p) => p.subject);
  let allSucceeded = true;
  for (const subject of subjects) {
    const ok = await applyUpdate(subject);
    if (!ok) allSucceeded = false;
  }
  setUpdateStore((draft) => {
    draft.applying = false;
  });
  return allSucceeded;
}

// ─── Utils ────────────────────────────────────────────────────────────────────

function truncate(text: string, max = 80): string {
  if (!text) return "";
  return text.length > max ? text.slice(0, max) + "…" : text;
}
