import { createMemo, createSignal, For, Show, onSettled, createEffect } from "solid-js";
import { toast } from "solid-sonner";
import { supabase } from "../shared/services/supabase";
import { useUser } from "../shared/context/user";
import { getSelectedGeminiModel, DEFAULT_GEMINI_MODEL } from "../shared/services/gemini";
import { geminiDecisionClassify, type DecisionChoiceOption } from "../shared/services/ai/providers/gemini";
import { AIHttpError } from "../shared/services/ai/types";

type Subject = { id: string; name: string };
type Section = { id: number; name: string; value: string | number; type: string };
type Question = {
  id: number;
  question: string;
  options: string[] | null;
  season_id: number | null;
  year_id: number | null;
  correct_index: number | null;
  explanation: string | null;
};
type Assignment = {
  q: Question;
  section_id: number | null;
  confidence: number;
  reason: string;
  explanation: string;
  confirmed: boolean;
};
type ClassificationFilter = "all" | "unclassified" | "classified" | "by_section";
type LectureScope = "all" | "selected";
type ReviewFilter = "all" | "matched" | "unmatched";
type ClassifyEngine = "decision-2" | "generative" | "manual";

const GEMINI_KEY = "gemini_api_key";
const MODEL_KEY = "gemini_model";
const API_BATCH_OPTIONS = [20, 40, 60, 100, 150];
const MANUAL_BATCH_OPTIONS = [50, 100, 150, 200, 300];

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "حدث خطأ غير متوقع";
}

function formatQuestionForPrompt(q: Question, includeExplanation: boolean, label: string) {
  const opts = (q.options ?? []).filter(Boolean);
  const optionsText = opts.map((opt, idx) => `${idx}: ${opt}`).join(" | ");
  const parts = [label, `السؤال: ${q.question}`];
  if (optionsText) parts.push(`الخيارات: ${optionsText}`);
  if (includeExplanation && q.correct_index !== null && q.correct_index !== undefined) {
    const correctText = opts[q.correct_index];
    parts.push(correctText ? `الإجابة الصحيحة: [${q.correct_index}] ${correctText}` : `رقم الإجابة الصحيحة: ${q.correct_index}`);
  }
  return parts.join("\n");
}

function extractJsonArray(raw: string): any[] {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("الصق رد JSON أولاً.");

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const tryParse = (text: string): any => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(candidate);
  if (Array.isArray(parsed)) return parsed;

  const start = candidate.indexOf("[");
  if (start >= 0) {
    const sliced = candidate.slice(start);
    parsed = tryParse(sliced);
    if (Array.isArray(parsed)) return parsed;

    const end = sliced.lastIndexOf("]");
    if (end > 0) {
      parsed = tryParse(sliced.slice(0, end + 1));
      if (Array.isArray(parsed)) return parsed;
    }

    const lastObj = sliced.lastIndexOf("}");
    if (lastObj > 0) {
      parsed = tryParse(sliced.slice(0, lastObj + 1) + "]");
      if (Array.isArray(parsed)) return parsed;
    }
  }

  throw new Error("تعذّر قراءة JSON صالح من النص. تأكد من نسخ مصفوفة JSON الكاملة ([ ... ]).");
}

function buildManualPrompt(
  questions: Question[],
  sections: Section[],
  context: string,
  isPartialScope: boolean,
  includeExplanation: boolean,
): string {
  const allowed = sections.map(s => `value:${s.value} | ${s.name}`).join("\n");
  const input = questions
    .map(q => formatQuestionForPrompt(q, includeExplanation, `id:${q.id}`))
    .join("\n\n");

  const scopeInstruction = isPartialScope
    ? `ملاحظة هامة جداً: هذا تصنيف بنطاق جزئي (${sections.length} محاضرة مختارة فقط، وليست كل محاضرات المادة). السياق المرفق يخص هذه المحاضرة/المحاضرات فقط.
- أعد section_value فقط إذا كان السؤال ينتمي بوضوح إلى المحاضرة أو المحاضرات المختارة أعلاه بناءً على عنوانها والسياق المرفق.
- إذا كان السؤال لا ينتمي إليها أو ينتمي لمحاضرة أخرى غير مذكورة في القائمة، فأعد null حتماً ولا تخمّن أقرب محاضرة.`
    : `صنّف كل سؤال إلى section_value من القائمة فقط. استخدم null إن كان خارج نطاق المحاضرات.`;

  const explanationInstruction = includeExplanation
    ? `\n- أضف حقل "explanation" يتضمن شرحاً علمياً بسيطاً ومختصراً (سطر أو سطرين) يوضّح سبب صحة الإجابة الصحيحة.`
    : "";

  const exampleShape = includeExplanation
    ? `[{"id":123,"section_value":"3","confidence":0.95,"reason":"سبب مختصر","explanation":"شرح بسيط ومختصر لسبب صحة الإجابة"}]`
    : `[{"id":123,"section_value":"3","confidence":0.95,"reason":"سبب مختصر"}]`;

  return `أنت مساعد متخصص في تصنيف أسئلة الامتحانات.
المحاضرات المتاحة للتصنيف (استخدم value كما هي حرفياً):
${allowed}
${isPartialScope ? "سياق المحاضرة/المحاضرات المختارة:" : "سياق المادة:"}
${context.trim() || "لا يوجد سياق إضافي"}
${scopeInstruction}${explanationInstruction}
قواعد الإخراج الصارمة:
- أعد JSON array فقط بدون أي نص تمهيدي أو ختامي أو تعليقات.
- حافظ على قيمة "id" كما وردت حرفياً لكل سؤال.
- التنسيق المطلوب:
${exampleShape}

الأسئلة (${questions.length}):
${input}`;
}

async function classifyBatch(
  key: string,
  model: string,
  questions: Question[],
  sections: Section[],
  context: string,
  isPartialScope: boolean,
  includeExplanation: boolean,
) {
  const allowed = sections.map(s => `value:${s.value} | ${s.name}`).join("\n");
  const input = questions
    .map((q, index) => formatQuestionForPrompt(q, includeExplanation, `[${index}] id:${q.id}`))
    .join("\n\n");

  const scopeInstruction = isPartialScope
    ? `ملاحظة هامة جداً: هذا تصنيف بنطاق جزئي (${sections.length} محاضرة مختارة فقط، وليست كل محاضرات المادة). السياق المرفق يخص هذه المحاضرة/المحاضرات فقط.
- أعد section_value فقط إذا كان السؤال ينتمي بوضوح إلى المحاضرة أو المحاضرات المختارة أعلاه بناءً على عنوانها والسياق المرفق.
- إذا كان السؤال لا ينتمي إليها أو ينتمي لمحاضرة أخرى غير مذكورة في القائمة، فأعد null حتماً ولا تخمّن أقرب محاضرة.`
    : `صنّف كل سؤال إلى section_value من القائمة فقط. استخدم null إن كان خارج نطاق المحاضرات.`;

  const explanationInstruction = includeExplanation
    ? `\nأضف حقل "explanation" يحتوي على شرح علمي بسيط ومختصر (سطر أو سطرين) يوضّح سبب صحة الإجابة الصحيحة.`
    : "";

  const jsonShape = includeExplanation
    ? `[{"index":0,"section_value":"3","confidence":0.9,"reason":"سبب مختصر","explanation":"شرح مختصر لسبب صحة الإجابة"}]`
    : `[{"index":0,"section_value":"3","confidence":0.9,"reason":"سبب مختصر"}]`;

  const prompt = `أنت مساعد متخصص في تصنيف أسئلة الامتحانات.
المحاضرات المتاحة للتصنيف (استخدم value كما هي حرفياً):
${allowed}
${isPartialScope ? "سياق المحاضرة/المحاضرات المختارة:" : "سياق المادة:"}
${context || "لا يوجد سياق إضافي"}
${scopeInstruction}${explanationInstruction}
أعد JSON array فقط بالشكل: ${jsonShape}
الأسئلة:
${input}`;

  const maxOutputTokens = includeExplanation || questions.length > 40 ? 16384 : 8192;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens, responseMimeType: "application/json" },
      }),
    },
  );
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || "حدث خطأ من Gemini");
  const raw = payload.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  let parsed: any[];
  try {
    parsed = extractJsonArray(raw);
  } catch {
    throw new Error("رد Gemini غير مكتمل أو ليس JSON صالحاً. قلّل حجم الدفعة وأعد المحاولة.");
  }
  const byValue = new Map(sections.map(s => [String(s.value), s.id]));
  const indexById = new Map(questions.map((q, i) => [String(q.id), i]));
  return parsed.flatMap((item: any) => {
    let index = Number(item.index);
    if (!Number.isInteger(index) || index < 0 || index >= questions.length) {
      const mapped = item.id !== undefined && item.id !== null ? indexById.get(String(item.id)) : undefined;
      if (mapped === undefined) return [];
      index = mapped;
    }
    const rawValue = item.section_value == null ? null : String(item.section_value);
    return [{
      index,
      section_id: rawValue === null ? null : (byValue.get(rawValue) ?? null),
      confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0)),
      reason: String(item.reason ?? "").slice(0, 120),
      explanation: includeExplanation ? String(item.explanation ?? "").trim() : "",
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
    context.trim() ? `السياق المرجعي:\n${context.trim()}` : "",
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
  const [sourceSectionIds, setSourceSectionIds] = createSignal<number[]>([]);
  const [lectureScope, setLectureScope] = createSignal<LectureScope>("all");
  const [selectedSectionIds, setSelectedSectionIds] = createSignal<number[]>([]);
  const [context, setContext] = createSignal("");
  const [assignments, setAssignments] = createSignal<Assignment[]>([]);
  const [reviewFilter, setReviewFilter] = createSignal<ReviewFilter>("all");
  const [geminiKey] = createSignal(localStorage.getItem(GEMINI_KEY)?.trim() ?? "");
  const [model] = createSignal(localStorage.getItem(MODEL_KEY) || getSelectedGeminiModel() || DEFAULT_GEMINI_MODEL);
  const [engine, setEngine] = createSignal<ClassifyEngine>("decision-2");
  const [apiBatchSize, setApiBatchSize] = createSignal(40);
  const [manualBatchSize, setManualBatchSize] = createSignal(100);
  const [includeExplanation, setIncludeExplanation] = createSignal(false);
  const [overwriteExistingExplanation, setOverwriteExistingExplanation] = createSignal(false);
  const [manualImportText, setManualImportText] = createSignal("");
  const [copiedBatch, setCopiedBatch] = createSignal<number | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [progress, setProgress] = createSignal({ done: 0, total: 0 });
  const [error, setError] = createSignal("");
  const [confirmSave, setConfirmSave] = createSignal(false);
  const [savedCount, setSavedCount] = createSignal(0);
  const [savedExplanationsCount, setSavedExplanationsCount] = createSignal(0);

  const isQuestionUnclassified = (q: Question) =>
    q.season_id === null || (unclassifiedId() !== null && q.season_id === unclassifiedId());

  const selectedSubject = createMemo(() => subjects().find(s => s.id === subjectId()));
  const unclassifiedQuestionsCount = createMemo(() => questions().filter(isQuestionUnclassified).length);
  const classifiedQuestionsCount = createMemo(() => questions().length - unclassifiedQuestionsCount());

  const questionCountBySection = createMemo(() => {
    const counts = new Map<number, number>();
    for (const q of questions()) {
      if (q.season_id !== null) counts.set(q.season_id, (counts.get(q.season_id) ?? 0) + 1);
    }
    return counts;
  });

  const selectedSourceQuestionsCount = createMemo(() => {
    const chosen = new Set(sourceSectionIds());
    if (!chosen.size) return 0;
    return questions().filter(q => q.season_id !== null && chosen.has(q.season_id)).length;
  });

  const targetQuestions = createMemo(() => {
    const mode = classificationFilter();
    if (mode === "unclassified") return questions().filter(isQuestionUnclassified);
    if (mode === "classified") return questions().filter(q => !isQuestionUnclassified(q));
    if (mode === "by_section") {
      const chosen = new Set(sourceSectionIds());
      if (!chosen.size) return [];
      return questions().filter(q => q.season_id !== null && chosen.has(q.season_id));
    }
    return questions();
  });

  const targetSections = createMemo(() => {
    if (lectureScope() === "all") return sections();
    const chosen = new Set(selectedSectionIds());
    return sections().filter(s => chosen.has(s.id));
  });

  const manualBatches = createMemo(() => {
    const size = Math.max(10, manualBatchSize());
    const list = targetQuestions();
    const chunks: Question[][] = [];
    for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
    return chunks;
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

  const shouldWriteExplanation = (a: Assignment) => {
    if (!includeExplanation()) return false;
    const text = a.explanation.trim();
    if (!text) return false;
    if (overwriteExistingExplanation()) return true;
    return !a.q.explanation?.trim();
  };

  const confirmedCount = createMemo(() => assignments().filter(a => a.confirmed && a.section_id !== null && a.section_id !== unclassifiedId()).length);
  const confirmedExplanationsCount = createMemo(() =>
    assignments().filter(a => a.confirmed && a.section_id !== null && a.section_id !== unclassifiedId() && shouldWriteExplanation(a)).length
  );
  const matchedCount = createMemo(() => assignments().filter(a => a.section_id !== null && a.section_id !== unclassifiedId()).length);
  const nullCount = createMemo(() => assignments().filter(a => a.section_id === null).length);
  const hasAnySuggestedExplanation = createMemo(() => assignments().some(a => a.explanation.trim().length > 0));

  const visibleAssignments = createMemo(() => {
    const filter = reviewFilter();
    if (filter === "matched") return assignments().filter(a => a.section_id !== null && a.section_id !== unclassifiedId());
    if (filter === "unmatched") return assignments().filter(a => a.section_id === null || a.section_id === unclassifiedId());
    return assignments();
  });

  const toggleSourceSectionId = (id: number) => {
    setSourceSectionIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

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
    setSourceSectionIds([]);
    setLectureScope("all");
    setSelectedSectionIds([]);
    setReviewFilter("all");
    setManualImportText("");
    setCopiedBatch(null);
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
      setSourceSectionIds([]);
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
      .select("id,question,options,season_id,year_id,correct_index,explanation")
      .eq("subject_id", subjectId())
      .order("created_at")
      .limit(5000);
    if (selectedYears?.length) query = query.in("year_id", selectedYears);
    const { data, error } = await query;
    if (error) throw error;
    setQuestions((data ?? []) as Question[]);
    if (!data?.length) throw new Error("لا توجد أسئلة ضمن الاختيار المحدد.");
  };

  const copyManualPrompt = async (batchIndex: number) => {
    const sList = targetSections();
    const isPartialScope = lectureScope() === "selected";
    if (isPartialScope && !sList.length) return setError("اختر محاضرة واحدة على الأقل لنطاق السياق والتصنيف.");
    const batch = manualBatches()[batchIndex];
    if (!batch?.length) return;
    const promptText = buildManualPrompt(batch, sList, context(), isPartialScope, includeExplanation());
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedBatch(batchIndex);
      toast.success(`تم نسخ برومبت الدفعة ${batchIndex + 1} (${batch.length} سؤال)`);
      setTimeout(() => setCopiedBatch(prev => prev === batchIndex ? null : prev), 2000);
    } catch {
      setError("تعذّر النسخ التلقائي للحافظة؛ استخدم زر تحميل الملف.");
    }
  };

  const downloadManualPrompt = (batchIndex: number) => {
    const sList = targetSections();
    const isPartialScope = lectureScope() === "selected";
    if (isPartialScope && !sList.length) return setError("اختر محاضرة واحدة على الأقل لنطاق السياق والتصنيف.");
    const batch = manualBatches()[batchIndex];
    if (!batch?.length) return;
    const promptText = buildManualPrompt(batch, sList, context(), isPartialScope, includeExplanation());
    const blob = new Blob([promptText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `classify-batch-${batchIndex + 1}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`تم تحميل ملف الدفعة ${batchIndex + 1}`);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setManualImportText(prev => prev.trim() ? `${prev.trim()}\n${text}` : text);
      toast.success(`تم تحميل محتوى ${file.name}`);
    } catch {
      setError("تعذّر قراءة الملف المرفوع.");
    }
  };

  const importManualResults = (append: boolean) => {
    setError("");
    const sList = targetSections();
    const isPartialScope = lectureScope() === "selected";
    if (isPartialScope && !sList.length) return setError("اختر محاضرة واحدة على الأقل لنطاق السياق والتصنيف.");
    try {
      const parsed = extractJsonArray(manualImportText());
      const byValue = new Map(sList.map(s => [String(s.value), s.id]));
      const byId = new Map(questions().map(q => [String(q.id), q]));

      const imported: Assignment[] = [];
      const seenIds = new Set<number>();
      let skipped = 0;

      for (const item of parsed) {
        const q = item?.id !== undefined && item?.id !== null ? byId.get(String(item.id)) : undefined;
        if (!q || seenIds.has(q.id)) {
          skipped += 1;
          continue;
        }
        seenIds.add(q.id);
        const rawValue = item.section_value == null ? null : String(item.section_value).trim();
        const section_id = rawValue === null || rawValue === "" || rawValue.toLowerCase() === "null"
          ? null
          : (byValue.get(rawValue) ?? null);
        const explanationText = typeof item.explanation === "string" ? item.explanation.trim() : "";
        imported.push({
          q,
          section_id,
          confidence: Math.max(0, Math.min(1, Number(item.confidence) || (section_id !== null ? 0.9 : 0))),
          reason: String(item.reason ?? "استيراد يدوي").slice(0, 120),
          explanation: explanationText,
          confirmed: false,
        });
      }

      if (!imported.length) {
        throw new Error("لم يتطابق أي معرّف (id) في الـ JSON مع الأسئلة المحمّلة.");
      }

      if (imported.some(a => a.explanation.length > 0)) {
        setIncludeExplanation(true);
      }

      if (append && assignments().length > 0) {
        const merged = new Map<number, Assignment>();
        for (const existing of assignments()) merged.set(existing.q.id, existing);
        for (const item of imported) merged.set(item.q.id, item);
        setAssignments(Array.from(merged.values()));
      } else {
        setAssignments(imported);
      }

      setManualImportText("");
      setReviewFilter(isPartialScope ? "matched" : "all");
      setStep("review");
      toast.success(skipped > 0
        ? `تم استيراد ${imported.length} سؤال (تُجوهل ${skipped} عنصر غير مطابق).`
        : `تم استيراد ${imported.length} سؤال بنجاح.`
      );
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const startClassification = async () => {
    const key = geminiKey();
    if (!key) return setError("أضف مفتاح Gemini في صفحة الإعدادات أولاً.");
    if (engine() === "generative" && !model().trim()) return setError("اختر نموذج Gemini.");
    if (classificationFilter() === "by_section" && sourceSectionIds().length === 0) {
      return setError("اختر فصلاً واحداً على الأقل لإعادة تصنيف أسئلته.");
    }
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
                return { q, section_id: r.section_id, confidence: r.confidence, reason: r.reason, explanation: "", confirmed: false };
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
                  explanation: "",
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
        const size = Math.max(10, apiBatchSize());
        const withExplanation = includeExplanation();
        for (let offset = 0; offset < qList.length; offset += size) {
          const batch = qList.slice(offset, offset + size);
          let response = await classifyBatch(key, model(), batch, sList, context(), isPartialScope, withExplanation);
          const covered = new Set(response.map(r => r.index));
          const missing = batch.map((_, i) => i).filter(i => !covered.has(i));
          if (missing.length) {
            try {
              const retry = await classifyBatch(key, model(), missing.map(i => batch[i]), sList, context(), isPartialScope, withExplanation);
              const mapped = retry.map(r => ({ ...r, index: missing[r.index] }));
              response = [...response, ...mapped];
            } catch {
              // Keep every question visible for manual review even if Gemini truncates/fails on retry.
            }
          }
          const byIndex = new Map(response.map(r => [r.index, r]));
          batch.forEach((q, i) => {
            const r = byIndex.get(i);
            result.push({
              q,
              section_id: r?.section_id ?? null,
              confidence: r?.confidence ?? 0,
              reason: r?.reason ?? "لم يصل تصنيف",
              explanation: r?.explanation ?? "",
              confirmed: false,
            });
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

  const updateAssignmentById = (
    questionId: number,
    field: "section_id" | "confirmed" | "explanation",
    value: number | null | boolean | string,
  ) => {
    setAssignments(prev => prev.map(a => {
      if (a.q.id !== questionId) return a;
      if (field === "section_id") return { ...a, section_id: value as number | null, confirmed: false };
      if (field === "explanation") return { ...a, explanation: value as string };
      return { ...a, confirmed: value as boolean };
    }));
  };

  const saveAssignments = async () => {
    setConfirmSave(false); setBusy(true); setError("");
    let count = 0;
    let explCount = 0;
    const toSave = assignments().filter(a => a.confirmed && a.section_id !== null && a.section_id !== unclassifiedId());
    try {
      // Small bounded concurrency; each row remains independently attributable on failure.
      for (let i = 0; i < toSave.length; i += 10) {
        const batch = toSave.slice(i, i + 10);
        const outcomes = await Promise.all(batch.map(async a => {
          const writeExpl = shouldWriteExplanation(a);
          const payload: { season_id: number | null; explanation?: string } = { season_id: a.section_id };
          if (writeExpl) payload.explanation = a.explanation.trim();
          const { error } = await supabase.from("questions").update(payload).eq("id", a.q.id);
          return { id: a.q.id, error, wroteExplanation: writeExpl && !error };
        }));
        const failed = outcomes.filter(x => x.error);
        count += outcomes.length - failed.length;
        explCount += outcomes.filter(x => x.wroteExplanation).length;
        if (failed.length) throw new Error(`تعذّر تحديث ${failed.length} سؤال (أول معرّف: ${failed[0].id}). تم حفظ ${count} سؤال قبل التوقف.`);
      }
      setSavedCount(count);
      setSavedExplanationsCount(explCount);
      setStep("done");
      toast.success(explCount > 0 ? `تم حفظ ${count} سؤال (${explCount} شرح)` : `تم حفظ ${count} سؤال`);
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
          <p class="mt-1 text-sm text-ink-muted-light dark:text-ink-muted-dark">تصنيف الأسئلة حسب المحاضرات عبر Gemini API أو بالاستيراد اليدوي من شات Gemini / Claude</p>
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
            <p class="mb-4 text-sm text-ink-muted-light dark:text-ink-muted-dark">يمكنك في الخطوة التالية اختيار تصنيف الأسئلة غير المصنّفة فقط، أو المصنّفة، أو فصول محددة، أو الكل.</p>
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
              <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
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
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${classificationFilter() === "by_section" ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setClassificationFilter("by_section")}
                >
                  <div>فصل أو أكثر محددة</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">{selectedSourceQuestionsCount()} سؤال</div>
                </button>
              </div>
              <Show when={classificationFilter() === "classified"}>
                <p class="mt-2 text-xs text-amber-700 dark:text-amber-400">سيُعاد فحص الأسئلة المصنّفة مسبقاً؛ لن تتغير أي قيمة إلا بعد تأكيدك وحفظك.</p>
              </Show>
              <Show when={classificationFilter() === "by_section"}>
                <div class="mt-3 rounded-xl border border-line-light p-3 dark:border-line-dark">
                  <div class="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class="font-medium">اختر الفصول المطلوب إعادة تصنيف أسئلتها ({sourceSectionIds().length} محددة · {selectedSourceQuestionsCount()} سؤال):</span>
                    <div class="flex gap-2">
                      <button
                        type="button"
                        class="rounded-full border border-line-light px-2.5 py-1 dark:border-line-dark"
                        onClick={() => setSourceSectionIds(sections().filter(s => (questionCountBySection().get(s.id) ?? 0) > 0).map(s => s.id))}
                      >
                        تحديد التي تحوي أسئلة
                      </button>
                      <button
                        type="button"
                        class="rounded-full border border-line-light px-2.5 py-1 dark:border-line-dark"
                        onClick={() => setSourceSectionIds([])}
                      >
                        مسح التحديد
                      </button>
                    </div>
                  </div>
                  <div class="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                    <For each={sections()}>{s => {
                      const count = () => questionCountBySection().get(s.id) ?? 0;
                      return (
                        <label class={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2 text-sm ${sourceSectionIds().includes(s.id) ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"} ${count() === 0 ? "opacity-60" : ""}`}>
                          <span class="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={sourceSectionIds().includes(s.id)}
                              onChange={() => toggleSourceSectionId(s.id)}
                            />
                            <span class="truncate">{s.value}. {s.name}</span>
                          </span>
                          <span class="shrink-0 rounded-full bg-darker-light-1 px-2 py-0.5 text-xs tabular-nums text-ink-muted-light dark:bg-main-dark dark:text-ink-muted-dark">{count()} سؤال</span>
                        </label>
                      );
                    }}</For>
                  </div>
                </div>
                <Show
                  when={sourceSectionIds().length > 0}
                  fallback={<p class="mt-2 text-xs text-ink-muted-light dark:text-ink-muted-dark">اختر فصلاً واحداً على الأقل لتقليص الأسئلة المطلوب إعادة تصنيفها.</p>}
                >
                  <p class="mt-2 text-xs text-amber-700 dark:text-amber-400">سيُعاد فحص أسئلة الفصول المحددة فقط؛ لن تتغير أي قيمة إلا بعد تأكيدك وحفظك.</p>
                </Show>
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
              <div class="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${engine() === "decision-2" ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setEngine("decision-2")}
                >
                  <div class="font-semibold">⚡ Decision 2</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">أسرع وأدق بالاحتمالات · بدون شرح · 10K طلب/يوم.</div>
                </button>
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${engine() === "generative" ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setEngine("generative")}
                >
                  <div class="font-semibold">💬 Gemini API ({model()})</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">دفعات قابلة للتخصيص مع سبب نصي وشرح اختياري.</div>
                </button>
                <button
                  type="button"
                  class={`rounded-xl border p-3 text-right text-sm transition ${engine() === "manual" ? "border-main bg-main/10" : "border-line-light dark:border-line-dark"}`}
                  onClick={() => setEngine("manual")}
                >
                  <div class="font-semibold">📋 يدوي (Gemini / Claude)</div>
                  <div class="mt-0.5 text-xs text-ink-muted-light dark:text-ink-muted-dark">بدون API · نسخ البرومبت ولصق رد JSON مع شرح اختياري.</div>
                </button>
              </div>

              {/* Engine-specific options */}
              <Show when={engine() === "generative"}>
                <div class="mt-3 space-y-3 rounded-xl border border-line-light p-3 dark:border-line-dark">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span class="font-medium">عدد الأسئلة في كل طلب:</span>
                    <div class="flex flex-wrap gap-1.5">
                      <For each={API_BATCH_OPTIONS}>{size =>
                        <button
                          type="button"
                          class={`rounded-full border px-3 py-1 text-xs ${apiBatchSize() === size ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                          onClick={() => setApiBatchSize(size)}
                        >
                          {size} سؤال
                        </button>
                      }</For>
                    </div>
                  </div>
                  <label class="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={includeExplanation()}
                      onChange={e => setIncludeExplanation(e.currentTarget.checked)}
                    />
                    إضافة شرح علمي بسيط ومختصر أثناء التصنيف (اختياري)
                  </label>
                  <Show when={includeExplanation() && apiBatchSize() > 40}>
                    <p class="text-xs text-amber-700 dark:text-amber-400">عند تفعيل الشرح مع أكثر من 40 سؤالاً في الطلب قد يُقتطع رد JSON؛ يُنصح باختيار 20 أو 40 سؤالاً.</p>
                  </Show>
                </div>
              </Show>

              <Show when={engine() === "manual"}>
                <div class="mt-3 space-y-3 rounded-xl border border-line-light p-3 dark:border-line-dark">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span class="font-medium">تقسيم الدفعات للتصدير:</span>
                    <div class="flex flex-wrap gap-1.5">
                      <For each={MANUAL_BATCH_OPTIONS}>{size =>
                        <button
                          type="button"
                          class={`rounded-full border px-3 py-1 text-xs ${manualBatchSize() === size ? "border-main bg-main/10 font-semibold" : "border-line-light dark:border-line-dark"}`}
                          onClick={() => setManualBatchSize(size)}
                        >
                          {size} سؤال
                        </button>
                      }</For>
                    </div>
                  </div>
                  <label class="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={includeExplanation()}
                      onChange={e => setIncludeExplanation(e.currentTarget.checked)}
                    />
                    طلب شرح علمي بسيط ومختصر لكل سؤال (اختياري)
                  </label>
                </div>
              </Show>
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
                class="min-h-40 w-full rounded-xl border border-line-light bg-transparent p-3 dark:border-line-dark"
                value={context()}
                onInput={e => setContext(e.currentTarget.value)}
                placeholder={lectureScope() === "selected" ? "الصق خلاصة المحاضرة المحددة هنا..." : "الصق خلاصة NotebookLM هنا..."}
              />
            </div>

            {/* Manual Export & Import panel */}
            <Show when={engine() === "manual"}>
              <div class="mt-5 space-y-4 rounded-xl border border-line-light bg-darker-light-1/40 p-4 dark:border-line-dark dark:bg-main-dark/30">
                <div>
                  <p class="mb-1 text-sm font-semibold">أ. نسخ أو تحميل برومبت التصنيف ({manualBatches().length} دفعة)</p>
                  <p class="mb-3 text-xs text-ink-muted-light dark:text-ink-muted-dark">
                    انسخ كل دفعة والصقها في شات Gemini أو Claude، ثم اجمع ردود الـ JSON وألصقها في الخطوة (ب) بالأسفل.
                  </p>
                  <Show when={manualBatches().length > 0} fallback={<p class="text-xs text-ink-muted-light">لا توجد أسئلة مطابقة للفلاتر الحالية.</p>}>
                    <div class="flex flex-wrap gap-2">
                      <For each={manualBatches()}>{(batch, idx) =>
                        <div class="flex items-center gap-1 rounded-xl border border-line-light bg-surface-light p-1.5 text-xs dark:border-line-dark dark:bg-surface-dark">
                          <button
                            type="button"
                            class="bg-main rounded-lg px-2.5 py-1 text-white"
                            onClick={() => void copyManualPrompt(idx())}
                          >
                            {copiedBatch() === idx() ? "✓ تم النسخ" : `نسخ الدفعة ${idx() + 1} (${batch.length})`}
                          </button>
                          <button
                            type="button"
                            class="rounded-lg border border-line-light px-2 py-1 dark:border-line-dark"
                            onClick={() => downloadManualPrompt(idx())}
                            title="تحميل كملف نصي"
                          >
                            TXT
                          </button>
                        </div>
                      }</For>
                    </div>
                  </Show>
                </div>

                <div>
                  <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <p class="text-sm font-semibold">ب. لصق رد JSON من الشات</p>
                    <label class="cursor-pointer rounded-full border border-line-light px-3 py-1 text-xs dark:border-line-dark">
                      رفع ملف JSON / TXT
                      <input
                        type="file"
                        accept=".json,.txt,application/json,text/plain"
                        class="hidden"
                        onChange={e => {
                          void handleImportFile(e.currentTarget.files?.[0]);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                  </div>
                  <textarea
                    class="min-h-40 w-full rounded-xl border border-line-light bg-surface-light p-3 font-mono text-xs dark:border-line-dark dark:bg-surface-dark"
                    dir="ltr"
                    value={manualImportText()}
                    onInput={e => setManualImportText(e.currentTarget.value)}
                    placeholder='[{"id": 123, "section_value": "3", "confidence": 0.95, "reason": "سبب مختصر", "explanation": "..."}]'
                  />
                  <div class="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      class="bg-main rounded-full px-5 py-2 text-sm text-white disabled:opacity-50"
                      disabled={!manualImportText().trim() || (lectureScope() === "selected" && targetSections().length === 0)}
                      onClick={() => importManualResults(false)}
                    >
                      استيراد ومراجعة النتائج
                    </button>
                    <Show when={assignments().length > 0}>
                      <button
                        type="button"
                        class="rounded-full border border-line-light px-4 py-2 text-sm disabled:opacity-50 dark:border-line-dark"
                        disabled={!manualImportText().trim()}
                        onClick={() => importManualResults(true)}
                      >
                        دمج مع المراجعة الحالية ({assignments().length})
                      </button>
                    </Show>
                  </div>
                </div>
              </div>
            </Show>

            <div class="mt-4 flex flex-wrap gap-2">
              <button class="rounded-full border px-4 py-2" onClick={() => setStep(years().length ? "years" : "subjects")}>رجوع</button>
              <Show when={engine() !== "manual"}>
                <button
                  class="bg-main rounded-full px-5 py-2 text-white disabled:opacity-50"
                  disabled={busy() || targetQuestions().length === 0 || (lectureScope() === "selected" && targetSections().length === 0)}
                  onClick={startClassification}
                >
                  {busy() ? `جارٍ التصنيف ${progress().done}/${progress().total}` : `بدء التصنيف (${targetQuestions().length})`}
                </button>
              </Show>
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
                <button class="rounded-full border px-3 py-1.5 text-sm" onClick={() => setStep("context")}>إعادة / استيراد دفعة أخرى</button>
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

            <Show when={hasAnySuggestedExplanation() || includeExplanation()}>
              <div class="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-line-light p-3 text-sm dark:border-line-dark">
                <label class="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={includeExplanation()}
                    onChange={e => setIncludeExplanation(e.currentTarget.checked)}
                  />
                  حفظ الشرح المقترح مع التصنيف ({confirmedExplanationsCount()} سيتم تحديث شرحها)
                </label>
                <Show when={includeExplanation()}>
                  <label class="flex cursor-pointer items-center gap-2 text-xs text-ink-muted-light dark:text-ink-muted-dark">
                    <input
                      type="checkbox"
                      checked={!overwriteExistingExplanation()}
                      onChange={e => setOverwriteExistingExplanation(!e.currentTarget.checked)}
                    />
                    عدم الكتابة فوق شرح موجود مسبقاً
                  </label>
                </Show>
              </div>
            </Show>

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
                    <Show when={a.q.explanation?.trim()}>
                      <span class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                        يوجد شرح مسبق
                      </span>
                    </Show>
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
                  <Show when={includeExplanation() || a.explanation.trim().length > 0}>
                    <div class="mt-3">
                      <label class="mb-1 block text-xs text-ink-muted-light dark:text-ink-muted-dark">الشرح المقترح (اختياري):</label>
                      <textarea
                        class="min-h-16 w-full rounded-lg border border-line-light bg-transparent p-2 text-xs leading-6 dark:border-line-dark"
                        value={a.explanation}
                        onInput={e => updateAssignmentById(a.q.id, "explanation", e.currentTarget.value)}
                        placeholder="لا يوجد شرح مقترح..."
                      />
                    </div>
                  </Show>
                </article>
              }</For>
            </div>
            <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span class="text-sm">
                سيتم حفظ {confirmedCount()} سؤال{confirmedExplanationsCount() > 0 ? ` (${confirmedExplanationsCount()} مع شرح)` : ""}.
              </span>
              <button class="rounded-full bg-red-600 px-5 py-2 text-white disabled:opacity-50" disabled={busy() || confirmedCount() === 0} onClick={() => setConfirmSave(true)}>حفظ المؤكد</button>
            </div>
          </Show>

          <Show when={step() === "done"}>
            <div class="py-8 text-center">
              <div class="mb-3 text-4xl">✅</div>
              <h2 class="text-xl font-bold">تم الحفظ بنجاح</h2>
              <p class="mt-2 text-sm">
                تم تحديث {savedCount()} سؤال{savedExplanationsCount() > 0 ? ` (مع ${savedExplanationsCount()} شرح)` : ""}.
              </p>
              <button class="bg-main mt-5 rounded-full px-5 py-2 text-white" onClick={resetAll}>تصنيف مادة أخرى</button>
            </div>
          </Show>
        </section>
      </div>

      <Show when={confirmSave()}>
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-modal="true" class="w-full max-w-md rounded-2xl bg-surface-light p-6 dark:bg-surface-dark">
            <h2 class="text-lg font-bold">تأكيد الحفظ</h2>
            <p class="my-4 text-sm leading-7">
              سيتم تحديث تصنيف {confirmedCount()} سؤال في قاعدة البيانات
              {confirmedExplanationsCount() > 0 ? `، وتحديث الشرح لـ ${confirmedExplanationsCount()} سؤال` : ""}.
              {" "}{nullCount()} سؤال غير محدد لن يُحفظ. هذا الإجراء يغيّر بيانات الأسئلة مباشرة.
            </p>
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
