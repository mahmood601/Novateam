import { supabase } from "../../../../shared/services/supabase";
import { db, getLastSync, saveLastSync } from "./db";
import type { Answer, Question } from "../../../types";

const PAGE_SIZE = 1000;

/**
 * يجلب جميع الصفوف من Supabase على دفعات (Pagination) لتجاوز حد 1000 صف الافتراضي.
 */
export async function fetchAllQuestionPages<T = any>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
  pageSize = PAGE_SIZE,
): Promise<{ data: T[] | null; error: any }> {
  const all: T[] = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) {
      return { data: null, error };
    }
    if (!data || data.length === 0) {
      break;
    }
    all.push(...data);
    if (data.length < pageSize) {
      break;
    }
    from += pageSize;
  }

  return { data: all, error: null };
}

/**
 * يرجع أحدث قيمة `updated_at` من الصفوف المجلوبة لاستخدام توقيت السيرفر
 * كعلامة مزامنة بدلاً من ساعة جهاز المستخدم.
 */
export function getMaxUpdatedAt(rows: any[]): string | undefined {
  let maxMs = -Infinity;
  let maxRaw: string | undefined;

  for (const row of rows) {
    const raw = row?.updated_at;
    if (typeof raw !== "string" || !raw) continue;
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
      maxRaw = raw;
    }
  }

  return maxRaw;
}

export function toQuestion(row: any, subject: string): Question {
  return {
    ...row,
    $id: row.id,
    subject,
    subject_id: row.subject_id,
    season_id: row.season_id,
    year_id: row.year_id,
    seasonName: row.season?.name,
    seasonValue: row.season?.value,
    yearName: row.year?.name,
    yearValue: row.year?.value,
    question: row.question,
    explanation: row.explanation,
    options: row.options ?? [],
    correctIndex: row.correct_index,
    user_id: row.created_by,
    image_url: row.image_url ?? null,
    passage_id: row.passage_id ?? null,
  };
}

export async function getQuestions(subject: string): Promise<Question[]> {
  return db.questions.where("subject").equals(subject).toArray().then((questions) => {
    return questions.sort((a, b) => {
      const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
      return aTime - bTime;
    });
  });
}

export async function getQuestionsOrAnswersWithFilter(
  subject: string,
  type: "questions" | "answers",
  sectionType: "season_id" | "year_id",
  sectionId: number,
): Promise<Question[] | Answer[]> {
  const table = db[type] as any;
  const records = await table
    .where(`[subject+${sectionType}]`)
    .equals([subject, sectionId])
    .toArray();

  return records.sort((a: any, b: any) => {
    const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
    return aTime - bTime;
  });
}

export async function addQuestionsToFirstDB(
  subject: string,
  wait = false,
  forceFullSync = false,
): Promise<boolean> {
  if (wait) {
    return await syncQuestionsInBackground(subject, forceFullSync);
  }
  void syncQuestionsInBackground(subject, forceFullSync);
  return true;
}

export async function syncQuestionsInBackground(
  subject: string,
  forceFullSync = false,
): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const lastSync = forceFullSync ? null : getLastSync(subject);
    const SELECT = `
      *,
      season:sections!season_id(id,name,value),
      year:sections!year_id(id,name,value)
    `;

    if (lastSync) {
      const { data: updated, error: updErr } = await fetchAllQuestionPages((from, to) =>
        supabase
          .from("questions")
          .select(SELECT)
          .eq("subject_id", subject)
          .eq("status", "published") // staff can read pending/draft rows: never cache them
          .gt("updated_at", lastSync)
          .order("updated_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );

      if (updErr || !updated) {
        console.error("syncQuestionsInBackground (incremental) error:", updErr);
        return false;
      }

      const { data: remoteIds, error: idsErr } = await fetchAllQuestionPages<{ id: string }>(
        (from, to) =>
          supabase
            .from("questions")
            .select("id")
            .eq("subject_id", subject)
            .eq("status", "published")
            .order("id", { ascending: true })
            .range(from, to),
      );

      if (idsErr) {
        console.error("syncQuestionsInBackground (remoteIds) error:", idsErr);
      }

      const mapped = updated.map((row: any) => toQuestion(row, subject));
      let toDelete: string[] = [];

      if (!idsErr && remoteIds) {
        const remoteSet = new Set(remoteIds.map((r) => r.id));
        const localQuestions = await db.questions.where("subject").equals(subject).toArray();
        const candidates = localQuestions
          .filter((q) => !remoteSet.has(q.$id))
          .map((q) => q.$id);

        const deleteRatio =
          localQuestions.length > 0 ? candidates.length / localQuestions.length : 0;

        if (candidates.length > 0 && deleteRatio > 0.5) {
          console.warn(
            `⚠️ تم تجاهل حذف ${candidates.length}/${localQuestions.length} سؤال دفعة واحدة — يبدو كفشل مؤقت بالمزامنة وليس حذفاً فعلياً، تم حماية البيانات المحلية`,
          );
        } else {
          toDelete = candidates;
        }
      }

      await db.transaction("rw", db.questions, async () => {
        if (mapped.length > 0) {
          await db.questions.bulkPut(mapped);
        }
        if (toDelete.length > 0) {
          await db.questions.bulkDelete(toDelete);
          console.log(
            `🗑️ حُذف ${toDelete.length} سؤال من IndexedDB (غير موجود في Supabase)`,
          );
        }
      });

      const nextSync = getMaxUpdatedAt(updated) ?? lastSync;
      saveLastSync(subject, nextSync);
      return true;
    }

    // Full sync (يحفظ علامة المزامنة القديمة والأسئلة المحلية إن فشل الطلب)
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

    if (error || !data) {
      console.error("syncQuestionsInBackground (full) error:", error);
      return false;
    }

    const questions = data.map((row: any) => toQuestion(row, subject));
    await db.transaction("rw", db.questions, async () => {
      await db.questions.where("subject").equals(subject).delete();
      if (questions.length > 0) {
        await db.questions.bulkPut(questions);
      }
    });

    const serverTimestamp = getMaxUpdatedAt(data);
    saveLastSync(subject, serverTimestamp);
    return true;
  } catch (err) {
    console.error("syncQuestionsInBackground unexpected error:", err);
    return false;
  }
}

export async function clearQuestions(): Promise<boolean> {
  try {
    await db.questions.clear();
    return true;
  } catch {
    return false;
  }
}
