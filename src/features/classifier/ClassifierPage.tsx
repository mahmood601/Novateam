import { createMemo, createSignal, For, Show, onSettled, createEffect } from "solid-js";
import { toast } from "solid-sonner";
import { supabase } from "../shared/services/supabase";
import { useUser } from "../shared/context/user";
import { getSelectedGeminiModel, DEFAULT_GEMINI_MODEL } from "../shared/services/gemini";
import { geminiDecisionClassify, type DecisionChoiceOption } from "../shared/services/ai/providers/gemini";
import { AIHttpError } from "../shared/services/ai/types";

type Subject = { id: string; name: string };
type Section = { id: number; name: string; value: string | number; type: string };
type Question = { id: number; question: string; options: string[] | null; season_id: number | null; year_id: number | null };
type Assignment = { q: Question; section_id: number | null; confidence: number; reason: string; confirmed: boolean };
type ClassificationFilter = "all" | "unclassified" | "classified";
type LectureScope = "all" | "selected";
type ReviewFilter = "all" | "matched" | "unmatched";
type ClassifyEngine = "decision-2" | "generative";

const BATCH_SIZE = 20;
const GEMINI_KEY = "gemini_api_key";
const MODEL_KEY = "gemini_model";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "حدث خطأ غير متوقع";
}

async function fetchModels(key: string): Promise<string[]> {
  const models: string[] = [];
  let pageToken = "";
  do {
    const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
    url.searchParams.set("pageSize", "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: { "x-goog-api-key": key } });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || "تعذر جلب نماذج Gemini");
    for (const model of data.models ?? []) {
      const id = String(model.name ?? "").replace(/^models\//, "");
      if (id && model.supportedGenerationMethods?.includes("generateContent")) models.push(id);
    }
    pageToken = data.nextPageToken ?? "";
  } while (pageToken);
  return models.sort();
}

async function classifyBatch(
  key: string,
  model: string,
  questions: Question[],
  sections: Section[],
  context: string,
  isPartialScope: boolean,
) {
  const allowed = sections.map(s => `value:${s.value} | ${s.name}`).join("\n");
  const input = questions.map((q, index) =>
    `[${index}] id:${q.id}\nالسؤال: ${q.question}\nالخيارات: ${(q.options ?? []).filter(Boolean).join(" / ")}`
  ).join("\n\n");

  const scopeInstruction = isPartialScope
    ? `ملاحظة هامة جداً: هذا تصنيف بنطاق جزئي (${sections.length} محاضرة مختارة فقط، وليست كل محاضرات المادة). السياق المرفق يخص هذه المحاضرة/المحاضرات فقط.
- أعد section_value فقط إذا كان السؤال ينتمي بوضوح إلى المحاضرة أو المحاضرات المختارة أعلاه بناءً على عنوانها والسياق المرفق.
- إذا كان السؤال لا ينتمي إليها أو ينتمي لمحاضرة أخرى غير مذكورة في القائمة، فأعد null حتماً ولا تخمّن أقرب محاضرة.`
    : `صنّف كل سؤال إلى section_value من القائمة فقط. استخدم null إن كان خارج نطاق المحاضرات.`;

  const prompt = `أنت مساعد متخصص في تصنيف أسئلة الامتحانات.
المحاضرات المتاحة للتصنيف (استخدم value كما هي حرفياً):
${allowed}
${isPartialScope ? "سياق المحاضرة/المحاضرات المختارة:" : "سياق المادة:"}
${context || "لا يوجد سياق إضافي"}
${scopeInstruction}
أعد JSON array فقط بالشكل: [{"index":0,"section_value":"3","confidence":0.9,"reason":"سبب مختصر"}]
الأسئلة:
${input}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 8192, responseMimeType: "application/json" },
      }),
    },
  );
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || "حدث خطأ من Gemini");
  const raw = payload.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  let parsed: any;
  try { parsed = JSON.parse(raw); }
  catch {
    const last = raw.lastIndexOf("}");
    if (raw.trim().startsWith("[") && last >= 0) {
      try { parsed = JSON.parse(raw.slice(0, last + 1) + "]"); }
      catch { throw new Error("رد Gemini غير مكتمل. قلّل حجم الدفعة وأعد المحاولة."); }
    } else throw new Error("لم يُرجع Gemini بيانات JSON صالحة.");
  }
  if (!Array.isArray(parsed)) throw new Error("تنسيق رد Gemini غير صحيح.");
  const byValue = new Map(sections.map(s => [String(s.value), s.id]));
  return parsed.flatMap((item: any) => {
    const index = Number(item.index);
    if (!Number.isInteger(index) || index < 0 || index >= questions.length) return [];
    const rawValue = item.section_value == null ? null : String(item.section_value);
    return [{
      index,
      section_id: rawValue === null ? null : (byValue.get(rawValue) ?? null),
      confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0)),
      reason: String(item.reason ?? "").slice(0, 120),
    }];
  });
}

async function classifyQuestionWithDecision2(
  key: string,
  question: Question,
  sections: Section[],
  context: string,
  isPartialScope: boolean,
): Promise<{ section_id: number | null; confidence: number; reason: string }> {
  const options: DecisionChoiceOption[] = sections.map((s) => ({
    id: `sec_${s.id}`,
    description: `${s.value}. ${s.name}`,
  }));
  const byOptionId = new Map(sections.map((s) => [`sec_${s.id}`, s.id]));

  if (isPartialScope) {
    options.push({
      id: "outside_scope",
      description: "السؤال لا ينتمي بوضوح لأي من المحاضرات المحددة أعلاه.",
    });
  } else if (options.length < 255) {
    options.push({
      id: "outside_scope",
      description: "السؤال خارج نطاق جميع المحاضرات المذكورة.",
    });
  }

  const optionsText = (question.options ?? []).filter(Boolean).join(" / ");
  const input = [
    `السؤال: ${question.question}`,
    optionsText ? `الخيارات: ${optionsText}` : "",
    context.trim() ? `السياق المرجعي:
${context.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const instructions = isPartialScope
    ? "اختر المحاضرة التي ينتمي إليها هذا السؤال الطبي بدقة بناءً على العنوان والسياق المرفق، أو اختر outside_scope إذا كان لا ينتمي لها."
    : "اختر المحاضرة الأنسب التي ينتمي إليها هذا السؤال الطبي من بين الخيارات المتاحة، أو اختر outside_scope إذا كان خارج النطاق.";

  const res = await geminiDecisionClassify({
    apiKey: key,
    input,
    instructions,
    options,
    model: "gemini-decision-2",
  });

  if (res.choice === "outside_scope") {
    return {
      section_id: null,
      confidence: res.confidence,
      reason: "خارج النطاق (Decision 2)",
    };
  }

  const section_id = byOptionId.get(res.choice) ?? null;
  return {
    section_id,
    confidence: res.confidence,
    reason: section_id !== null ? "Decision 2" : "لم يتطابق",
  };
}

export default function ClassifierPage() {
  const { user } = useUser();
  const [step, setStep] = createSignal<"subjects" | "years" | "context" | "review" | "done">("subjects");
  const [subjects, setSubjects] = createSignal<Subject[]>([]);
  const [subjectId, setSubjectId] = createSignal("");
  const [sections, setSections] = createSignal<Section[]>([]);
  const [unclassifiedId, setUnclassifiedId] = createSignal<number | null>(null);
  const [years, setYears] = createSignal<Section[]>([]);
  const [yearIds, setYearIds] = createSignal<number[]>([]);
  const [questions, setQuestions] = createSignal<Question[]>([]);
  const [classificationFilter, setClassificationFilter] = createSignal<ClassificationFilter>("all");
  const [lectureScope, setLectureScope] = createSignal<LectureScope>("all");
  const [selectedSectionIds, setSelectedSectionIds] = createSignal<number[]>([]);
  const [context, setContext] = createSignal("");
  const [assignments, setAssignments] = createSignal<Assignment[]>([]);
  const [reviewFilter, setReviewFilter] = createSignal<ReviewFilter>("all");
  const [geminiKey] = createSignal(localStorage.getItem(GEMINI_KEY)?.trim() ?? "");
  const [model, setModel] = createSignal(localStorage.getItem(MODEL_KEY) || getSelectedGeminiModel() || DEFAULT_GEMINI_MODEL);
  const [engine, setEngine] = createSignal<ClassifyEngine>("decision-2");
  const [models, setModels] = createSignal<string[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [progress, setProgress] = createSignal({ done: 0, total: 0 });
  const [error, setError] = createSignal("");
  const [confirmSave, setConfirmSave] = createSignal(false);
  const [savedCount, setSavedCount] = createSignal(0);

  const isQuestionUnclassified = (q: Question) =>
    q.season_id === null || (unclassifiedId() !== null && q.season_id === unclassifiedId());

  const selectedSubject = createMemo(() => subjects().find(s => s.id === subjectId()));
  const unclassifiedQuestionsCount = createMemo(() => questions().filter(isQuestionUnclassified).length);
  const classifiedQuestionsCount = createMemo(() => questions().length - unclassifiedQuestionsCount());

  const targetQuestions = createMemo(() => {
    const mode = classificationFilter();
    if (mode === "unclassified") return questions().filter(isQuestionUnclassified);
    if (mode === "classified") return questions().filter(q => !isQuestionUnclassified(q));
    return questions();
  });

  const targetSections = createMemo(() => {
    if (lectureScope() === "all") return sections();
    const chosen = new Set(selectedSectionIds());
    return sections().filter(s => chosen.has(s.id));
  });

  const sectionLabelById = createMemo(() => {
    const map = new Map<number, string>();
    for (const s of sections()) map.set(s.id, `${s.value}. ${s.name}`);
    if (unclassifiedId() !== null) map.set(unclassifiedId()!, "غير مصنف (خارج المقرر)");
    return map;
  });

  const currentSectionLabel = (q: Question) => {
    if (q.season_id === null) return "غير مصنّف";
    return sectionLabelById().get(q.season_id) ?? "غير محدد";
  };

  const confirmedCount = createMemo(() => assignments().filter(a => a.confirmed && a.section_id !== null && a.section_id !== unclassifiedId()).length);
  const matchedCount = createMemo(() => assignments().filter(a => a.section_id !== null && a.section_id !== unclassifiedId()).length);
  const nullCount = createMemo(() => assignments().filter(a => a.section_id === null).length);

  const visibleAssignments = createMemo(() => {
    const filter = reviewFilter();
    if (filter === "matched") return assignments().filter(a => a.section_id !== null && a.section_id !== unclassifiedId());
    if (filter === "unmatched") return assignments().filter(a => a.section_id === null || a.section_id === unclassifiedId());
    return assignments();
  });

  const toggleSectionId = (id: number) => {
    setSelectedSectionIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const resetAll = () => {
    setStep("subjects");
    setSubjectId("");
    setAssignments([]);
    setQuestions([]);
    setContext("");
    setYearIds([]);
    setClassificationFilter("all");
    setLectureScope("all");
    setSelectedSectionIds([]);
    setReviewFilter("all");
  };

  const loadSubjects = async () => {
    setBusy(true); setError("");
    try {
      const { data, error } = await supabase.from("subjects").select("id,name").order("name");
      if (error) throw error;
      setSubjects(data ?? []);
      if (!data?.length) setError("لا توجد مواد متاحة.");
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const loadSubject = async () => {
    if (!subjectId()) return setError("اختر مادة أولاً");
    setBusy(true); setError("");
    try {
      const [{ data: sec, error: secError }, { data: yrs, error: yearError }] = await Promise.all([
        supabase.from("sections").select("id,name,value,type").eq("subject_id", subjectId()).eq("type", "season").order("value"),
        supabase.from("sections").select("id,name,value,type").eq("subject_id", subjectId()).eq("type", "year").order("value"),
      ]);
      if (secError) throw secError;
      if (yearError) throw yearError;
      const allSections = (sec ?? []) as Section[];
      if (!allSections.length) throw new Error("لا توجد محاضرات لهذه المادة.");
      const unclassified = allSections.find(s => String(s.value).toLowerCase() === "nan" || s.name === "غير مصنف" || s.name === "nan");
      setUnclassifiedId(unclassified?.id ?? null);
      setSections(allSections.filter(s => s.id !== unclassified?.id));
      setSelectedSectionIds([]);
      setLectureScope("all");
      setClassificationFilter("all");
      setYears((yrs ?? []) as Section[]);
      if (yrs?.length) {
        setYearIds([]);
        setStep("years");
      } else {
        await loadQuestions(null);
        setStep("context");
      }
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const loadQuestions = async (selectedYears: number[] | null) => {
    let query = supabase.from("questions")
      .select("id,question,options,season_id,year_id")
      .eq("subject_id", subjectId())
      .order("created_at")
      .limit(5000);
    if (selectedYears?.length) query = query.in("year_id", selectedYears);
    const { data, error } = await query;
    if (error) throw error;
    setQuestions((data ?? []) as Question[]);
    if (!data?.length) throw new Error("لا توجد أسئلة ضمن الاختيار المحدد.");
  };

  const startClassification = async () => {
    const key = geminiKey();
    if (!key) return setError("أضف مفتاح Gemini في صفحة الإعدادات أولاً.");
    if (engine() === "generative" && !model().trim()) return setError("اختر نموذج Gemini.");
    const qList = targetQuestions();
    if (!qList.length) return setError("لا توجد أسئلة مطابقة لخيار التصفية المحدد.");
    const sList = targetSections();
    const isPartialScope = lectureScope() === "selected";
    if (isPartialScope && !sList.length) return setError("اختر محاضرة واحدة على الأقل لنطاق السياق والتصنيف.");

    setBusy(true); setError(""); setProgress({ done: 0, total: qList.length });
    const result: Assignment[] = [];
    try {
      if (engine() === "decision-2") {
        // Decision 2: تقليل التوازي تلقائياً عند وجود سياق كبير لتفادي تجاوز 50K TPM، مع إعادة محاولة 429 وعدم إسقاط الدفعة كاملة.
        const contextLen = context().trim().length;
        const DECISION_CONCURRENCY = contextLen > 4000 ? 1 : 2;
        const CHUNK_DELAY_MS = contextLen > 4000 ? 500 : 250;
        let doneCount = 0;
        let fatalError: unknown = null;
        let transientFailures = 0;

        for (let offset = 0; offset < qList.length; offset += DECISION_CONCURRENCY) {
          const chunk = qList.slice(offset, offset + DECISION_CONCURRENCY);
          const outcomes = await Promise.all(
            chunk.map(async (q): Promise<Assignment> => {
              try {
                const r = await classifyQuestionWithDecision2(key, q, sList, context(), isPartialScope);
                return { q, section_id: r.section_id, confidence: r.confidence, reason: r.reason, confirmed: false };
              } catch (err) {
                if (err instanceof AIHttpError && (err.status === 401 || err.status === 403 || err.status === 404)) {
                  fatalError = err;
                }
                transientFailures += 1;
                return {
                  q,
                  section_id: null,
                  confidence: 0,
                  reason: `فشل: ${errorMessage(err).slice(0, 80)}`,
                  confirmed: false,
                };
              } finally {
                doneCount += 1;
                setProgress({ done: doneCount, total: qList.length });
              }
            }),
          );
          if (fatalError) throw fatalError;
          result.push(...outcomes);
          if (offset + DECISION_CONCURRENCY < qList.length && CHUNK_DELAY_MS > 0) {
            await new Promise((resolve) => setTimeout(resolve, CHUNK_DELAY_MS));
          }
        }
        if (transientFailures > 0) {
          setError(`اكتمل التصنيف مع فشل ${transientFailures} سؤال (تظهر في المراجعة للمراجعة اليدوية أو إعادة المحاولة).`);
        }
      } else {
        for (let offset = 0; offset < qList.length; offset += BATCH_SIZE) {
          const batch = qList.slice(offset, offset + BATCH_SIZE);
          let response = await classifyBatch(key, model(), batch, sList, context(), isPartialScope);
          const covered = new Set(response.map(r => r.index));
          const missing = batch.map((_, i) => i).filter(i => !covered.has(i));
          if (missing.length) {
            try {
              const retry = await classifyBatch(key, model(), missing.map(i => batch[i]), sList, context(), isPartialScope);
              const mapped = retry.map(r => ({ ...r, index: missing[r.index] }));
              response = [...response, ...mapped];
            } catch {
              // Keep every question visible for manual review even if Gemini truncates/fails on retry.
            }
          }
          const byIndex = new Map(response.map(r => [r.index, r]));
          batch.forEach((q, i) => {
            const r = byIndex.get(i);
            result.push({ q, section_id: r?.section_id ?? null, confidence: r?.confidence ?? 0, reason: r?.reason ?? "لم يصل تصنيف", confirmed: false });
          });
          setProgress({ done: Math.min(offset + batch.length, qList.length), total: qList.length });
        }
      }
      setAssignments(result);
      setReviewFilter(isPartialScope ? "matched" : "all");
      setStep("review");
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const updateAssignmentById = (questionId: number, field: "section_id" | "confirmed", value: number | null | boolean) => {
    setAssignments(prev => prev.map(a => {
      if (a.q.id !== questionId) return a;
      if (field === "section_id") return { ...a, section_id: value as number | null, confirmed: false };
      return { ...a, confirmed: value as boolean };
    }));
  };

  const saveAssignments = async () => {
    setConfirmSave(false); setBusy(true); setError("");
    let count = 0;
    const toSave = assignments().filter(a => a.confirmed && a.section_id !== null && a.section_id !== unclassifiedId());
    try {
      // Small bounded concurrency; each row remains independently attributable on failure.
      for (let i = 0; i < toSave.length; i += 10) {
        const batch = toSave.slice(i, i + 10);
        const outcomes = await Promise.all(batch.map(async a => {
          const { error } = await supabase.from("questions").update({ season_id: a.section_id }).eq("id", a.q.id);
          return { id: a.q.id, error };
        }));
        const failed = outcomes.filter(x => x.error);
        count += outcomes.length - failed.length;
        if (failed.length) throw new Error(`تعذّر تحديث ${failed.length} سؤال (أول معرّف: ${failed[0].id}). تم حفظ ${count} سؤال قبل التوقف.`);
      }
      setSavedCount(count);
      setStep("done");
      toast.success(`تم حفظ ${count} سؤال`);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  onSettled(() => { void loadSubjects(); });
  // User identity is deliberately consumed so this route shares the existing authenticated session.

  createEffect(error, (message) => {
    if (message) toast.error(message);
  });

  return (
    <main class="min-h-dvh bg-darker-light-1 px-4 pt-8 pb-20 dark:bg-main-dark" dir="rtl">
      <div class="mx-auto max-w-5xl">
        <header class="mb-4 mt-14">
          <h1 class="text-2xl font-bold">🧠 مصنّف الأسئلة</h1>
          <p class="mt-1 text-sm text-ink-muted-light dark:text-ink-muted-dark">تصنيف الأسئلة حسب المحاضرات باستخدام Gemini</p>
          <p class="mt-1 text-xs text-ink-muted-light">الحساب: {user()?.email}</p>
        </header>

        <section class="rounded-2xl bg-surface-light p-5 shadow-sm dark:bg-surface-dark">
          <Show when={error()}>
            <div role="alert" class="mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200">
              {error()}
            </div>
          </Show>
          <Show when={step() === "subjects"}>
            <h2 class="mb-4 text-lg font-bold">اختر المادة</h2>
            <div class="grid max-h-[40dvh] gap-2 overflow-y-scroll sm:grid-cols-2 lg:grid-cols-3">
              <For each={subjects()}>{s =>
                <button class={`rounded-xl border p-3 text-right ${subjectId() === s.id ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`} onClick={() => setSubjectId(s.id)}>{s.name}</button>
              }</For>
            </div>
            <button class="bg-main mt-5 rounded-full px-5 py-2 text-white disabled:opacity-50" disabled={busy() || !subjectId()} onClick={loadSubject}>{busy() ? "جارٍ التحميل..." : "تحميل المادة ←"}</button>
          </Show>

          <Show when={step() === "years"}>
            <h2 class="mb-2 text-lg font-bold">اختر الدورات المطلوب تحميل أسئلتها</h2>
            <p class="mb-4 text-sm text-ink-muted-light dark:text-ink-muted-dark">يمكنك في الخطوة التالية اختيار تصنيف الأسئلة غير المصنّفة فقط، أو المصنّفة، أو الكل.</p>
            <div class="max-h-[30dvh] space-y-2 overflow-y-scroll">
              <For each={years()}>{y =>
                <label class="flex cursor-pointer items-center gap-3 rounded-xl border border-line-light p-3 dark:border-line-dark">
                  <input type="checkbox" checked={yearIds().includes(y.id)} onChange={e => setYearIds(prev => e.currentTarget.checked ? [...prev, y.id] : prev.filter(id => id !== y.id))} />
                  {y.name}
                </label>
              }</For>
            </div>
            <div class="mt-5 flex gap-2">
              <button class="rounded-full border px-4 py-2" onClick={() => setStep("subjects")}>رجوع</button>
              <button class="bg-main rounded-full px-5 py-2 text-white disabled:opacity-50" disabled={busy() || !yearIds().length} onClick={async () => { setBusy(true); setError(""); try { await loadQuestions(yearIds()); setStep("context"); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }}>{busy() ? "جارٍ التحميل..." : `متابعة (${yearIds().length})`}</button>
            </div>
          </Show>

          <Show when={step() === "context"}>
            <h2 class="mb-2 text-lg font-bold">إعداد نطاق التصنيف والسياق</h2>
            <p class="mb-4 text-xs text-ink-muted-light dark:text-ink-muted-dark">
              المادة: {selectedSubject()?.name} · {sections().length} محاضرة متاحة · {questions().length} سؤال محمّل
            </p>

            {/* 1. Question classification filter */}
            <div class="mb-5">
              <p class="mb-2 text-sm font-semibold">1. الأسئلة المطلوب تصنيفها</p>
              <div class="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${classificationFilter() === "all" ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setClassificationFilter("all")}
                >
                  <div>الكل</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">{questions().length} سؤال</div>
                </button>
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${classificationFilter() === "unclassified" ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setClassificationFilter("unclassified")}
                >
                  <div>غير المصنّفة فقط</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">{unclassifiedQuestionsCount()} سؤال</div>
                </button>
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${classificationFilter() === "classified" ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setClassificationFilter("classified")}
                >
                  <div>المصنّفة فقط</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">{classifiedQuestionsCount()} سؤال</div>
                </button>
              </div>
              <Show when={classificationFilter() === "classified"}>
                <p class="mt-2 text-xs text-amber-700 dark:text-amber-400">سيُعاد فحص الأسئلة المصنّفة مسبقاً؛ لن تتغير أي قيمة إلا بعد تأكيدك وحفظك.</p>
              </Show>
            </div>

            {/* 2. Lecture scope for context */}
            <div class="mb-5">
              <p class="mb-2 text-sm font-semibold">2. نطاق المحاضرات المرتبط بالسياق</p>
              <div class="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${lectureScope() === "all" ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setLectureScope("all")}
                >
                  <div class="font-semibold">كل المحاضرات ({sections().length})</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">إرسال سياق عام لكامل المادة وتصنيف كل سؤال على جميع المحاضرات.</div>
                </button>
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${lectureScope() === "selected" ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setLectureScope("selected")}
                >
                  <div class="font-semibold">محاضرة أو محاضرات محددة</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">إرسال سياق محاضرة واحدة (أو أكثر)؛ تُصنَّف الأسئلة المطابقة فقط ويُترك الباقي غير محدد.</div>
                </button>
              </div>

              <Show when={lectureScope() === "selected"}>
                <div class="mt-3 rounded-xl border border-line-light p-3 dark:border-line-dark">
                  <div class="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class="font-medium">اختر المحاضرات ({selectedSectionIds().length} محددة):</span>
                    <div class="flex gap-2">
                      <button
                        type="button"
                        class="rounded-full border border-line-light px-2.5 py-1 dark:border-line-dark"
                        onClick={() => setSelectedSectionIds(sections().map(s => s.id))}
                      >
                        تحديد الكل
                      </button>
                      <button
                        type="button"
                        class="rounded-full border border-line-light px-2.5 py-1 dark:border-line-dark"
                        onClick={() => setSelectedSectionIds([])}
                      >
                        مسح التحديد
                      </button>
                    </div>
                  </div>
                  <div class="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                    <For each={sections()}>{s =>
                      <label class={`flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm ${selectedSectionIds().includes(s.id) ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}>
                        <input
                          type="checkbox"
                          checked={selectedSectionIds().includes(s.id)}
                          onChange={() => toggleSectionId(s.id)}
                        />
                        <span class="truncate">{s.value}. {s.name}</span>
                      </label>
                    }</For>
                  </div>
                </div>
              </Show>
            </div>

            {/* 2.5. Classification engine selector */}
            <div class="mb-5">
              <p class="mb-2 text-sm font-semibold">محرّك التصنيف</p>
              <div class="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${engine() === "decision-2" ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setEngine("decision-2")}
                >
                  <div class="font-semibold">⚡ Gemini Decision 2 (موصى به)</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">أسرع وأدق بالاحتمالات · صفر رموز إخراج · 10K طلب مجاني/يوم.</div>
                </button>
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${engine() === "generative" ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setEngine("generative")}
                >
                  <div class="font-semibold">💬 نموذج المحادثة ({model()})</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">تصنيف بدفعات عبر النموذج المختار في الإعدادات مع سبب نصي.</div>
                </button>
              </div>
            </div>

            {/* 3. Context textarea */}
            <div>
              <p class="mb-1 text-sm font-semibold">
                {lectureScope() === "selected" ? "3. سياق المحاضرة / المحاضرات المحددة" : "3. سياق المادة"}
              </p>
              <p class="mb-2 text-xs text-ink-muted-light dark:text-ink-muted-dark">
                {lectureScope() === "selected"
                  ? "الصق ملخص المحاضرة المحددة (أو المحاضرات المختارة) من NotebookLM لتحسين دقة المطابقة. الأسئلة غير التابعة لها ستُترك غير محددة."
                  : "الصق ملخص المحاضرات من NotebookLM لتحسين دقة التصنيف."}
              </p>
              <textarea
                class="min-h-48 w-full rounded-xl border border-line-light bg-transparent p-3 dark:border-line-dark"
                value={context()}
                onInput={e => setContext(e.currentTarget.value)}
                placeholder={lectureScope() === "selected" ? "الصق خلاصة المحاضرة المحددة هنا..." : "الصق خلاصة NotebookLM هنا..."}
              />
            </div>

            <div class="mt-4 flex flex-wrap gap-2">
              <button class="rounded-full border px-4 py-2" onClick={() => setStep(years().length ? "years" : "subjects")}>رجوع</button>
              <button
                class="bg-main rounded-full px-5 py-2 text-white disabled:opacity-50"
                disabled={busy() || targetQuestions().length === 0 || (lectureScope() === "selected" && targetSections().length === 0)}
                onClick={startClassification}
              >
                {busy() ? `جارٍ التصنيف ${progress().done}/${progress().total}` : `بدء التصنيف (${targetQuestions().length})`}
              </button>
            </div>
            <Show when={busy()}>
              <progress class="mt-4 w-full" max={progress().total} value={progress().done} />
            </Show>
          </Show>

          <Show when={step() === "review"}>
            <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 class="text-lg font-bold">مراجعة التصنيف ({assignments().length})</h2>
              <div class="text-sm">مؤكد: {confirmedCount()} · مطابق: {matchedCount()} · غير محدد: {nullCount()}</div>
            </div>
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap gap-2">
                <button class="rounded-full border px-3 py-1.5 text-sm" onClick={() => setAssignments(prev => prev.map(a => ({ ...a, confirmed: a.section_id !== null && a.section_id !== unclassifiedId() })))}>تأكيد كل المطابقة</button>
                <button class="rounded-full border px-3 py-1.5 text-sm" onClick={() => setAssignments(prev => prev.map(a => ({ ...a, confirmed: false })))}>إلغاء التأكيد</button>
                <button class="rounded-full border px-3 py-1.5 text-sm" onClick={() => setStep("context")}>إعادة التصنيف</button>
              </div>
              <div class="flex flex-wrap gap-1.5 text-xs">
                <button
                  type="button"
                  class={`rounded-full border px-3 py-1 ${reviewFilter() === "all" ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setReviewFilter("all")}
                >
                  الكل ({assignments().length})
                </button>
                <button
                  type="button"
                  class={`rounded-full border px-3 py-1 ${reviewFilter() === "matched" ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setReviewFilter("matched")}
                >
                  المطابقة ({matchedCount()})
                </button>
                <button
                  type="button"
                  class={`rounded-full border px-3 py-1 ${reviewFilter() === "unmatched" ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setReviewFilter("unmatched")}
                >
                  غير المحددة ({assignments().length - matchedCount()})
                </button>
              </div>
            </div>
            <div class="max-h-[60vh] space-y-3 overflow-y-auto">
              <Show when={visibleAssignments().length === 0}>
                <p class="py-6 text-center text-sm text-ink-muted-light dark:text-ink-muted-dark">لا توجد أسئلة ضمن هذا الفلتر.</p>
              </Show>
              <For each={visibleAssignments()}>{a =>
                <article class="rounded-xl border border-line-light p-3 dark:border-line-dark">
                  <div class="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class={`rounded-full px-2 py-0.5 ${isQuestionUnclassified(a.q) ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-main/10 text-ink-muted-light dark:text-ink-muted-dark"}`}>
                      الحالي: {currentSectionLabel(a.q)}
                    </span>
                  </div>
                  <p class="mb-3 text-sm leading-7">{a.q.question}</p>
                  <div class="flex flex-wrap items-center gap-3">
                    <select
                      class="min-w-56 flex-1 rounded-lg border border-line-light bg-transparent p-2 text-sm dark:border-line-dark"
                      value={a.section_id ?? ""}
                      onChange={e => updateAssignmentById(a.q.id, "section_id", e.currentTarget.value ? Number(e.currentTarget.value) : null)}
                    >
                      <option value="">— غير محدد —</option>
                      <For each={sections()}>{s => <option value={s.id}>{s.value}. {s.name}</option>}</For>
                      <Show when={unclassifiedId() !== null}><option value={unclassifiedId()!}>غير مصنف (خارج المقرر)</option></Show>
                    </select>
                    <span class="text-xs tabular-nums">{Math.round(a.confidence * 100)}% · {a.reason}</span>
                    <label class="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={a.confirmed}
                        disabled={a.section_id === null || a.section_id === unclassifiedId()}
                        onChange={e => updateAssignmentById(a.q.id, "confirmed", e.currentTarget.checked)}
                      />
                      تأكيد
                    </label>
                  </div>
                </article>
              }</For>
            </div>
            <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span class="text-sm">سيتم حفظ {confirmedCount()} سؤال فقط.</span>
              <button class="rounded-full bg-red-600 px-5 py-2 text-white disabled:opacity-50" disabled={busy() || confirmedCount() === 0} onClick={() => setConfirmSave(true)}>حفظ المؤكد</button>
            </div>
          </Show>

          <Show when={step() === "done"}>
            <div class="py-8 text-center">
              <div class="mb-3 text-4xl">✅</div>
              <h2 class="text-xl font-bold">تم الحفظ بنجاح</h2>
              <p class="mt-2 text-sm">تم تحديث {savedCount()} سؤال.</p>
              <button class="bg-main mt-5 rounded-full px-5 py-2 text-white" onClick={resetAll}>تصنيف مادة أخرى</button>
            </div>
          </Show>
        </section>
      </div>

      <Show when={confirmSave()}>
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-modal="true" class="w-full max-w-md rounded-2xl bg-surface-light p-6 dark:bg-surface-dark">
            <h2 class="text-lg font-bold">تأكيد الحفظ</h2>
            <p class="my-4 text-sm leading-7">سيتم تحديث {confirmedCount()} سؤال في قاعدة البيانات. {nullCount()} سؤال غير محدد لن يُحفظ. هذا الإجراء يغيّر بيانات الأسئلة مباشرة.</p>
            <div class="flex gap-2">
              <button class="flex-1 rounded-full border px-4 py-2" onClick={() => setConfirmSave(false)}>إلغاء</button>
              <button class="flex-1 rounded-full bg-red-600 px-4 py-2 text-white disabled:opacity-50" disabled={busy()} onClick={saveAssignments}>تأكيد الحفظ</button>
            </div>
          </div>
        </div>
      </Show>
    </main>
  );
}
