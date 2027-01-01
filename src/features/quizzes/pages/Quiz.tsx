import { useBeforeLeave, useParams } from "@solidjs/router";
import {
  createEffect,
  createMemo,
  createProjection,
  createSignal,
  Loading,
  reconcile,
  refresh,
  Show,
  untrack,
} from "solid-js";
import {
  Clock,
  Filter,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wrench,
} from "@lucide/solid";

import {
  addAnswersToProgress,
  getPassagesForSubject,
  getSubjectsOfflineFirst,
  syncPassagesOfflineFirst,
  type Passage,
  type Question,
} from "../services/local/indexeddb";
import { syncAndGetSections } from "../services/local/indexeddb/sections";
import type { CachedSection } from "../types/cached-section";
import {
  activeFilterCount,
  deleteAnswerById,
  deleteAnswersByIds,
  filtersFromLegacySection,
  filtersKey,
  getAnswersWithFilters,
  getQuestionById,
  getQuestionsWithFilters,
  type QuizFilters,
} from "../services/local/indexeddb/quizFilters";
import { useAudio } from "../../shared/hooks/useAudio";
import QuizFilterSheet from "../components/QuizFilterSheet";
import QuizToolsSheet from "../components/QuizToolsSheet";
import {
  quizState,
  setQuizState,
  type QuizAnswerEntry,
  type QuizAnswerRecord,
} from "../utils/quizStore";
import QuizFeed from "../components/QuizFeed";
import Result from "../components/Result";
import { recordActivityToday } from "../services/local/streak";
import { toast } from "solid-sonner";
import QuizFooter from "../components/QuizFooter";
import RightArrow from "@/features/shared/components/Icons/RightArrow";

const EMPTY_FILTERS: QuizFilters = {
  seasonIds: [],
  yearIds: [],
  favoriteOnly: false,
  weakOnly: false,
};

function readSavedIndex(key: string): number {
  try {
    const parsed = Number.parseInt(sessionStorage.getItem(key) ?? "0", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export default function Quiz() {
  const params = useParams();
  const subject = () => params.subject ?? "";
  const section = () => params.section ?? "";

  // Timer state
  const [timeLeft, setTimeLeft] = createSignal(0);
  const [isPaused, setIsPaused] = createSignal(false);

  const { audioEnabled, setAudio, playSound } = useAudio();

  // Filters & sheets
  const [filters, setFilters] = createSignal<QuizFilters>(
    filtersFromLegacySection(untrack(section)),
  );
  const [filterSheetOpen, setFilterSheetOpen] = createSignal(false);
  const [toolsSheetOpen, setToolsSheetOpen] = createSignal(false);

  // Subject name lookup (non-suspending via loadingValue)
  const subjectInfo = createMemo(
    async () => {
      const subjectId = subject();
      let yearKey = "";
      try {
        yearKey = localStorage.getItem("year") ?? "";
      } catch {
        yearKey = "";
      }
      const subjects = await getSubjectsOfflineFirst(yearKey);
      return subjects.find((item) => item.id === subjectId);
    },
    { loadingValue: undefined },
  );
  const subjectName = () => subjectInfo()?.name ?? subject();

  // Session key per subject + filter combination
  const sessionKey = createMemo(
    () => `quiz_index_${subject()}_${filtersKey(filters())}`,
  );

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const filterResult = createMemo(
    () => getQuestionsWithFilters(subject(), filters()),
    { loadingValue: undefined },
  );

  const [questionOverride, setQuestionOverride] = createSignal<
    Question | undefined
  >();

  const questions = createMemo(() => {
    const result = filterResult();
    if (!result) return undefined;
    const updated = questionOverride();
    if (!updated) return result.questions;
    return result.questions.map((q) => (q.$id === updated.$id ? updated : q));
  });

  createEffect(
    () => filtersKey(filters()),
    () => {
      setQuestionOverride(undefined);
    },
    { defer: true },
  );

  // Plain snapshot of loaded answer timestamps per sessionKey (avoids untracked store reads)
  const [loadedAnswerTimes, setLoadedAnswerTimes] = createSignal<{
    key: string;
    map: Map<string, number>;
  } | null>(null);
  // True once the user has a saved session index or navigates manually.
  const [hasManualIndex, setHasManualIndex] = createSignal(false);

  // Unified, race-free persisted answer loading on mount & filter/subject change
  createEffect(
    () => ({
      key: sessionKey(),
      subjectId: subject(),
      activeFilters: filters(),
    }),
    ({ key, subjectId, activeFilters }) => {
      let cancelled = false;
      const savedIndex = readSavedIndex(key);

      setHasManualIndex(savedIndex > 0);
      setLoadedAnswerTimes(null);

      setQuizState((draft) => {
        draft.showResult = false;
        draft.index = savedIndex;
        draft.userAnswers.splice(0);
      });

      void getAnswersWithFilters(subjectId, activeFilters).then((persisted) => {
        if (cancelled) return;
        const map = new Map<string, number>();
        for (const a of persisted) {
          map.set(a.$id, Number(a.answeredAt) || 0);
        }
        setQuizState((draft) => {
          reconcile(persisted as QuizAnswerRecord[], "$id")(draft.userAnswers);
        });
        setLoadedAnswerTimes({ key, map });
      });

      return () => {
        cancelled = true;
      };
    },
  );

  // ─── Passages (offline-first, pure memo + effect sync) ─────────────────────

  const [passageOverride, setPassageOverride] = createSignal<
    Passage[] | undefined
  >();
  const passages = createMemo<Passage[]>(
    async () => {
      const local = await getPassagesForSubject(subject());
      return [...local].reverse();
    },
    { loadingValue: [] },
  );

  createEffect(
    () => subject(),
    (subjectId) => {
      let cancelled = false;
      setPassageOverride(undefined);

      void (async () => {
        await syncPassagesOfflineFirst(subjectId);
        if (cancelled) return;
        const fresh = [...(await getPassagesForSubject(subjectId))].reverse();
        const current = untrack(passages);
        const same =
          fresh.length === current.length &&
          fresh.every(
            (p, i) =>
              p.$id === current[i]?.$id && p.content === current[i]?.content,
          );
        if (!same) setPassageOverride(fresh);
      })();

      return () => {
        cancelled = true;
      };
    },
  );

  const passageData = () => passageOverride() ?? passages();
  const passageMap = createMemo(
    () => new Map(passageData().map((p) => [p.$id, p])),
  );

  // ─── Section Names ──────────────────────────────────────────────────────────

  const [sectionData, setSectionData] = createSignal<CachedSection[]>([]);

  // One call per subject: cached rows first, then the refreshed ones.
  createEffect(
    () => subject(),
    (subjectId) => {
      let cancelled = false;
      const apply = (rows: CachedSection[]) => {
        if (!cancelled) setSectionData(rows);
      };
      setSectionData([]);
      void syncAndGetSections(subjectId, apply).then(apply);
      return () => {
        cancelled = true;
      };
    },
  );

  const sectionNames = createMemo(
    () => new Map(sectionData().map((s) => [s.id, s.name])),
  );

  // ─── Ordered Questions (grouped by passage, preserving order) ──────────────

  const orderedQs = createMemo(() => {
    const qs = questions();
    if (!qs) return [];

    const passageGroups = new Map<string, Question[]>();
    const passageOrder: string[] = [];
    const noPassage: Question[] = [];

    for (const q of qs) {
      if (!q.passage_id) {
        noPassage.push(q);
        continue;
      }
      let group = passageGroups.get(q.passage_id);
      if (!group) {
        group = [];
        passageGroups.set(q.passage_id, group);
        passageOrder.push(q.passage_id);
      }
      group.push(q);
    }

    const ordered: Question[] = [];
    for (const passageId of passageOrder) {
      const group = passageGroups.get(passageId);
      if (group) ordered.push(...group);
    }
    ordered.push(...noPassage);
    return ordered;
  });

  createEffect(
    () => orderedQs().length,
    (len) => {
      setTimeLeft(Math.max(0, (len - 1) * 60));
    },
  );

  // Compute initial index of the last solved question purely in a memo (no effect relay tear)
  const initialSolvedIndex = createMemo(() => {
    const key = sessionKey();
    const loaded = loadedAnswerTimes();
    const qs = orderedQs();
    if (!loaded || loaded.key !== key || loaded.map.size === 0 || qs.length === 0) {
      return 0;
    }

    let targetIndex = -1;
    let latestTime = -1;
    for (let i = 0; i < qs.length; i++) {
      const answeredAt = loaded.map.get(qs[i].$id);
      if (answeredAt === undefined) continue;
      if (answeredAt >= latestTime) {
        latestTime = answeredAt;
        targetIndex = i;
      }
    }
    return targetIndex > 0 ? targetIndex : 0;
  });

  // Resolved & clamped active index computed in the same flush as orderedQs()
  const activeIndex = createMemo(() => {
    const len = orderedQs().length;
    const raw = hasManualIndex() ? quizState.index : initialSolvedIndex();
    if (len <= 0) return raw;
    return Math.min(len - 1, Math.max(0, raw));
  });

  // Debounced sessionStorage index persistence (never blocks scroll frames)
  createEffect(
    () => ({ key: sessionKey(), index: activeIndex() }),
    ({ key, index }) => {
      const timer = window.setTimeout(() => {
        try {
          sessionStorage.setItem(key, String(index));
        } catch {
          // Ignore storage quota or privacy-mode errors.
        }
      }, 150);
      return () => window.clearTimeout(timer);
    },
  );

  const currentQuestion = createMemo(() => orderedQs()[activeIndex()]);

  const currentPassage = createMemo(() => {
    const q = currentQuestion();
    if (!q?.passage_id) return null;
    return passageMap().get(q.passage_id) ?? null;
  });

  const answeredMap = createProjection<Record<string, QuizAnswerEntry>>(
    (draft) => {
      const seen = new Set<string>();
      for (const a of quizState.userAnswers) {
        seen.add(a.$id);
        const selectedIndex = a.selectedIndex ?? 7;
        const isCorrect = a.answer;
        const prev = draft[a.$id];
        if (!prev) {
          draft[a.$id] = { selectedIndex, isCorrect };
        } else {
          if (prev.selectedIndex !== selectedIndex)
            prev.selectedIndex = selectedIndex;
          if (prev.isCorrect !== isCorrect) prev.isCorrect = isCorrect;
        }
      }
      for (const key of Object.keys(draft)) {
        if (!seen.has(key)) delete draft[key];
      }
    },
    {},
    { name: "answeredMap" },
  );

  const isLastAnswered = createMemo(() => {
    const qs = orderedQs();
    const last = qs[qs.length - 1];
    return Boolean(last && answeredMap[last.$id] !== undefined);
  });

  // O(1) lookup map so scrolling through large quizzes never scans userAnswers linearly
  const answerById = createMemo(() => {
    const map = new Map<string, QuizAnswerRecord>();
    for (const a of quizState.userAnswers) {
      map.set(a.$id, a);
    }
    return map;
  });

  // Match answer by question ID
  const currentUserAnswer = createMemo(() => {
    const q = currentQuestion();
    if (!q) return undefined;
    return answerById().get(q.$id);
  });

  // ─── Smart Timer (only runs an interval when actively counting down) ───────

  const timerActive = createMemo(
    () =>
      !isPaused() &&
      !quizState.showResult &&
      orderedQs().length > 0 &&
      timeLeft() > 0 &&
      !isLastAnswered(),
  );

  createEffect(
    timerActive,
    (active) => {
      if (!active) return;

      const timer = window.setInterval(() => {
        const current = untrack(timeLeft);
        if (current <= 0) return;

        const next = current - 1;
        if (next === 60) {
          toast.warning("⏰ بقيت دقيقة واحدة!", { duration: 3000 });
        }
        setTimeLeft(next);
        if (next <= 0) {
          setQuizState((draft) => {
            draft.showResult = true;
          });
        }
      }, 1000);

      return () => window.clearInterval(timer);
    },
  );

  const formatTime = createMemo(() => {
    const t = timeLeft();
    const m = Math.floor(t / 60);
    const s = t % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  });

  const isLowTime = () => timeLeft() > 0 && timeLeft() <= 60;

  // Hard-stop sequential progress bar (1 DOM node, capped at 120 buckets for large quizzes)
  const progressGradient = createMemo(() => {
    const qs = orderedQs();
    const total = qs.length;
    if (total === 0) return "none";

    const buckets = Math.min(total, 120);
    const stops: string[] = [];
    for (let b = 0; b < buckets; b++) {
      const from = Math.floor((b * total) / buckets);
      const to = Math.max(from + 1, Math.floor(((b + 1) * total) / buckets));

      let correct = 0;
      let wrong = 0;
      for (let i = from; i < to; i++) {
        const entry = answeredMap[qs[i].$id];
        if (!entry) continue;
        if (entry.isCorrect) correct++;
        else wrong++;
      }

      const color =
        correct === 0 && wrong === 0
          ? "transparent"
          : wrong > correct
            ? "var(--color-warn)"
            : "var(--color-true)";
      const start = ((b / buckets) * 100).toFixed(2);
      const end = (((b + 1) / buckets) * 100).toFixed(2);
      stops.push(`${color} ${start}% ${end}%`);
    }

    return `linear-gradient(to left, ${stops.join(", ")})`;
  });

  // GPU-composited marker offset (translateX on a full-width track)
  const currentMarkerPercent = createMemo(() => {
    const total = orderedQs().length;
    if (total <= 0) return 0;
    return Math.min(100, Math.max(0, ((activeIndex() + 0.5) / total) * 100));
  });

  // ─── Persistence & Navigation guards ───────────────────────────────────────

  useBeforeLeave(() => {
    try {
      sessionStorage.removeItem(sessionKey());
    } catch {
      // Ignore storage errors.
    }
  });

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const buildAnswerRecord = (
    q: Question,
    optIdx: number,
    content: string,
  ): QuizAnswerRecord => ({
    $id: q.$id,
    subject: subject(),
    season_id: q.season_id,
    year_id: q.year_id,
    state: true,
    answer: Number(q.correctIndex) === optIdx,
    answerContent: content,
    selectedIndex: optIdx,
    answeredAt: Date.now(),
    attempts: 1,
  });

  const upsertAnswerRecord = (record: QuizAnswerRecord) => {
    setQuizState((draft) => {
      const existingIndex = draft.userAnswers.findIndex(
        (a) => a.$id === record.$id,
      );
      if (existingIndex >= 0) {
        Object.assign(draft.userAnswers[existingIndex], record);
      } else {
        draft.userAnswers.push(record);
      }
    });
  };

  const handleOptionSelect = (q: Question, optIdx: number, content: string) => {
    const record = buildAnswerRecord(q, optIdx, content);
    recordActivityToday();
    if (audioEnabled()) playSound(record.answer);
    upsertAnswerRecord(record);
    void addAnswersToProgress([record]);
  };

  const handleSolveCurrent = async () => {
    const q = currentQuestion();
    if (!q) return;
    const record = buildAnswerRecord(
      q,
      q.correctIndex,
      q.options?.[q.correctIndex] ?? "",
    );
    upsertAnswerRecord(record);
    await addAnswersToProgress([record]);
  };

  const handleResetCurrent = async () => {
    const q = currentQuestion();
    if (!q) return;
    setQuizState((draft) => {
      const index = draft.userAnswers.findIndex((a) => a.$id === q.$id);
      if (index >= 0) draft.userAnswers.splice(index, 1);
    });
    await deleteAnswerById(q.$id);
  };

  const handleSolveAll = async () => {
    const all = orderedQs();
    const records = all.map((q) =>
      buildAnswerRecord(q, q.correctIndex, q.options?.[q.correctIndex] ?? ""),
    );
    setQuizState((draft) => {
      reconcile(records, "$id")(draft.userAnswers);
    });
    await addAnswersToProgress(records);
    toast.success(`تم حل ${all.length.toLocaleString("ar")} سؤال`, {
      duration: 2500,
    });
  };

  const handleClearAll = async () => {
    const ids = orderedQs().map((q) => q.$id);
    setQuizState((draft) => {
      draft.userAnswers.splice(0);
    });
    await deleteAnswersByIds(ids);
    toast.success("تم إلغاء حل كل الأسئلة", { duration: 2500 });
  };

  const handleQuestionChanged = async () => {
    const target = currentQuestion();
    if (!target) {
      void refresh(filterResult);
      return;
    }

    const updated = await getQuestionById(target.$id);
    if (!updated) {
      void refresh(filterResult);
      setQuestionOverride(undefined);
      return;
    }

    setQuestionOverride(updated);
  };

  // Every answer is persisted when it is made, so there is nothing to flush.
  const finishQuiz = () => {
    setQuizState((draft) => {
      draft.showResult = true;
    });
  };

  const resetFilters = () => {
    setFilters({ ...EMPTY_FILTERS });
  };

  const filterCount = () => activeFilterCount(filters());

  return (
    <Loading fallback={<LoadingSpinner />}>
      <Show
        when={!quizState.showResult}
        fallback={
          <Result
            subject={subject()}
            section={section() || "quiz"}
            answers={quizState.userAnswers}
          />
        }
      >
        <div
          dir="rtl"
          class="bg-base-light dark:bg-main-dark text-ink-light dark:text-ink-dark flex h-screen h-dvh min-h-0 flex-col overflow-hidden select-none"
        >
          {/* Sticky Frosted Header */}
          <header class="shrink-0 border-b border-line-light bg-surface-light/90 dark:border-line-dark dark:bg-base-dark/90">
            <div class="mx-auto max-w-3xl px-4 pt-3 pb-2.5">
              {/* Row 1: Back | Prominent Filter & Tools | Audio Toggle */}
              <div class="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => history.back()}
                  aria-label="رجوع"
                  class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-soft-light transition-colors hover:bg-chip-light hover:text-ink-light active:scale-95 dark:text-ink-soft-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
                >
                  <RightArrow />
                </button>

                {/* Filter & Tools — always labeled and prominent */}
                <div class="flex flex-1 items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFilterSheetOpen(true)}
                    class={`relative inline-flex h-6 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-colors active:scale-95 ${
                      filterCount() > 0
                        ? "border-main bg-main text-white shadow-sm"
                        : "border-main/30 bg-main/8 text-main hover:bg-main/15 dark:border-main/35 dark:bg-main/15"
                    }`}
                  >
                    <Filter class="h-3.5 w-3.5 shrink-0" />
                    <span>فلترة</span>
                    <Show when={filterCount() > 0}>
                      <span class="bg-secondary flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black text-slate-950 tabular-nums">
                        {filterCount()}
                      </span>
                    </Show>
                  </button>

                  <button
                    type="button"
                    onClick={() => setToolsSheetOpen(true)}
                    class="inline-flex h-6 items-center gap-1.5 rounded-full border border-line-light bg-chip-light/80 px-3.5 text-xs font-bold text-ink-light transition-colors hover:bg-chip-light active:scale-95 dark:border-line-dark dark:bg-chip-dark dark:text-ink-dark dark:hover:bg-lighter-dark-2"
                  >
                    <Wrench class="h-3.5 w-3.5 shrink-0" />
                    <span>أدوات</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setAudio(!audioEnabled())}
                  aria-label={audioEnabled() ? "كتم الصوت" : "تشغيل الصوت"}
                  title={audioEnabled() ? "كتم الصوت" : "تشغيل الصوت"}
                  class={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors active:scale-95 ${
                    audioEnabled()
                      ? "text-main bg-main/10 hover:bg-main/15"
                      : "text-ink-muted-light hover:bg-chip-light hover:text-ink-light dark:text-ink-muted-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
                  }`}
                >
                  <Show
                    when={audioEnabled()}
                    fallback={<VolumeX class="h-4.5 w-4.5" />}
                  >
                    <Volume2 class="h-4.5 w-4.5" />
                  </Show>
                </button>
              </div>

              {/* Row 2: Progress Counter | Subject Title (desktop only) | Timer */}
              <div class="mt-2 flex items-center justify-between gap-2">
                {/* Counter */}
                <div class="flex items-center gap-2 text-xs font-semibold tabular-nums">
                  <Show
                    when={orderedQs().length > 0}
                    fallback={
                      <span class="text-ink-muted-light dark:text-ink-muted-dark">
                        0 / 0
                      </span>
                    }
                  >
                    <span
                      dir="ltr"
                      class="rounded-full bg-chip-light px-2.5 py-0.5 text-ink-light dark:bg-chip-dark dark:text-ink-dark"
                    >
                      {activeIndex() + 1} / {orderedQs().length}
                    </span>
                  </Show>
                </div>

                {/* Subtle subject title on wider screens only */}
                <span class="text-ink-muted-light dark:text-ink-muted-dark hidden truncate text-center text-xs font-semibold sm:inline-block">
                  {subjectName()}
                </span>

                {/* Timer */}
                <Show when={orderedQs().length > 0 && timeLeft() > 0}>
                  <div class="flex justify-end">
                    <div
                      class={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums transition-colors ${
                        isLowTime()
                          ? "bg-warn/12 text-warn animate-pulse"
                          : isPaused()
                            ? "bg-chip-light text-ink-muted-light dark:bg-chip-dark dark:text-ink-muted-dark"
                            : "bg-secondary/12 text-secondary"
                      }`}
                    >
                      <Clock class="h-3.5 w-3.5" />
                      <span>{formatTime()}</span>
                      <button
                        type="button"
                        onClick={() => setIsPaused((p) => !p)}
                        aria-label={isPaused() ? "استئناف المؤقت" : "إيقاف المؤقت"}
                        title={isPaused() ? "استئناف" : "إيقاف مؤقت"}
                        class="rounded-full p-0.5 transition-colors hover:bg-black/10 active:scale-90 dark:hover:bg-white/10"
                      >
                        <Show
                          when={isPaused()}
                          fallback={<Pause class="h-3.5 w-3.5 fill-current" />}
                        >
                          <Play class="h-3.5 w-3.5 fill-current" />
                        </Show>
                      </button>
                    </div>
                  </div>
                </Show>
              </div>

              {/* Hard-Stop Sequential Progress Bar with GPU-composited marker */}
              <div class="bg-darker-light-2 dark:bg-lighter-dark-2 relative mt-2.5 h-2 w-full overflow-hidden rounded-full">
                <div
                  class="h-full w-full"
                  style={{ background: progressGradient() }}
                />
                <Show when={orderedQs().length > 0}>
                  <div
                    aria-hidden="true"
                    class="pointer-events-none absolute inset-0 transition-transform duration-200 ease-out will-change-transform"
                    style={{
                      transform: `translate3d(-${currentMarkerPercent()}%, 0, 0)`,
                    }}
                  >
                    <span class="bg-ink-light dark:bg-ink-dark ring-surface-light dark:ring-base-dark absolute top-1/2 right-0 h-2.5 w-2.5 translate-x-1/2 -translate-y-1/2 rounded-full ring-2" />
                  </div>
                </Show>
              </div>
            </div>
          </header>

          {/* Main Quiz Feed Area */}
          <main class="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4">
            <Show when={filterResult()} fallback={<LoadingSpinner inline />}>
              <Show
                when={orderedQs().length > 0}
                fallback={
                  <div class="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
                    <div class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark flex h-16 w-16 items-center justify-center rounded-2xl">
                      <Filter class="h-8 w-8" />
                    </div>
                    <div class="space-y-1">
                      <h2 class="text-base font-bold">
                        لا توجد أسئلة مطابقة للفلتر
                      </h2>
                      <p class="max-w-xs text-xs text-ink-soft-light dark:text-ink-soft-dark">
                        جرّب تعديل خيارات الفلترة لعرض المزيد من أسئلة المادة.
                      </p>
                    </div>
                    <Show when={filterCount() > 0}>
                      <button
                        type="button"
                        onClick={resetFilters}
                        class="bg-main mt-1 inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-90 active:scale-95"
                      >
                        <RotateCcw class="h-3.5 w-3.5" />
                        <span>إعادة ضبط الفلاتر</span>
                      </button>
                    </Show>
                  </div>
                }
              >
                <QuizFeed
                  questions={orderedQs()}
                  passageMap={passageMap()}
                  sectionNames={sectionNames()}
                  answeredMap={answeredMap}
                  activeIndex={activeIndex()}
                  onSelect={handleOptionSelect}
                  onIndexChange={(idx) => {
                    setHasManualIndex(true);
                    setQuizState((draft) => {
                      draft.index = idx;
                    });
                  }}
                />
              </Show>
            </Show>
          </main>

          {/* Sheets */}
          <QuizFilterSheet
            subject={subject()}
            sections={sectionData()}
            open={filterSheetOpen()}
            filters={filters()}
            onChange={setFilters}
            onClose={() => setFilterSheetOpen(false)}
          />
          <QuizToolsSheet
            open={toolsSheetOpen()}
            hasCurrentQuestion={Boolean(currentQuestion())}
            onSolveCurrent={handleSolveCurrent}
            onResetCurrent={handleResetCurrent}
            onSolveAll={handleSolveAll}
            onClearAll={handleClearAll}
            onClose={() => setToolsSheetOpen(false)}
          />

          {/* Footer (only render when there is an active question) */}
          <Show when={currentQuestion()}>
            {(q) => (
              <div class="shrink-0 border-t border-line-light/70 bg-surface-light/95 dark:border-line-dark/70 dark:bg-base-dark/95">
                <div class="mx-auto max-w-3xl">
                  <QuizFooter
                    currentQuestion={q()}
                    passage={currentPassage()?.content}
                    userAnswer={currentUserAnswer()}
                    subjectId={subject()}
                    onQuestionChanged={handleQuestionChanged}
                    canFinish={isLastAnswered()}
                    onFinish={finishQuiz}
                  />
                </div>
              </div>
            )}
          </Show>
        </div>
      </Show>
    </Loading>
  );
}

function LoadingSpinner(props: { inline?: boolean }) {
  return (
    <div
      dir="rtl"
      class={`flex flex-col items-center justify-center gap-2.5 text-sm text-ink-muted-light dark:text-ink-muted-dark ${
        props.inline
          ? "flex-1 py-16"
          : "bg-base-light dark:bg-main-dark h-screen h-dvh"
      }`}
    >
      <Loader2 class="text-main h-6 w-6 animate-spin" />
      <span>جاري تحميل الأسئلة...</span>
    </div>
  );
}