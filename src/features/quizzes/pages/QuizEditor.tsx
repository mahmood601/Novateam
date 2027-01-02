import {
  createEffect,
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  Match,
  refresh,
  Show,
  Switch,
} from "solid-js";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "@solidjs/router";
import {
  ArrowRight,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  FileJson,
  FileText,
  FilterX,
  Inbox,
  Lightbulb,
  PenLine,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "@lucide/solid";
import { supabase } from "../../shared/services/supabase";
import { getSections } from "../../shared/services/sections";
import { getSubject } from "../../dashboard/services/manage";
import type { QuestionUI, Section } from "../services/types";
import { fetchUserNames } from "../../shared/services/user";
import { useUser } from "../../shared/context/user";
import { toast } from "solid-sonner";
import { QuestionCard } from "../components/QuestionCard";
import { SmartImporter } from "../components/SmartImporter";
import { ManualForm } from "../components/ManualForm";
import { PassageManager } from "../components/PassageManager";
import { isAdminRole } from "../../shared/lib/roles";
import { BulkActionBar } from "../components/BulkActionBar";
import { SuggestionsManager } from "../components/SuggestionsManager";
import { QuestionsListSkeleton } from "../components/QuizEditorSkeleton";

export type qModeT = "insert" | "edit" | "delete" | "";
export { ManualForm } from "../components/ManualForm";
export { SectionSelectors } from "../components/SectionSelectors";

const PAGE_SIZE = 10;

const selectCls =
  "w-full rounded-xl border border-line-light bg-base-light px-3 py-2 text-xs text-ink-light transition-colors outline-none focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:focus:border-main sm:text-sm";

function buildPageWindow(current: number, totalPages: number): (number | "dots")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const pages = new Set<number>([0, totalPages - 1, current]);
  if (current > 0) pages.add(current - 1);
  if (current < totalPages - 1) pages.add(current + 1);
  if (current === 0 && totalPages > 2) pages.add(2);
  if (current === totalPages - 1 && totalPages > 2) pages.add(totalPages - 3);

  const sorted = [...pages].sort((a, b) => a - b);
  const out: (number | "dots")[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      out.push("dots");
    }
    out.push(sorted[i]);
  }
  return out;
}

export default function QuizEditor() {
  const params = useParams();
  const location = useLocation();
  const { user, can } = useUser();
  const navigate = useNavigate();

  const subjectId = () => params.subject ?? "";
  const [, setSearchParams] = useSearchParams();

  const getQueryParam = (key: string) =>
    new URLSearchParams(location.search).get(key);

  const parseIdList = (raw: string | null): number[] => {
    if (!raw) return [];
    return Array.from(
      new Set(
        raw
          .split(",")
          .map((part) => Number(part.trim()))
          .filter((n) => Number.isFinite(n) && n > 0),
      ),
    );
  };

  const filterSeasonIds = () => parseIdList(getQueryParam("season"));
  const filterYearIds = () => parseIdList(getQueryParam("year"));

  const toggleSeasonFilter = (id: number) => {
    const current = filterSeasonIds();
    const next = current.includes(id)
      ? current.filter((x) => x !== id)
      : [...current, id];
    setPage(0);
    setSearchParams({
      season: next.length ? next.join(",") : undefined,
    });
  };

  const toggleYearFilter = (id: number) => {
    const current = filterYearIds();
    const next = current.includes(id)
      ? current.filter((x) => x !== id)
      : [...current, id];
    setPage(0);
    setSearchParams({
      year: next.length ? next.join(",") : undefined,
    });
  };

  const filterStatus = () => getQueryParam("status") ?? "";

  const isInFavorite = () => location.pathname.includes("favorite");

  const [page, setPage] = createSignal(0);
  const [mode, setMode] = createSignal<"smart" | "manual">("smart");
  const [showAdd, setShowAdd] = createSignal(false);
  const [filtersOpen, setFiltersOpen] = createSignal(false);
  const [searchInput, setSearchInput] = createSignal("");
  const [searchQuery, setSearchQuery] = createSignal("");
  const [mainTab, setMainTab] = createSignal<
    "questions" | "passages" | "suggestions"
  >("questions");

  const [selectedIds, setSelectedIds] = createSignal<Set<string>>(
    new Set<string>(),
  );
  const [selectionMode, setSelectionMode] = createSignal(false);
  const [exporting, setExporting] = createSignal(false);

  const activeFilterCount = createMemo(
    () =>
      filterSeasonIds().length +
      filterYearIds().length +
      (filterStatus() ? 1 : 0) +
      (searchQuery().trim() ? 1 : 0),
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      if (next.size === 0) setSelectionMode(false);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set<string>());
    setSelectionMode(false);
  };

  const toggleSelectAll = () => {
    const currentIds = data()?.questions.map((q) => q.$id) ?? [];
    if (currentIds.length === 0) return;
    const allSelected = currentIds.every((id) => selectedIds().has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        currentIds.forEach((id) => next.delete(id));
        if (next.size === 0) setSelectionMode(false);
      } else {
        currentIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const clearAllFilters = () => {
    setPage(0);
    setSearchInput("");
    setSearchQuery("");
    setSearchParams({
      season: undefined,
      year: undefined,
      status: undefined,
    });
  };

  const applySearch = () => {
    setPage(0);
    setSearchQuery(searchInput().trim());
  };

  const canPublish = () => can("quiz", subjectId(), "publish");

  const subject = createMemo(() => getSubject(subjectId()));
  const sections = createMemo(() => getSections(subjectId()));

  const sortedSeasons = createMemo(() =>
    (sections() ?? [])
      .filter((s: Section) => s.type === "season")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return a.value.localeCompare(b.value, "ar", { numeric: true });
      }),
  );

  const sortedYears = createMemo(() =>
    (sections() ?? [])
      .filter((s: Section) => s.type === "year")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
        return b.value.localeCompare(a.value, "ar", { numeric: true });
      }),
  );

  const data = createMemo(async () => {
    const { p, seasonIds, yearIds, status, qText } = {
      p: page(),
      seasonIds: filterSeasonIds(),
      yearIds: filterYearIds(),
      status: filterStatus(),
      qText: searchQuery().trim(),
    };
    let query = supabase
      .from("questions")
      .select(
        `*, image_url, season:sections!season_id(id,name,value),
               year:sections!year_id(id,name,value)`,
        { count: "exact" },
      )
      .eq("subject_id", subjectId());

    if (seasonIds.length > 0) query = query.in("season_id", seasonIds);
    if (yearIds.length > 0) query = query.in("year_id", yearIds);
    if (status) query = query.eq("status", status);
    if (qText) query = query.ilike("question", `%${qText}%`);

    const {
      data: rows,
      count,
      error,
    } = await query
      .range(p * PAGE_SIZE, p * PAGE_SIZE + PAGE_SIZE - 1)
      .order("created_at", { ascending: false });

    if (error) {
      toast.error(error.message);
      return {
        questions: [],
        total: 0,
        namesMap: new Map<string, string>(),
        passagesMap: new Map<string, string>(),
      };
    }

    const questions: QuestionUI[] = (rows ?? []).map((row: any) => ({
      $id: row.id,
      subject_id: row.subject_id,
      season_id: row.season_id,
      year_id: row.year_id,
      question: row.question,
      explanation: row.explanation,
      options: row.options ?? [],
      correctIndex: row.correct_index,
      user_id: row.created_by,
      passage_id: row.passage_id,
      seasonName: row.season?.name,
      seasonValue: row.season?.value,
      yearName: row.year?.name,
      yearValue: row.year?.value,
      image_url: row.image_url,
      status: row.status ?? "published",
    }));

    const userIds = questions.map((q) => q.user_id).filter(Boolean) as string[];
    const passageIds = [
      ...new Set(questions.map((q) => q.passage_id).filter(Boolean)),
    ] as string[];

    const [namesMap, passageResult] = await Promise.all([
      fetchUserNames(userIds),
      passageIds.length > 0
        ? supabase.from("passages").select("id, content").in("id", passageIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const passagesMap = new Map<string, string>();
    (passageResult.data ?? []).forEach((r: any) =>
      passagesMap.set(r.id, r.content),
    );

    return { questions, total: count ?? 0, namesMap, passagesMap };
  });

  const totalPages = () => Math.ceil((data()?.total ?? 0) / PAGE_SIZE);

  const downloadExportFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const buildSafeFilename = (ext: string) => {
    const base = (subject()?.name || "questions")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-")
      .slice(0, 60);
    const date = new Date().toISOString().slice(0, 10);
    return `${base}-${date}.${ext}`;
  };

  const fetchAllFilteredForExport = async () => {
    const seasonIds = filterSeasonIds();
    const yearIds = filterYearIds();
    const status = filterStatus();
    const qText = searchQuery().trim();

    let query = supabase
      .from("questions")
      .select(
        `id, question, options, correct_index, explanation, status, season_id, year_id, passage_id,
         season:sections!season_id(id,name,value),
         year:sections!year_id(id,name,value)`,
      )
      .eq("subject_id", subjectId())
      .order("created_at", { ascending: true })
      .limit(5000);

    if (seasonIds.length > 0) query = query.in("season_id", seasonIds);
    if (yearIds.length > 0) query = query.in("year_id", yearIds);
    if (status) query = query.eq("status", status);
    if (qText) query = query.ilike("question", `%${qText}%`);

    const { data: rows, error } = await query;
    if (error) throw error;
    const list = (rows ?? []) as any[];

    const passageIds = [...new Set(list.map((r) => r.passage_id).filter(Boolean))] as string[];
    const passagesMap = new Map<string, string>();
    if (passageIds.length > 0) {
      for (let i = 0; i < passageIds.length; i += 200) {
        const chunk = passageIds.slice(i, i + 200);
        const { data: pRows } = await supabase
          .from("passages")
          .select("id, content")
          .in("id", chunk);
        (pRows ?? []).forEach((p: any) => passagesMap.set(p.id, p.content));
      }
    }

    return { rows: list, passagesMap };
  };

  const buildGroupedText = (rows: any[], passagesMap: Map<string, string>, forGemini: boolean) => {
    const groups = new Map<string, any[]>();
    for (const r of rows) {
      const key = r.season?.name ?? "أسئلة عامة / غير مصنّفة";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(r);
    }

    let counter = 0;
    const sectionBlocks = Array.from(groups.entries()).map(([groupTitle, qs]) => {
      const qBlocks = qs.map((r) => {
        counter += 1;
        const lines: string[] = [];
        const yearLabel = r.year?.name ?? "";
        lines.push(`س${counter}: ${r.question}${yearLabel ? ` [${yearLabel}]` : ""}`);
        if (r.passage_id && passagesMap.has(r.passage_id)) {
          lines.push(`النص المرفق: ${passagesMap.get(r.passage_id)!}`);
        }
        (r.options ?? []).forEach((opt: string, i: number) => {
          const mark = i === r.correct_index ? " ✓" : "";
          lines.push(`  ${i + 1}) ${opt}${mark}`);
        });
        if (r.explanation?.trim()) {
          lines.push(`الشرح: ${r.explanation.trim()}`);
        }
        return lines.join("\n");
      });
      return `### ${groupTitle} (${qs.length} سؤال)\n${qBlocks.join("\n\n")}`;
    });

    const subjectLabel = subject()?.name || "المادة";
    const header = forGemini
      ? [
          `ملاحظة: هذه أسئلة دورات/كويزات مجمّعة لمادة «${subjectLabel}» (${rows.length} سؤال · ${groups.size} فصل).`,
          `اعتنِ بالتفاصيل والمفاهيم والأرقام والفروقات الواردة في هذه الأسئلة بشكل خاص عند تنسيق أو شرح المحاضرة المرفقة.`,
          `${"=".repeat(40)}`,
        ].join("\n")
      : `${subjectLabel} (${rows.length} سؤال · ${groups.size} فصل)\n${"=".repeat(40)}`;

    return `${header}\n\n${sectionBlocks.join("\n\n")}`;
  };

  const handleExport = async (format: "gemini" | "txt" | "json") => {
    if (exporting()) return;
    setExporting(true);
    try {
      const { rows, passagesMap } = await fetchAllFilteredForExport();
      if (!rows.length) {
        toast.info("لا توجد أسئلة مطابقة للتصدير.");
        return;
      }

      if (format === "gemini") {
        const text = buildGroupedText(rows, passagesMap, true);
        try {
          await navigator.clipboard.writeText(text);
          toast.success(`تم نسخ ${rows.length.toLocaleString("ar")} سؤال جاهزة لـ Gemini`);
        } catch {
          downloadExportFile(buildSafeFilename("txt"), text, "text/plain;charset=utf-8");
          toast.info("تعذّر النسخ التلقائي؛ تم تحميل الأسئلة كملف TXT");
        }
        return;
      }

      if (format === "txt") {
        downloadExportFile(
          buildSafeFilename("txt"),
          buildGroupedText(rows, passagesMap, false),
          "text/plain;charset=utf-8",
        );
        toast.success(`تم تصدير ${rows.length.toLocaleString("ar")} سؤال (TXT)`);
        return;
      }

      const payload = rows.map((r) => ({
        id: r.id,
        question: r.question,
        options: r.options ?? [],
        correctIndex: r.correct_index,
        correctAnswer: r.options?.[r.correct_index] ?? null,
        explanation: r.explanation?.trim() || null,
        season: r.season?.name ?? null,
        year: r.year?.name ?? null,
        status: r.status ?? "published",
        passage: r.passage_id && passagesMap.has(r.passage_id) ? passagesMap.get(r.passage_id)! : null,
      }));
      downloadExportFile(
        buildSafeFilename("json"),
        JSON.stringify(payload, null, 2),
        "application/json;charset=utf-8",
      );
      toast.success(`تم تصدير ${rows.length.toLocaleString("ar")} سؤال (JSON)`);
    } catch (e: any) {
      toast.error(e?.message || "تعذّر تصدير الأسئلة");
    } finally {
      setExporting(false);
    }
  };

  const onAddComplete = () => {
    setShowAdd(false);
    refresh(data);
  };

  createEffect(
    () => Boolean(user() && !isAdminRole(user()?.role)),
    (shouldRedirect) => {
      if (shouldRedirect) {
        navigate("/", { replace: true });
      }
    },
  );

  return (
    <Show when={!isInFavorite()}>
      <div
        class="bg-base-light dark:bg-base-dark min-h-screen px-2.5 pt-20 pb-12 sm:px-4"
        dir="rtl"
      >
        <div class="mx-auto flex max-w-4xl flex-col gap-4">
          {/* رأس الصفحة الموحد مع بقية لوحة التحكم */}
          <header class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex items-center justify-between gap-3 rounded-3xl border p-4 shadow-sm">
            <div class="flex min-w-0 items-center gap-3">
              <a
                href={`/dashboard/${subjectId()}`}
                aria-label="العودة إلى مركز المادة"
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-9 shrink-0 items-center justify-center rounded-xl transition-opacity hover:opacity-80 active:scale-95"
              >
                <ArrowRight class="size-4" />
              </a>
              <div class="min-w-0">
                <p class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                  إدارة الأسئلة
                </p>
                <h1 class="text-ink-light dark:text-ink-dark truncate text-base font-black sm:text-lg">
                  <Errored fallback={subjectId()}>
                    <Loading fallback={subjectId()}>
                      {subject()?.name ?? subjectId()}
                    </Loading>
                  </Errored>
                </h1>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <Show when={canPublish() && mainTab() === "questions"}>
                <button
                  type="button"
                  onClick={() => {
                    if (selectionMode()) {
                      clearSelection();
                    } else {
                      setSelectionMode(true);
                    }
                  }}
                  class={`flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all active:scale-95 ${
                    selectionMode()
                      ? "bg-main text-white shadow-sm"
                      : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:opacity-85"
                  }`}
                  title={selectionMode() ? "إلغاء وضع التحديد" : "تحديد متعدد"}
                >
                  <Show
                    when={selectionMode()}
                    fallback={<CheckSquare class="size-3.5" />}
                  >
                    <X class="size-3.5" />
                  </Show>
                  <span class="hidden sm:inline">
                    {selectionMode() ? "إلغاء التحديد" : "تحديد متعدد"}
                  </span>
                </button>
              </Show>

              <Show when={mainTab() === "questions"}>
                <button
                  type="button"
                  onClick={() => setShowAdd(!showAdd())}
                  class={`flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-white shadow-sm transition-all active:scale-95 ${
                    showAdd()
                      ? "bg-slate-700 hover:bg-slate-800 dark:bg-slate-600"
                      : "bg-main hover:opacity-95"
                  }`}
                >
                  <Plus
                    class={`size-4 transition-transform duration-200 ${showAdd() ? "rotate-45" : ""}`}
                  />
                  <span>{showAdd() ? "إغلاق" : "إضافة سؤال"}</span>
                </button>
              </Show>
            </div>
          </header>

          {/* لوحة إضافة سؤال جديد (ذكي / يدوي) */}
          <Show when={mainTab() === "questions" && showAdd()}>
            <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark rounded-3xl border p-3 shadow-sm sm:p-6">
              <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h2 class="text-ink-light dark:text-ink-dark text-sm font-black">
                  إضافة أسئلة جديدة
                </h2>
                <div class="bg-chip-light dark:bg-chip-dark flex rounded-2xl p-1">
                  <button
                    type="button"
                    onClick={() => setMode("smart")}
                    class={`flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold transition-all ${
                      mode() === "smart"
                        ? "bg-main text-white shadow-sm"
                        : "text-ink-soft-light dark:text-ink-soft-dark"
                    }`}
                  >
                    <Sparkles class="size-3.5" />
                    <span>استيراد ذكي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("manual")}
                    class={`flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold transition-all ${
                      mode() === "manual"
                        ? "bg-main text-white shadow-sm"
                        : "text-ink-soft-light dark:text-ink-soft-dark"
                    }`}
                  >
                    <PenLine class="size-3.5" />
                    <span>إدخال يدوي</span>
                  </button>
                </div>
              </div>

              <Switch>
                <Match when={mode() === "smart"}>
                  <SmartImporter
                    subjectId={subjectId()}
                    sections={sections() ?? []}
                    onComplete={onAddComplete}
                  />
                </Match>
                <Match when={mode() === "manual"}>
                  <ManualForm
                    subjectId={subjectId()}
                    sections={sections() ?? []}
                    onCancel={() => setShowAdd(false)}
                    onComplete={onAddComplete}
                  />
                </Match>
              </Switch>
            </section>
          </Show>

          {/* التبويبات الرئيسية الموحدة */}
          <div
            role="tablist"
            aria-label="أقسام إدارة المحتوى"
            class={`bg-chip-light dark:bg-chip-dark grid gap-1 rounded-2xl p-1 ${
              canPublish() ? "grid-cols-3" : "grid-cols-2"
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mainTab() === "questions"}
              onClick={() => setMainTab("questions")}
              class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                mainTab() === "questions"
                  ? "bg-main text-white shadow-sm"
                  : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
              }`}
            >
              <ClipboardList class="size-3.5 shrink-0" />
              <span>الأسئلة</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainTab() === "passages"}
              onClick={() => setMainTab("passages")}
              class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                mainTab() === "passages"
                  ? "bg-main text-white shadow-sm"
                  : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
              }`}
            >
              <FileText class="size-3.5 shrink-0" />
              <span>المقالات</span>
            </button>
            <Show when={canPublish()}>
              <button
                type="button"
                role="tab"
                aria-selected={mainTab() === "suggestions"}
                onClick={() => setMainTab("suggestions")}
                class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                  mainTab() === "suggestions"
                    ? "bg-main text-white shadow-sm"
                    : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
                }`}
              >
                <Lightbulb class="size-3.5 shrink-0" />
                <span>المقترحات</span>
              </button>
            </Show>
          </div>

          {/* شريط البحث والفلترة القابل للطي (يظهر في تبويب الأسئلة فقط) */}
          <Show when={mainTab() === "questions" && sections()}>
            <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark rounded-3xl border shadow-sm">
              <div class="flex items-center justify-between gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setFiltersOpen(!filtersOpen())}
                  aria-expanded={filtersOpen()}
                  class="text-ink-soft-light dark:text-ink-soft-dark flex min-w-0 flex-1 items-center gap-2 text-right text-xs font-bold transition-opacity hover:opacity-85"
                >
                  <SlidersHorizontal class="text-main size-3.5 shrink-0" />
                  <span class="truncate">بحث وتصفية الأسئلة</span>
                  <Show when={activeFilterCount() > 0}>
                    <span class="bg-main/10 text-main rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums">
                      {activeFilterCount()}
                    </span>
                  </Show>
                  <ChevronDown
                    class={`text-ink-muted-light mr-auto size-4 shrink-0 transition-transform duration-200 ${filtersOpen() ? "rotate-180" : ""}`}
                  />
                </button>
                <Show when={activeFilterCount() > 0}>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    class="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-red-500 transition-colors hover:bg-red-500/10"
                  >
                    <FilterX class="size-3.5" />
                    <span>مسح</span>
                  </button>
                </Show>
              </div>

              <Show when={filtersOpen()}>
                <div class="border-line-light dark:border-line-dark space-y-3 border-t p-4">
              {/* البحث بالنص */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applySearch();
                }}
                class="flex items-center gap-2"
              >
                <div class="relative min-w-0 flex-1">
                  <Search class="text-ink-muted-light pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchInput()}
                    onInput={(e) => {
                      const val = e.currentTarget.value;
                      setSearchInput(val);
                      if (!val.trim() && searchQuery()) {
                        setPage(0);
                        setSearchQuery("");
                      }
                    }}
                    placeholder="ابحث داخل نص السؤال..."
                    class="border-line-light bg-base-light text-ink-light placeholder:text-ink-muted-light focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark w-full rounded-xl border py-2 pr-9 pl-3 text-xs outline-none sm:text-sm"
                  />
                </div>
                <button
                  type="submit"
                  class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:bg-main hover:text-white shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition-colors sm:text-sm"
                >
                  بحث
                </button>
              </form>

              {/* الفصول (اختيار متعدد) */}
              <div class="flex flex-col gap-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                    الفصل / المحاضرة
                    <Show when={filterSeasonIds().length > 0}>
                      <span class="text-main mr-1 tabular-nums">({filterSeasonIds().length} محددة)</span>
                    </Show>
                  </span>
                  <Show when={filterSeasonIds().length > 0}>
                    <button
                      type="button"
                      onClick={() => {
                        setPage(0);
                        setSearchParams({ season: undefined });
                      }}
                      class="text-main text-[11px] font-bold hover:underline"
                    >
                      الكل
                    </button>
                  </Show>
                </div>
                <div class="border-line-light dark:border-line-dark bg-base-light/60 dark:bg-base-dark/40 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border p-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPage(0);
                      setSearchParams({ season: undefined });
                    }}
                    class={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                      filterSeasonIds().length === 0
                        ? "border-main bg-main text-white"
                        : "border-line-light bg-surface-light text-ink-soft-light dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark"
                    }`}
                  >
                    الكل
                  </button>
                  <For each={sortedSeasons()}>
                    {(s) => {
                      const active = () => filterSeasonIds().includes(s.id);
                      return (
                        <button
                          type="button"
                          onClick={() => toggleSeasonFilter(s.id)}
                          class={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                            active()
                              ? "border-main bg-main text-white"
                              : "border-line-light bg-surface-light text-ink-soft-light hover:border-main/50 dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark"
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    }}
                  </For>
                </div>
              </div>

              {/* السنوات الامتحانية (اختيار متعدد) */}
              <div class="flex flex-col gap-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                    السنة الامتحانية
                    <Show when={filterYearIds().length > 0}>
                      <span class="text-main mr-1 tabular-nums">({filterYearIds().length} محددة)</span>
                    </Show>
                  </span>
                  <Show when={filterYearIds().length > 0}>
                    <button
                      type="button"
                      onClick={() => {
                        setPage(0);
                        setSearchParams({ year: undefined });
                      }}
                      class="text-main text-[11px] font-bold hover:underline"
                    >
                      الكل
                    </button>
                  </Show>
                </div>
                <div class="border-line-light dark:border-line-dark bg-base-light/60 dark:bg-base-dark/40 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border p-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPage(0);
                      setSearchParams({ year: undefined });
                    }}
                    class={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                      filterYearIds().length === 0
                        ? "border-main bg-main text-white"
                        : "border-line-light bg-surface-light text-ink-soft-light dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark"
                    }`}
                  >
                    الكل
                  </button>
                  <For each={sortedYears()}>
                    {(y) => {
                      const active = () => filterYearIds().includes(y.id);
                      return (
                        <button
                          type="button"
                          onClick={() => toggleYearFilter(y.id)}
                          class={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                            active()
                              ? "border-main bg-main text-white"
                              : "border-line-light bg-surface-light text-ink-soft-light hover:border-main/50 dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark"
                          }`}
                        >
                          {y.name}
                        </button>
                      );
                    }}
                  </For>
                </div>
              </div>

              {/* الحالة + التصدير حسب الفلتر */}
              <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <label class="flex flex-col gap-1 sm:w-52">
                  <span class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold">
                    الحالة
                  </span>
                  <select
                    class={selectCls}
                    onChange={(e) => {
                      setPage(0);
                      setSearchParams({
                        status: e.currentTarget.value || undefined,
                      });
                    }}
                  >
                    <option value="" selected={filterStatus() === ""}>
                      الكل
                    </option>
                    <option
                      value="pending"
                      selected={filterStatus() === "pending"}
                    >
                      بانتظار المراجعة
                    </option>
                    <option
                      value="published"
                      selected={filterStatus() === "published"}
                    >
                      منشور
                    </option>
                    <option value="draft" selected={filterStatus() === "draft"}>
                      مسودة
                    </option>
                  </select>
                </label>

                <div class="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={exporting() || (data()?.total ?? 0) === 0}
                    onClick={() => void handleExport("gemini")}
                    class="bg-main/10 text-main hover:bg-main/15 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors disabled:opacity-40"
                  >
                    <Copy class="size-3.5" />
                    <span>{exporting() ? "جارٍ التجهيز..." : "نسخ جاهز لـ Gemini"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exporting() || (data()?.total ?? 0) === 0}
                    onClick={() => void handleExport("txt")}
                    class="border-line-light dark:border-line-dark bg-base-light dark:bg-base-dark text-ink-soft-light dark:text-ink-soft-dark hover:border-main/60 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-40"
                  >
                    <FileText class="text-main size-3.5" />
                    <span>تصدير TXT</span>
                  </button>
                  <button
                    type="button"
                    disabled={exporting() || (data()?.total ?? 0) === 0}
                    onClick={() => void handleExport("json")}
                    class="border-line-light dark:border-line-dark bg-base-light dark:bg-base-dark text-ink-soft-light dark:text-ink-soft-dark hover:border-main/60 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-40"
                  >
                    <FileJson class="text-main size-3.5" />
                    <span>JSON</span>
                  </button>
                </div>
              </div>
                </div>
              </Show>
            </section>
          </Show>

          {/* محتوى التبويب النشط */}
          <Errored
            fallback={
              <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col items-center justify-center gap-3 rounded-3xl border py-14 text-center">
                <p class="text-sm font-bold text-red-500">
                  تعذر تحميل بيانات الأسئلة
                </p>
                <button
                  type="button"
                  onClick={() => void refresh(data)}
                  class="rounded-full bg-red-500/10 px-4 py-1.5 text-xs font-bold text-red-600 dark:text-red-400"
                >
                  إعادة المحاولة
                </button>
              </div>
            }
          >
            <Loading fallback={<QuestionsListSkeleton />}>
              <Show when={mainTab() === "passages"}>
                <PassageManager subjectId={subjectId()} />
              </Show>

              <Show when={mainTab() === "suggestions" && canPublish()}>
                <SuggestionsManager
                  subjectId={subjectId()}
                  sections={sections() ?? []}
                  onApplied={() => refresh(data)}
                />
              </Show>

              <Show when={mainTab() === "questions"}>
                <Loading
                  on={`${subjectId()}-${page()}-${filterSeasonIds().join(",")}-${filterYearIds().join(",")}-${filterStatus()}-${searchQuery()}`}
                  fallback={<QuestionsListSkeleton />}
                >
                  <Show
                    when={(data()?.total ?? 0) > 0}
                    fallback={
                      <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-3 rounded-3xl border py-16 text-center">
                        <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                          <Inbox class="size-5 opacity-70" />
                        </div>
                        <p class="text-sm font-medium">
                          {activeFilterCount() > 0
                            ? "لا توجد أسئلة مطابقة للبحث أو الفلتر"
                            : "لا توجد أسئلة في هذه المادة بعد"}
                        </p>
                        <Show when={activeFilterCount() > 0}>
                          <button
                            type="button"
                            onClick={clearAllFilters}
                            class="bg-main/10 text-main hover:bg-main/20 rounded-full px-4 py-1.5 text-xs font-bold"
                          >
                            عرض جميع الأسئلة
                          </button>
                        </Show>
                      </div>
                    }
                  >
                    {/* شريط الملخص والتحديد السريع */}
                    <div class="flex flex-wrap items-center justify-between gap-2 px-1">
                      <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs font-medium">
                        إجمالي الأسئلة:{" "}
                        <span class="text-ink-light dark:text-ink-dark font-black tabular-nums">
                          {data()?.total}
                        </span>
                        <Show when={activeFilterCount() > 0}>
                          <span class="text-main mr-1.5 font-bold">
                            (مُفلترة)
                          </span>
                        </Show>
                      </p>

                      <Show when={selectionMode()}>
                        <div class="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={toggleSelectAll}
                            class="text-main hover:bg-main/10 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors"
                          >
                            {(data()?.questions ?? []).every((q) =>
                              selectedIds().has(q.$id),
                            )
                              ? "إلغاء تحديد الصفحة"
                              : `تحديد الصفحة (${data()?.questions.length})`}
                          </button>
                          <Show when={selectedIds().size > 0}>
                            <span class="bg-main/10 text-main rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
                              {selectedIds().size} محدد
                            </span>
                          </Show>
                        </div>
                      </Show>
                    </div>

                    {/* قائمة بطاقات الأسئلة */}
                    <div class="grid gap-3">
                      <For each={data()?.questions}>
                        {(q, i) => (
                          <QuestionCard
                            question={q}
                            index={page() * PAGE_SIZE + i() + 1}
                            subjectId={subjectId()}
                            sections={sections() ?? []}
                            namesMap={data()?.namesMap ?? new Map()}
                            passagesMap={data()?.passagesMap ?? new Map()}
                            onRefetch={() => refresh(data)}
                            isSelected={selectedIds().has(q.$id)}
                            onToggleSelect={toggleSelect}
                            selectionMode={selectionMode()}
                          />
                        )}
                      </For>
                    </div>

                    {/* ترقيم الصفحات الذكي */}
                    <Show when={totalPages() > 1}>
                      <nav
                        aria-label="صفحات الأسئلة"
                        class="mt-4 flex flex-wrap items-center justify-center gap-1.5"
                      >
                        <button
                          type="button"
                          disabled={page() === 0}
                          onClick={() => {
                            setPage((p) => Math.max(0, p - 1));
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-soft-light dark:text-ink-soft-dark flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-bold shadow-sm transition-opacity hover:opacity-85 disabled:opacity-40"
                          aria-label="الصفحة السابقة"
                        >
                          <ChevronRight class="size-3.5" />
                          <span class="hidden sm:inline">السابق</span>
                        </button>

                        <For each={buildPageWindow(page(), totalPages())}>
                          {(entry) => (
                            <Show
                              when={entry !== "dots"}
                              fallback={
                                <span class="text-ink-muted-light px-1 text-xs font-bold">
                                  …
                                </span>
                              }
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setPage(entry as number);
                                  window.scrollTo({
                                    top: 0,
                                    behavior: "smooth",
                                  });
                                }}
                                class={`size-9 rounded-xl text-xs font-black tabular-nums transition-all ${
                                  page() === entry
                                    ? "bg-main text-white shadow-sm"
                                    : "bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-soft-light dark:text-ink-soft-dark border hover:border-main/40"
                                }`}
                              >
                                {(entry as number) + 1}
                              </button>
                            </Show>
                          )}
                        </For>

                        <button
                          type="button"
                          disabled={page() >= totalPages() - 1}
                          onClick={() => {
                            setPage((p) =>
                              Math.min(totalPages() - 1, p + 1),
                            );
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-soft-light dark:text-ink-soft-dark flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-bold shadow-sm transition-opacity hover:opacity-85 disabled:opacity-40"
                          aria-label="الصفحة التالية"
                        >
                          <span class="hidden sm:inline">التالي</span>
                          <ChevronLeft class="size-3.5" />
                        </button>
                      </nav>
                    </Show>
                  </Show>
                </Loading>
              </Show>
            </Loading>
          </Errored>
        </div>
      </div>

      <Show when={selectedIds().size > 0}>
        <BulkActionBar
          selectedIds={selectedIds()}
          sections={sections() ?? []}
          subjectId={subjectId()}
          onClear={clearSelection}
          onComplete={() => {
            clearSelection();
            refresh(data);
          }}
        />
      </Show>
    </Show>
  );
}
