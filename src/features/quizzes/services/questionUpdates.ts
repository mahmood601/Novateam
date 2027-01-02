/**
 * questionUpdates.ts
 * ──────────────────
 * يكتشف التغييرات (إضافة / تعديل / حذف) لمادة معينة ويملأ الـ store
 * مع مقارنة دقيقة بين النسخة المحلية والنسخة الجديدة لكل سؤال معدّل
 * بدون تطبيق أي شيء — المستخدم هو من يقرر التحديث
 */

import { supabase } from "../../shared/services/supabase";
import {
  db,
  fetchAllQuestionPages,
  getMaxUpdatedAt,
  isRemoteNewer,
  saveLastSync,
  syncPassagesOfflineFirst,
  toQuestion,
  type Question,
} from "./local/indexeddb";
import {
  setUpdateStore,
  updateStore,
  type OptionDiffChange,
  type QuestionChange,
  type QuestionDiffField,
  type TextDiffToken,
} from "../stores/stores/updateStore";

// حماية ضد تكرار طلبات الفحص المتزامنة لنفس المادة
const inFlightChecks = new Set<string>();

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
 * - إذا كانت `sync_${subject}` مفقودة لكن توجد أسئلة محلياً في IndexedDB
 *   ← يستعيد المزامنة تلقائياً عبر مقارنة كاملة بدون تدخل من المستخدم.
 * - إن وجدت `sync_${subject}` ← يستعلم عن `questions_last_modified` فقط.
 * - لا يُطبّق أي تحديث — فقط يعرض التغييرات للمستخدم في UpdatePanel.
 */
export async function checkSubjectForUpdates(
  subject: string,
  subjectName: string,
): Promise<void> {
  if (!navigator.onLine) return;
  if (inFlightChecks.has(subject)) return;

  const lastSync = localStorage.getItem(`sync_${subject}`);
  const missingSyncMarker = !lastSync;

  inFlightChecks.add(subject);
  try {
    if (missingSyncMarker) {
      const localCount = await db.questions
        .where("subject")
        .equals(subject)
        .count();
      // المادة فعلاً غير محمّلة بعد
      if (localCount === 0) return;
    }

    // ─── طلب واحد خفيف فقط ───────────────────────
    const { data, error } = await supabase
      .from("subjects")
      .select("questions_last_modified")
      .eq("id", subject)
      .single();

    if (error || !data) return;

    const remoteModified = data.questions_last_modified;

    // إن كان لدينا lastSync وليس هناك تعديل أحدث على السيرفر → لا داعي للمقارنة
    if (!missingSyncMarker && !isRemoteNewer(remoteModified, lastSync)) return;

    // ─── في تحديث (أو استعادة علامة sync مفقودة) — اكتشف ماذا تغيّر ─────
    const { changes, failed } = await diffSubject(
      subject,
      missingSyncMarker ? null : lastSync,
    );
    if (failed) return;

    if (changes.length === 0) {
      // لا توجد اختلافات ظاهرة للطالب — نثبّت علامة المزامنة حتى لا يتكرر الفحص
      saveLastSync(subject, remoteModified);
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
  } finally {
    inFlightChecks.delete(subject);
  }
}

// NOTE (permissions): every query below filters status = "published".
// Students never receive other rows anyway (RLS hides them), but staff CAN read
// pending/draft rows — without this filter those would land in the local quiz cache.
async function diffSubject(
  subject: string,
  lastSync: string | null,
): Promise<{ changes: QuestionChange[]; failed: boolean }> {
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

  // جلب المعدّلة/المضافة بعد lastSync (أو كل الأسئلة المنشورة عند استعادة علامة sync مفقودة)
  const { data: changed, error } = await fetchAllQuestionPages((from, to) => {
    let q = supabase
      .from("questions")
      .select(DIFF_SELECT)
      .eq("subject_id", subject)
      .eq("status", "published");
    if (lastSync) {
      q = q.gt("updated_at", lastSync);
    }
    return q.order("id", { ascending: true }).range(from, to);
  });

  if (error || !changed) return { changes: [], failed: true };

  // قراءة النسخة المحلية مرة واحدة فقط للمقارنة وكشف المحذوفات
  const localQuestions = await db.questions
    .where("subject")
    .equals(subject)
    .toArray();
  const localMap = new Map(localQuestions.map((q) => [q.$id, q]));

  const changes: QuestionChange[] = [];

  for (const row of changed as any[]) {
    const local = localMap.get(row.id);
    if (!local) {
      changes.push({
        id: row.id,
        type: "added",
        question: truncate(row.question),
        subject,
      });
      continue;
    }

    const { summary, diffs } = compareQuestion(local, row);
    // عند المقارنة الكاملة (lastSync === null) نتجاهل الأسئلة المتطابقة تماماً
    if (!lastSync && diffs.length === 0) continue;

    changes.push({
      id: row.id,
      type: "modified",
      question: truncate(row.question),
      subject,
      summary,
      diffs,
    });
  }

  // كشف المحذوفات: عند المقارنة الكاملة لدينا بالفعل كل المعرّفات في `changed`
  let remoteIdList: { id: string }[] | null = null;
  let idsErr: any = null;

  if (!lastSync) {
    remoteIdList = changed as { id: string }[];
  } else {
    const res = await fetchAllQuestionPages<{ id: string }>((from, to) =>
      supabase
        .from("questions")
        .select("id")
        .eq("subject_id", subject)
        .eq("status", "published")
        .order("id", { ascending: true })
        .range(from, to),
    );
    remoteIdList = res.data;
    idsErr = res.error;
  }

  if (!idsErr && remoteIdList) {
    const remoteIdSet = new Set(remoteIdList.map((r) => r.id));
    const deleted = localQuestions.filter((q) => !remoteIdSet.has(q.$id));
    const deleteRatio =
      localQuestions.length > 0 ? deleted.length / localQuestions.length : 0;

    if (deleted.length > 0 && deleteRatio > 0.5) {
      console.warn(
        `⚠️ تم تجاهل عرض حذف ${deleted.length}/${localQuestions.length} سؤال دفعة واحدة لحماية البيانات المحلية`,
      );
    } else {
      for (const q of deleted) {
        changes.push({
          id: q.$id,
          type: "deleted",
          question: truncate(q.question),
          subject,
        });
      }
    }
  } else if (idsErr) {
    console.warn("diffSubject remoteIds error:", idsErr);
    return { changes, failed: true };
  }

  return { changes, failed: false };
}

// ─── Apply: طبّق التحديث لمادة واحدة ─────────────────────────────────────────

export async function applyUpdate(
  subject: string,
  onDone?: () => void,
): Promise<boolean> {
  const pending = updateStore.pending.find((p) => p.subject === subject);
  if (!pending) return false;
  if (!navigator.onLine) return false;

  try {
    const SELECT = `
      *,
      season:sections!season_id(id,name,value),
      year:sections!year_id(id,name,value)
    `;

    const lastSync = localStorage.getItem(`sync_${subject}`);
    let nextSync: string | number = pending.remoteModified;
    let shouldSyncPassages = false;

    if (lastSync) {
      // Incremental: جلب المعدّلة فقط على دفعات
      const { data: updated, error } = await fetchAllQuestionPages((from, to) =>
        supabase
          .from("questions")
          .select(SELECT)
          .eq("subject_id", subject)
          .eq("status", "published")
          .gt("updated_at", lastSync)
          .order("updated_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );

      // إيقاف فوري عند فشل الطلب حتى لا تضيع التحديثات أو تُحذف أسئلة بالخطأ
      if (error || !updated) {
        return false;
      }

      const mapped = updated.map((row: any) => toQuestion(row, subject));
      shouldSyncPassages = updated.some((row: any) => Boolean(row.passage_id));

      const deletedIds = pending.changes
        .filter((c) => c.type === "deleted")
        .map((c) => c.id);

      await db.transaction("rw", db.questions, async () => {
        if (mapped.length > 0) {
          await db.questions.bulkPut(mapped);
        }
        if (deletedIds.length > 0) {
          await db.questions.bulkDelete(deletedIds);
        }
      });

      nextSync = getMaxUpdatedAt(updated) ?? pending.remoteModified;
    } else {
      // Full sync لأول مرة أو عند استعادة علامة sync مفقودة
      const { data, error } = await fetchAllQuestionPages((from, to) =>
        supabase
          .from("questions")
          .select(SELECT)
          .eq("subject_id", subject)
          .eq("status", "published")
          .order("updated_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );

      if (error || !data) return false;

      const questions = data.map((row: any) => toQuestion(row, subject));
      shouldSyncPassages = data.some((row: any) => Boolean(row.passage_id));

      await db.transaction("rw", db.questions, async () => {
        await db.questions.where("subject").equals(subject).delete();
        if (questions.length > 0) {
          await db.questions.bulkPut(questions);
        }
      });

      nextSync = getMaxUpdatedAt(data) ?? pending.remoteModified;
    }

    // تحديث الحالات السريرية/النصوص المرفقة إذا وُجدت أسئلة مرتبطة بها
    if (shouldSyncPassages) {
      await syncPassagesOfflineFirst(subject, true);
    }

    // حفظ توقيت السيرفر كعلامة مزامنة جديدة
    saveLastSync(subject, nextSync);

    // أزل من الـ store فقط بعد نجاح كل الخطوات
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
