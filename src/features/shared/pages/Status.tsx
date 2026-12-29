/**
 * Status.tsx
 * ──────────
 * صفحة عامة مستقلة (روت منفصل لسهولة المشاركة) — عرض محتويات جدول sections
 * موبايل فيرست + تصفية تلقائية حسب سنة المستخدم (مع إمكانية التبديل لباقي السنوات)
 */

import {
  createMemo,
  createSignal,
  Errored,
  For,
  isPending,
  refresh,
  Show,
} from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Database,
  Layers,
  ListOrdered,
  RefreshCw,
  Search,
  Share2,
  X,
} from "@lucide/solid";
import { supabase } from "../services/supabase";

type SubjectRow = { id: string; name: string; year_key?: string | null };
type SectionRow = {
  id: number;
  subject_id: string;
  type: "year" | "season";
  value: string;
  name: string;
  questions_count?: number | null;
};

type SeasonEntry = {
  id: number;
  value: string;
  name: string;
  questionsCount: number;
};

type YearEntry = {
  id: number;
  value: string;
  name: string;
  questionsCount: number;
};

type SubjectSections = {
  id: string;
  name: string;
  yearKey: string;
  years: YearEntry[];
  seasons: SeasonEntry[]; // مشتركة بين كل الدورات
};

const YEAR_LABELS: Record<string, string> = {
  first: "الأولى",
  second: "الثانية",
  third: "الثالثة",
  fourth: "الرابعة",
  fifth: "الخامسة",
};

const YEAR_ORDER = ["first", "second", "third", "fourth", "fifth"];

const readStoredYear = () => {
  try {
    return localStorage.getItem("year");
  } catch {
    return null;
  }
};

async function fetchSections(): Promise<SubjectSections[]> {
  const [{ data: subjects }, { data: sections }] = await Promise.all([
    supabase.from("subjects").select("id, name, year_key").order("name"),
    supabase
      .from("sections")
      .select("id, subject_id, type, value, name, questions_count")
      .order("value"),
  ]);

  if (!subjects || !sections) return [];

  const sectionsList = sections as SectionRow[];

  return (subjects as SubjectRow[])
    .map((subject) => {
      const subjectSections = sectionsList.filter(
        (s) => s.subject_id === subject.id,
      );

      const years = subjectSections
        .filter((s) => s.type === "year")
        .sort((a, b) => {
          const av = Number(a.value);
          const bv = Number(b.value);
          if (!isNaN(av) && !isNaN(bv)) return bv - av; // أحدث أولاً
          return b.value.localeCompare(a.value, "ar");
        })
        .map((year) => ({ id: year.id, value: year.value, name: year.name, questionsCount: year.questions_count ?? 0 }));

      const seasons = subjectSections
        .filter((s) => s.type === "season")
        .sort((a, b) => {
          const av = Number(a.value);
          const bv = Number(b.value);
          if (!isNaN(av) && !isNaN(bv)) return av - bv;
          return a.name.localeCompare(b.name, "ar");
        })
        .map((s) => ({ id: s.id, value: s.value, name: s.name, questionsCount: s.questions_count ?? 0 }));

      return {
        id: subject.id,
        name: subject.name,
        yearKey: subject.year_key ?? "other",
        years,
        seasons,
      };
    })
    .filter((s) => s.years.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export default function SectionsPage() {
  const data = createMemo(fetchSections);
  const storedYear = readStoredYear();
  const [selectedYear, setSelectedYear] = createSignal<string>(
    storedYear ?? "all",
  );
  const [activeId, setActiveId] = createSignal<string | null>(null);
  const [seasonQuery, setSeasonQuery] = createSignal("");
  const [copiedKey, setCopiedKey] = createSignal<string | null>(null);
  const [sharedOk, setSharedOk] = createSignal(false);
  const [yearsOpen, setYearsOpen] = createSignal(false);
  const [seasonsOpen, setSeasonsOpen] = createSignal(false);

  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  let shareTimer: ReturnType<typeof setTimeout> | undefined;

  const loading = () => isPending(() => data());

  const availableYears = createMemo(() => {
    const list = data() ?? [];
    const present = new Set(list.map((s) => s.yearKey));
    const ordered = YEAR_ORDER.filter((k) => present.has(k));
    const extras = [...present].filter(
      (k) => k !== "other" && !YEAR_ORDER.includes(k),
    );
    const keys = [...ordered, ...extras];
    if (present.has("other")) keys.push("other");
    return keys;
  });

  // إذا السنة المخزّنة غير موجودة في البيانات الحالية اعرض الكل تلقائياً
  const effectiveYear = createMemo(() => {
    const year = selectedYear();
    const years = availableYears();
    if (year === "all" || years.length === 0) return "all";
    return years.includes(year) ? year : "all";
  });

  const yearFiltered = createMemo(() => {
    const list = data() ?? [];
    const year = effectiveYear();
    if (year === "all") return list;
    return list.filter((s) => s.yearKey === year);
  });

  // اختر أول مادة تلقائياً ضمن السنة الحالية
  const active = createMemo(() => {
    const list = yearFiltered();
    if (!list || list.length === 0) return null;
    return list.find((s) => s.id === activeId()) ?? list[0];
  });

  const totals = createMemo(() => {
    const list = yearFiltered();
    let years = 0;
    let seasons = 0;
    let questions = 0;
    for (const s of list) {
      years += s.years.length;
      seasons += s.seasons.length;
      for (const y of s.years) questions += y.questionsCount;
    }
    return { subjects: list.length, years, seasons, questions };
  });

  const filteredSeasons = createMemo(() => {
    const current = active();
    if (!current) return [];
    const q = seasonQuery().trim().toLowerCase();
    if (!q) return current.seasons;
    return current.seasons.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.value.toLowerCase().includes(q),
    );
  });

  const handleSelectYear = (year: string) => {
    setSelectedYear(year);
    setActiveId(null);
    setSeasonQuery("");
  };

  const handleSelectSubject = (id: string) => {
    setActiveId(id);
    setSeasonQuery("");
  };

  const handleCopyValue = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1400);
  };

  const handleSharePage = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "تصنيف الأقسام",
          url,
        });
        return;
      } catch {
        // user cancelled or unsupported — fall back to copy
      }
    }
    navigator.clipboard?.writeText(url).catch(() => {});
    setSharedOk(true);
    if (shareTimer) clearTimeout(shareTimer);
    shareTimer = setTimeout(() => setSharedOk(false), 1600);
  };

  const yearLabel = (key: string) => {
    if (key === "all") return "الكل";
    if (key === "other") return "أخرى";
    return YEAR_LABELS[key] ? `السنة ${YEAR_LABELS[key]}` : key;
  };

  return (
    <Errored
      fallback={(err, reset) => (
        <div
          class="bg-base-light dark:bg-base-dark flex min-h-dvh items-center justify-center px-4"
          dir="rtl"
        >
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl border p-6 text-center shadow-sm">
            <span
              class="flex size-12 items-center justify-center rounded-2xl"
              style={{
                color: "var(--color-warn)",
                background:
                  "color-mix(in srgb, var(--color-warn) 12%, transparent)",
              }}
            >
              <AlertTriangle class="size-6" />
            </span>
            <h2 class="text-ink-light dark:text-ink-dark text-base font-black">
              حدث خطأ أثناء تحميل البيانات
            </h2>
            <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs leading-relaxed">
              {err instanceof Error
                ? err.message
                : "تعذر الاتصال بقاعدة البيانات"}
            </p>
            <button
              type="button"
              onClick={() => {
                reset();
                refresh(data);
              }}
              class="bg-main mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold text-white transition active:scale-95"
            >
              <RefreshCw class="size-3.5" />
              إعادة المحاولة
            </button>
          </div>
        </div>
      )}
    >
      <div
        class="bg-base-light dark:bg-base-dark text-ink-light dark:text-ink-dark min-h-dvh"
        dir="rtl"
      >
        <div class="mx-auto flex w-full max-w-2xl flex-col gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:gap-4 sm:px-4">
          {/* ─── Sticky Mobile-First Header ─── */}
          <header class="bg-surface-light/92 dark:bg-surface-dark/92 border-line-light dark:border-line-dark sticky top-[max(0.5rem,env(safe-area-inset-top))] z-20 flex items-center justify-between gap-2 rounded-2xl border px-2.5 py-2 shadow-sm backdrop-blur-md sm:rounded-3xl sm:px-3.5 sm:py-3">
            <div class="flex min-w-0 items-center gap-2">
              <a
                href="/"
                aria-label="العودة للرئيسية"
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:text-main flex size-10 shrink-0 items-center justify-center rounded-xl transition active:scale-95 sm:rounded-2xl"
              >
                <ArrowRight class="size-4" />
              </a>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <h1 class="truncate text-sm font-black sm:text-base">
                    تصنيف الأقسام
                  </h1>
                  <span
                    class="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold sm:px-2"
                    style={{
                      color: "var(--color-true)",
                      background:
                        "color-mix(in srgb, var(--color-true) 12%, transparent)",
                    }}
                  >
                    <span
                      class="size-1.5 rounded-full"
                      style={{ background: "var(--color-true)" }}
                    />
                    مباشر
                  </span>
                </div>
                <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px]">
                  {effectiveYear() === "all"
                    ? "الدورات والفصول لكل المواد"
                    : `مواد ${yearLabel(effectiveYear())}`}
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleSharePage}
                aria-label={sharedOk() ? "تم نسخ الرابط" : "مشاركة الصفحة"}
                title={sharedOk() ? "تم نسخ الرابط" : "مشاركة الصفحة"}
                class="bg-chip-light dark:bg-chip-dark flex size-10 items-center justify-center rounded-xl transition active:scale-95 sm:rounded-2xl"
                style={{
                  color: sharedOk() ? "var(--color-true)" : undefined,
                }}
              >
                <Show
                  when={sharedOk()}
                  fallback={
                    <Share2 class="text-ink-soft-light dark:text-ink-soft-dark size-4" />
                  }
                >
                  <Check class="size-4" />
                </Show>
              </button>

              <RefreshButton
                loading={loading()}
                onClick={() => refresh(data)}
              />
            </div>
          </header>

          {/* ─── Year Switcher (تصفية حسب سنة المستخدم مع إمكانية التبديل) ─── */}
          <Show when={!loading() && availableYears().length > 1}>
            <div class="flex snap-x snap-mandatory gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => handleSelectYear("all")}
                class={[
                  "min-h-9 shrink-0 snap-start rounded-full px-3.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition active:scale-[0.97]",
                  effectiveYear() === "all"
                    ? "bg-ink-light text-main-light dark:bg-ink-dark dark:text-main-dark shadow-sm"
                    : "bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-soft-light dark:text-ink-soft-dark border",
                ]}
              >
                كل السنوات
              </button>
              <For each={availableYears()}>
                {(yk) => {
                  const isCurrent = () => effectiveYear() === yk;
                  return (
                    <button
                      type="button"
                      onClick={() => handleSelectYear(yk)}
                      class={[
                        "min-h-9 shrink-0 snap-start rounded-full px-3.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition active:scale-[0.97]",
                        isCurrent()
                          ? "bg-ink-light text-main-light dark:bg-ink-dark dark:text-main-dark shadow-sm"
                          : "bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-soft-light dark:text-ink-soft-dark border",
                      ]}
                    >
                      {yearLabel(yk)}
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>

          {/* ─── إحصائيات عامة ─── */}
          <Show when={!loading()} fallback={<OverviewSkeleton />}>
            <Show when={totals().subjects > 0}>
              <div class="grid grid-cols-3 gap-2 sm:gap-2.5">
                <SummaryStat
                  icon={<BookOpen class="size-3.5 sm:size-4" />}
                  label="المواد"
                  value={totals().subjects}
                  color="var(--color-main)"
                />
                <SummaryStat
                  icon={<Calendar class="size-3.5 sm:size-4" />}
                  label="الدورات"
                  value={totals().years}
                  color="var(--color-secondary)"
                />
                <SummaryStat
                  icon={<Layers class="size-3.5 sm:size-4" />}
                  label="الفصول"
                  value={totals().seasons}
                  color="var(--color-true)"
                />
              </div>
            </Show>
          </Show>

          {/* ─── Tabs (المواد) ─── */}
          <Show when={!loading()} fallback={<TabsSkeleton />}>
            <Show when={yearFiltered().length > 0}>
              <nav
                aria-label="المواد الدراسية"
                class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex snap-x snap-mandatory gap-1.5 overflow-x-auto rounded-2xl border p-1.5 shadow-sm"
              >
                <For each={yearFiltered()}>
                  {(subject) => {
                    const isActive = () => active()?.id === subject.id;
                    return (
                      <button
                        type="button"
                        onClick={() => handleSelectSubject(subject.id)}
                        class={[
                          "flex min-h-10 shrink-0 snap-start items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all active:scale-[0.97]",
                          isActive()
                            ? "text-white shadow-sm"
                            : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark",
                        ]}
                        style={{
                          background: isActive()
                            ? "var(--color-main)"
                            : undefined,
                        }}
                      >
                        <span>{subject.name}</span>
                        <span
                          class={[
                            "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                            isActive()
                              ? "bg-white/20 text-white"
                              : "bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark",
                          ]}
                        >
                          {subject.years.length + subject.seasons.length}
                        </span>
                      </button>
                    );
                  }}
                </For>
              </nav>
            </Show>
          </Show>

          {/* ─── محتوى المادة المختارة ─── */}
          <Show when={!loading() && active()}>
            {(subject) => (
              <main class="flex flex-col gap-3">
                {/* بطاقة ملخص المادة */}
                <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col gap-2.5 rounded-2xl border px-3.5 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:rounded-3xl sm:px-4 sm:py-3.5">
                  <div class="min-w-0">
                    <h2 class="text-ink-light dark:text-ink-dark text-sm font-black sm:text-base">
                      {subject().name}
                    </h2>
                    <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-[11px] sm:text-xs">
                      {subject().years.reduce((sum, y) => sum + y.questionsCount, 0)}{" "}
                      سؤال منشور · اضغط على{" "}
                      <span class="font-mono text-[10px] sm:text-[11px]">
                        #value
                      </span>{" "}
                      لنسخه
                    </p>
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span
                      class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums sm:px-3 sm:text-xs"
                      style={{
                        color: "var(--color-main)",
                        background:
                          "color-mix(in srgb, var(--color-main) 12%, transparent)",
                      }}
                    >
                      <Calendar class="size-3 sm:size-3.5" />
                      {subject().years.length} دورة
                    </span>
                    <Show when={subject().seasons.length > 0}>
                      <span
                        class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums sm:px-3 sm:text-xs"
                        style={{
                          color: "var(--color-true)",
                          background:
                            "color-mix(in srgb, var(--color-true) 12%, transparent)",
                        }}
                      >
                        <Layers class="size-3 sm:size-3.5" />
                        {subject().seasons.length} فصل
                      </span>
                    </Show>
                  </div>
                </section>

                {/* الدورات (قابلة للطي) */}
                <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark overflow-hidden rounded-2xl border shadow-sm sm:rounded-3xl">
                  <button
                    type="button"
                    aria-expanded={yearsOpen()}
                    onClick={() => setYearsOpen((prev) => !prev)}
                    class={[
                      "hover:bg-base-light/60 dark:hover:bg-base-dark/40 flex min-h-13 w-full items-center justify-between gap-2 px-3.5 py-3 text-right transition-colors sm:px-4",
                      yearsOpen()
                        ? "border-line-light dark:border-line-dark border-b"
                        : "",
                    ]}
                  >
                    <div class="flex items-center gap-2.5">
                      <span
                        class="flex size-8 items-center justify-center rounded-xl"
                        style={{
                          color: "var(--color-secondary)",
                          background:
                            "color-mix(in srgb, var(--color-secondary) 14%, transparent)",
                        }}
                      >
                        <Calendar class="size-4" />
                      </span>
                      <h3 class="text-ink-light dark:text-ink-dark text-xs font-black sm:text-sm">
                        الدورات الامتحانية
                      </h3>
                    </div>
                    <div class="flex items-center gap-2">
                      <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums">
                        {subject().years.length}
                      </span>
                      <ChevronDown
                        class={[
                          "text-ink-muted-light dark:text-ink-muted-dark size-4 transition-transform duration-200",
                          yearsOpen() ? "rotate-180" : "",
                        ]}
                      />
                    </div>
                  </button>

                  <Show when={yearsOpen()}>
                    <div class="grid grid-cols-1 gap-2 p-2.5 sm:grid-cols-2 sm:p-3">
                      <For each={subject().years}>
                        {(year) => {
                          const copyId = `year-${year.id}`;
                          return (
                            <div class="bg-base-light dark:bg-base-dark border-line-light/70 dark:border-line-dark/70 hover:border-main/40 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors sm:rounded-2xl">
                              <div class="flex min-w-0 items-center gap-2">
                                <span
                                  class="size-2 shrink-0 rounded-full"
                                  style={{ background: "var(--color-secondary)" }}
                                />
                                <span class="text-ink-light dark:text-ink-dark truncate text-xs font-bold sm:text-sm">
                                  {year.name}
                                </span>
                              </div>
                              <div class="flex shrink-0 items-center gap-1.5">
                                <span class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums">
                                  {year.questionsCount} س
                                </span>
                                <CopyValueChip
                                  value={year.value}
                                  copied={copiedKey() === copyId}
                                  onClick={() => handleCopyValue(copyId, year.value)}
                                />
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </section>

                {/* الفصول — مرة واحدة للمادة كلها */}
                <Show
                  when={subject().seasons.length > 0}
                  fallback={
                    <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col items-center gap-1.5 rounded-2xl border px-4 py-8 text-center shadow-sm sm:rounded-3xl">
                      <Layers class="text-ink-muted-light dark:text-ink-muted-dark size-6 opacity-60" />
                      <p class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                        لا توجد فصول مسجّلة لهذه المادة
                      </p>
                    </div>
                  }
                >
                  <SeasonsCard
                    seasons={filteredSeasons()}
                    totalCount={subject().seasons.length}
                    query={seasonQuery()}
                    onQueryChange={setSeasonQuery}
                    copiedKey={copiedKey()}
                    onCopyValue={handleCopyValue}
                    open={seasonsOpen()}
                    onToggle={() => setSeasonsOpen((prev) => !prev)}
                  />
                </Show>
              </main>
            )}
          </Show>

          <Show when={!loading() && yearFiltered().length === 0}>
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col items-center gap-2 rounded-2xl border px-4 py-12 text-center shadow-sm sm:rounded-3xl">
              <Database class="text-ink-muted-light dark:text-ink-muted-dark size-8 opacity-60" />
              <p class="text-ink-soft-light dark:text-ink-soft-dark text-sm font-bold">
                لا توجد أقسام مسجّلة حالياً
              </p>
              <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs">
                جرّب التبديل لكل السنوات أو تحديث الصفحة
              </p>
            </div>
          </Show>

          <Show when={loading()}>
            <ContentSkeleton />
          </Show>

          <footer class="pt-1 text-center">
            <p class="text-ink-muted-light dark:text-ink-muted-dark inline-flex items-center gap-1.5 text-[11px]">
              <Database class="size-3" />
              تُعرض البيانات مباشرة من قاعدة البيانات
            </p>
          </footer>
        </div>
      </div>
    </Errored>
  );
}

// ─── SummaryStat ───────────────────────────────────────────────────────────

function SummaryStat(props: {
  icon: JSX.Element;
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col gap-1 rounded-2xl border p-2.5 shadow-sm sm:gap-1.5 sm:p-3">
      <div class="flex items-center justify-between gap-1.5">
        <span class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold sm:text-[11px]">
          {props.label}
        </span>
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-lg sm:size-7 sm:rounded-xl"
          style={{
            color: props.color,
            background: `color-mix(in srgb, ${props.color} 12%, transparent)`,
          }}
        >
          {props.icon}
        </span>
      </div>
      <span class="text-ink-light dark:text-ink-dark text-base leading-none font-black tabular-nums sm:text-lg">
        {props.value}
      </span>
    </div>
  );
}

// ─── SeasonsCard ───────────────────────────────────────────────────────────

function SeasonsCard(props: {
  seasons: SeasonEntry[];
  totalCount: number;
  query: string;
  onQueryChange: (value: string) => void;
  copiedKey: string | null;
  onCopyValue: (key: string, value: string) => void;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark overflow-hidden rounded-2xl border shadow-sm sm:rounded-3xl">
      <button
        type="button"
        aria-expanded={props.open}
        onClick={() => props.onToggle()}
        class={[
          "hover:bg-base-light/60 dark:hover:bg-base-dark/40 flex min-h-13 w-full items-center justify-between gap-2 px-3.5 py-3 text-right transition-colors sm:px-4",
          props.open
            ? "border-line-light dark:border-line-dark border-b"
            : "",
        ]}
      >
        <div class="flex items-center gap-2.5">
          <span
            class="flex size-8 items-center justify-center rounded-xl"
            style={{
              color: "var(--color-true)",
              background:
                "color-mix(in srgb, var(--color-true) 12%, transparent)",
            }}
          >
            <ListOrdered class="size-4" />
          </span>
          <h3 class="text-ink-light dark:text-ink-dark text-xs font-black sm:text-sm">
            الفصول / المحاضرات
          </h3>
        </div>
        <div class="flex items-center gap-2">
          <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums">
            <Show
              when={props.query.trim().length > 0}
              fallback={props.totalCount}
            >
              {props.seasons.length} / {props.totalCount}
            </Show>
          </span>
          <ChevronDown
            class={[
              "text-ink-muted-light dark:text-ink-muted-dark size-4 transition-transform duration-200",
              props.open ? "rotate-180" : "",
            ]}
          />
        </div>
      </button>

      <Show when={props.open}>
        <Show when={props.totalCount > 5 || props.query.trim().length > 0}>
          <div class="border-line-light/70 dark:border-line-dark/70 border-b px-3.5 py-2.5 sm:px-4">
            <div class="relative">
              <Search class="text-ink-muted-light dark:text-ink-muted-dark pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2" />
              <input
                type="search"
                value={props.query}
                onInput={(e) => props.onQueryChange(e.currentTarget.value)}
                placeholder="ابحث باسم الفصل أو رمزه..."
                aria-label="ابحث باسم الفصل أو رمزه"
                class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark placeholder:text-ink-muted-light dark:placeholder:text-ink-muted-dark focus:border-main min-h-10 w-full rounded-xl border py-2 pr-9 pl-9 text-xs font-medium transition-colors focus:outline-none"
              />
              <Show when={props.query.length > 0}>
                <button
                  type="button"
                  onClick={() => props.onQueryChange("")}
                  aria-label="مسح البحث"
                  class="text-ink-muted-light dark:text-ink-muted-dark hover:text-ink-light dark:hover:text-ink-dark absolute top-1/2 left-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full"
                >
                  <X class="size-3.5" />
                </button>
              </Show>
            </div>
          </div>
        </Show>

        <Show
          when={props.seasons.length > 0}
          fallback={
            <div class="px-4 py-8 text-center">
              <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs">
                لا توجد فصول مطابقة لعبارة البحث
              </p>
            </div>
          }
        >
          <div class="divide-line-light/60 dark:divide-line-dark/60 divide-y px-2.5 py-1 sm:px-3">
            <For each={props.seasons}>
              {(season, idx) => {
                const copyId = `season-${season.id}`;
                return (
                  <div class="hover:bg-base-light/70 dark:hover:bg-base-dark/50 -mx-1 flex items-center gap-2.5 rounded-xl px-2 py-2.5 transition-colors sm:gap-3 sm:px-2.5">
                    <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark flex size-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold tabular-nums">
                      {idx() + 1}
                    </span>
                    <span class="text-ink-light dark:text-ink-dark flex-1 text-xs leading-relaxed font-medium sm:text-sm">
                      {season.name}
                    </span>
                    <div class="flex shrink-0 items-center gap-1.5">
                      <span class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums">
                        {season.questionsCount} س
                      </span>
                      <CopyValueChip
                        value={season.value}
                        copied={props.copiedKey === copyId}
                        onClick={() => props.onCopyValue(copyId, season.value)}
                      />
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </Show>
    </section>
  );
}

// ─── CopyValueChip ─────────────────────────────────────────────────────────

function CopyValueChip(props: {
  value: string;
  copied: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => props.onClick()}
      title={props.copied ? "تم النسخ" : `نسخ #${props.value}`}
      aria-label={props.copied ? "تم النسخ" : `نسخ الرمز ${props.value}`}
      class={[
        "inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] font-bold transition active:scale-95",
        props.copied
          ? ""
          : "text-ink-soft-light dark:text-ink-soft-dark hover:text-main",
      ]}
      style={{
        color: props.copied ? "var(--color-true)" : undefined,
        background: props.copied
          ? "color-mix(in srgb, var(--color-true) 14%, transparent)"
          : "color-mix(in srgb, var(--color-main) 10%, transparent)",
      }}
    >
      <span dir="ltr">#{props.value}</span>
      <Show
        when={props.copied}
        fallback={<Copy class="size-2.5 opacity-70" />}
      >
        <Check class="size-2.5" />
      </Show>
    </button>
  );
}

// ─── Skeletons ─────────────────────────────────────────────────────────────

function OverviewSkeleton() {
  return (
    <div class="grid animate-pulse grid-cols-3 gap-2 sm:gap-2.5">
      <For each={[1, 2, 3]}>
        {() => (
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark h-[62px] rounded-2xl border p-2.5 sm:h-[68px] sm:p-3">
            <div class="flex items-center justify-between">
              <div class="bg-chip-light dark:bg-chip-dark h-3 w-10 rounded-full" />
              <div class="bg-chip-light dark:bg-chip-dark size-6 rounded-lg sm:size-7 sm:rounded-xl" />
            </div>
            <div class="bg-chip-light dark:bg-chip-dark mt-2 h-4 w-8 rounded-full" />
          </div>
        )}
      </For>
    </div>
  );
}

function TabsSkeleton() {
  return (
    <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex animate-pulse gap-1.5 overflow-x-auto rounded-2xl border p-1.5">
      <For each={[1, 2, 3, 4]}>
        {() => (
          <div class="bg-chip-light dark:bg-chip-dark h-10 w-24 shrink-0 rounded-xl" />
        )}
      </For>
    </div>
  );
}

function ContentSkeleton() {
  return (
    <div class="flex animate-pulse flex-col gap-3">
      <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark h-16 rounded-2xl border sm:rounded-3xl" />
      <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark h-32 rounded-2xl border sm:rounded-3xl" />
      <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark h-48 rounded-2xl border sm:rounded-3xl" />
    </div>
  );
}

// ─── RefreshButton ─────────────────────────────────────────────────────────

function RefreshButton(props: { loading: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={() => props.onClick()}
      disabled={props.loading}
      class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:text-main flex size-10 shrink-0 items-center justify-center rounded-xl transition active:scale-95 disabled:opacity-60 sm:rounded-2xl"
      aria-label="تحديث البيانات"
      title="تحديث البيانات"
    >
      <RefreshCw class={["size-4", { "animate-spin": props.loading }]} />
    </button>
  );
}