// جلب أسئلة مادة من Supabase وتصنيفها حسب المحاضرة (season) أو الدورة/السنة (year).
// في حالة عدم الاتصال نقرأ من IndexedDB (الأسئلة المنشورة فقط هناك أصلاً).
import { supabase } from "@/features/shared/services/supabase";
import { getSubjectInfo, trasnlationMap } from "@/features/shared/services/subjects";
import { getQuestions, toQuestion } from "@/features/quizzes/services/local/indexeddb/questions";
import { getPassagesForSubject } from "@/features/quizzes/services/local/indexeddb/passage";
import type { PQ } from "../lib/types";

export type GroupMode = "season" | "year";
export type YearOrder = "desc" | "asc";
export type QuestionOrder = "grouped" | "original";

export interface PrintSection { id: number; name: string; value: string; count: number }
export interface PrintData { subjectName: string; year: string; rows: any[]; passages: Map<string, { content: string; img?: string | null }> }

const SELECT = `*, season:sections!season_id(id,name,value), year:sections!year_id(id,name,value)`;
const PAGE = 1000; // سقف الصفوف في طلب Supabase الواحد

const isTFQuestion = (r: any): boolean => {
  if (r.type) return r.type === "tf";
  const opts = r.options ?? [];
  return opts.length === 2 && /^(صح|صحيح|خطأ|خاطئ)$/.test(String(opts[0] ?? "").trim());
};

export async function loadPrintData(subjectId: string): Promise<PrintData> {
  let rows: any[] = [];
  const passages: PrintData["passages"] = new Map();
  let online = navigator.onLine;

  if (online) {
    try {
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from("questions").select(SELECT)
          .eq("subject_id", subjectId).eq("status", "published") // لا نطبع المسودات والمعلّقة
          .order("created_at", { ascending: true }).range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data ?? []).map((r: any) => toQuestion(r, subjectId)));
        if (!data || data.length < PAGE) break;
      }
      const { data: ps } = await supabase.from("passages").select("id,content,image_url").eq("subject_id", subjectId);
      (ps ?? []).forEach((p: any) => passages.set(p.id, { content: p.content, img: p.image_url }));
    } catch { online = false; }
  }
  if (!online) {
    rows = await getQuestions(subjectId);
    (await getPassagesForSubject(subjectId)).forEach((p: any) => passages.set(p.$id ?? p.id, { content: p.content, img: p.image_url }));
  }

  const info = online ? await getSubjectInfo(subjectId).catch(() => null) : null;
  const y = info ? trasnlationMap[info.year_key] : "", s = info ? trasnlationMap[info.semester] : "";
  return { subjectName: info?.name ?? subjectId, year: y && s ? `السنة ${y}ة – الفصل ${s}` : "", rows, passages };
}

const idKey = (m: GroupMode) => (m === "season" ? "season_id" : "year_id");
const nameKey = (m: GroupMode) => (m === "season" ? "seasonName" : "yearName");
const valKey = (m: GroupMode) => (m === "season" ? "seasonValue" : "yearValue");

/** المحاضرات أو الدورات الموجودة فعلاً في الأسئلة مع عدد أسئلة كل منها (مرتّبة رقمياً) */
export function listSections(
  rows: any[],
  mode: GroupMode,
  yearOrder: YearOrder = "desc",
): PrintSection[] {
  const m = new Map<number, PrintSection>();
  for (const r of rows) {
    const id = r[idKey(mode)]; if (id == null) continue;
    const s = m.get(id) ?? { id, name: r[nameKey(mode)] ?? String(id), value: String(r[valKey(mode)] ?? ""), count: 0 };
    s.count++; m.set(id, s);
  }
  const dir = mode === "year" && yearOrder === "desc" ? -1 : 1;
  return [...m.values()].sort(
    (a, b) => a.value.localeCompare(b.value, "ar", { numeric: true }) * dir,
  );
}

/** يحوّل الصفوف إلى أسئلة جاهزة للطباعة مجمّعة حسب mode، ومقتصرة على المجموعات المحددة */
export function toPrintQuestions(
  d: PrintData,
  mode: GroupMode,
  selected: Set<number>,
  yearOrder: YearOrder = "desc",
  qOrder: QuestionOrder = "grouped",
): PQ[] {
  const order = listSections(d.rows, mode, yearOrder);
  const rank = new Map(order.map((s, i) => [s.id, i]));
  const other: GroupMode = mode === "season" ? "year" : "season";
  // داخل المحاضرة: نرتّب الأسئلة حسب الدورة (السنة) ونعرضها كعنوان فرعي h5
  const yRank = new Map(listSections(d.rows, "year", yearOrder).map((s, i) => [s.id, i]));
  const yk = (r: any) => (mode === "season" ? (r.year_id == null ? 1e9 : yRank.get(r.year_id) ?? 1e9) : 0);
  // عند الترتيب المجمّع: نضع MCQ أولاً ثم صح/خطأ لمنع تشتيت جداول صح/خطأ وتوفير المساحة
  const tfk = (r: any) => (qOrder === "grouped" ? (isTFQuestion(r) ? 1 : 0) : 0);
  // عند التجميع داخل المجموعة نُبقي الأسئلة المرتبطة بنفس المقالة (passage) متجاورة دائماً
  const pk = (r: any) => (r.passage_id ? String(r.passage_id) : "");

  return d.rows
    .filter((r) => (r[idKey(mode)] == null ? selected.has(-1) : selected.has(r[idKey(mode)])))
    .map((r, i) => ({ r, i, k: r[idKey(mode)] == null ? 1e9 : rank.get(r[idKey(mode)]) ?? 1e9 }))
    .sort((a, b) => {
      if (a.k !== b.k) return a.k - b.k;
      const dy = yk(a.r) - yk(b.r);
      if (dy !== 0) return dy;
      if (qOrder === "grouped") {
        // أسئلة المقالات تبقى معاً حتى لا تتقطع المقالة
        const pa = pk(a.r), pb = pk(b.r);
        if (pa !== pb) {
          if (pa && pb) return pa.localeCompare(pb);
          return pa ? 1 : -1;
        }
        const dtf = tfk(a.r) - tfk(b.r);
        if (dtf !== 0) return dtf;
      }
      return a.i - b.i;
    })
    .map(({ r }) => {
      const p = r.passage_id ? d.passages.get(r.passage_id) : undefined;
      return {
        g: r[nameKey(mode)] ?? "غير مصنّفة",
        sg: mode === "season" ? (r.yearName ?? "بدون دورة") : undefined,
        tag: mode === "season" ? "" : r[nameKey(other)] ?? "",
        q: r.question, o: r.options ?? [], a: r.correctIndex ?? 0,
        type: isTFQuestion(r) ? "tf" : "mcq",
        img: r.image_url, pid: r.passage_id, passage: p?.content ?? null, exp: r.explanation,
      } as PQ;
    });
}
export const UNCLASSIFIED = -1; // معرّف افتراضي لمجموعة "غير مصنّفة"
