import { useBeforeLeave, useParams } from "@solidjs/router";
import {
  createEffect,
  createMemo,
  createProjection,
  createSignal,
  Loading,
  onSettled,
  reconcile,
  refresh,
  Show,
  snapshot,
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
  getSubjectsOfflineFirst,
  syncPassagesOfflineFirst,
  getPassagesForSubject,
  type Question,
  type Passage,
} from "../services/local/indexeddb";
import { syncAndGetSections } from "../services/local/indexeddb/sections";
import type { CachedSection } from "../types/cached-section";
import {
  getQuestionsWithFilters,
  getAnswersWithFilters,
  getQuestionById,
  deleteAnswerById,
  deleteAnswersByIds,
  filtersFromLegacySection,
  filtersKey,
  activeFilterCount,
  type QuizFilters,
} from "../services/local/indexeddb/quizFilters";
import { useAudio } from "../../shared/hooks/useAudio";
import QuizFilterSheet from "../components/QuizFilterSheet";
import QuizToolsSheet from "../components/QuizToolsSheet";
import { quizState, setQuizState } from "../utils/quizStore";
import QuizFeed from "../components/QuizFeed";
import Result from "../components/Result";
import { recordActivityToday } from "../services/local/streak";
import { toast } from "solid-sonner";
import QuizFooter from "../components/QuizFooter";
import RightArrow from "@/features/shared/components/Icons/RightArrow";

const EMPTY_FILTERS: QuizFilters = {
  seasons: [],
  years: [],
  onlyFavorites: false,
  onlyWeak: false,
} as QuizFilters;

export default function Quiz() {
  const params = useParams();
  const subject = () => params.subject ?? "";
  const section = () => params.section ?? "";

  // Timer state
  const [timeLeft, setTimeLeft] = createSignal(0);
  const [isPaused, setIsPaused] = createSignal(false);

  const { audioEnabled, setAudio, playSound } = useAudio();

  onSettled(() => {
    const timer = setInterval(() => {
      if (isPaused()) return;
      if (
        orderedQs().length === 0 ||
        (quizState.index === orderedQs().length - 1 &&
          quizState.isOptionDisabled)
      ) {
        return;
      }

      const current = timeLeft();
      if (current <= 0) return;
      if (current === 60) {
        toast.warning("⏰ بقيت دقيقة واحدة!", { duration: 3000 });
      }
      setTimeLeft(current - 1);
      if (current - 1 <= 0) {
        addAnswersToProgress(snapshot(quizState.userAnswers));
        setQuizState((draft) => {
          draft.showResult = true;
        });
      }
    }, 1000);

    return () => clearInterval(timer);
  });

  const formatTime = () => {
    const m = Math.floor(timeLeft() / 60);
    const s = timeLeft() % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const isLowTime = () => timeLeft() > 0 && timeLeft() <= 60;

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
      const yearKey = localStorage.getItem("year") ?? "";
      const subjects = await getSubjectsOfflineFirst(yearKey);
      return subjects.find((item) => item.id === subjectId);
    },
    { loadingValue: undefined },
  );
  const subjectName = () => subjectInfo()?.name ?? subject();

  // Session key per subject + filter combination
  const SESSION_KEY = createMemo(
    () => `quiz_index_${subject()}_${filtersKey(filters())}`,
  );

  const loadPersistedAnswers = async (
    targetSubject: string,
    targetFilters: QuizFilters,
    resetIndexTo?: number,
  ) => {
    setQuizState((draft) => {
      if (resetIndexTo !== undefined) draft.index = resetIndexTo;
      draft.selectedOption = 7;
      draft.isOptionDisabled = false;
      draft.userAnswers.splice(0);
    });
    const persisted = await getAnswersWithFilters(targetSubject, targetFilters);
    setQuizState((draft) => {
      reconcile(persisted as any, "$id")(draft.userAnswers);
    });
  };

  onSettled(() => {
    const saved = parseInt(sessionStorage.getItem(SESSION_KEY()) ?? "0", 10);
    setQuizState((draft) => {
      draft.showResult = false;
    });
    void loadPersistedAnswers(subject(), filters(), saved > 0 ? saved : 0);
  });

  createEffect(
    () => ({
      key: SESSION_KEY(),
      subjectId: subject(),
      activeFilters: filters(),
    }),
    ({ key, subjectId, activeFilters }) => {
      const saved = parseInt(sessionStorage.getItem(key) ?? "0", 10);
      void loadPersistedAnswers(subjectId, activeFilters, saved > 0 ? saved : 0);
    },
    { defer: true },
  );

  createEffect(
    () => ({ key: SESSION_KEY(), index: quizState.index }),
    ({ key, index }) => {
      sessionStorage.setItem(key, String(index));
    },
  );

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const filterResult = createMemo(
    () => getQuestionsWithFilters(subject(), filters()),
    { loadingValue: undefined },
  );
  const [questionOverride, setQuestionOverride] = createSignal<
    Question | undefined
  >();
  const questions = () => {
    const result = filterResult();
    const updated = questionOverride();
    return result?.questions.map((question) =>
      question.$id === updated?.$id ? updated : question,
    );
  };
  const weakAttemptsMap = createMemo(
    () => filterResult()?.weakAttemptsMap ?? new Map<string, number>(),
  );

  createEffect(
    () => filtersKey(filters()),
    () => {
      setQuestionOverride(undefined);
    },
  );

  // ─── Passages (offline-first, pure memo + effect sync) ─────────────────────

  const [passageOverride, setPassageOverride] = createSignal<
    Passage[] | undefined
  >();
  const passages = createMemo<Passage[]>(
    async () => {
      const subjectId = subject();
      const local = await getPassagesForSubject(subjectId);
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
        const local = [...(await getPassagesForSubject(subjectId))].reverse();
        await syncPassagesOfflineFirst(subjectId);
        if (cancelled) return;
        const fresh = [...(await getPassagesForSubject(subjectId))].reverse();
        const same =
          fresh.length === local.length &&
          fresh.every(
            (p, i) => p.$id === local[i]?.$id && p.content === local[i]?.content,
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

  const [sectionOverride, setSectionOverride] = createSignal<
    CachedSection[] | undefined
  >();
  const sections = createMemo<CachedSection[]>(
    () => syncAndGetSections(subject()),
    { loadingValue: [] },
  );

  createEffect(
    () => subject(),
    (subjectId) => {
      let cancelled = false;
      setSectionOverride(undefined);
      void syncAndGetSections(subjectId, (fresh) => {
        if (!cancelled) setSectionOverride(fresh);
      });
      return () => {
        cancelled = true;
      };
    },
  );

  const sectionData = () => sectionOverride() ?? sections();
  const sectionNames = createMemo(
    () => new Map(sectionData().map((s) => [s.id, s.name])),
  );

  // ─── Ordered Questions ──────────────────────────────────────────────────────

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
      if (!passageGroups.has(q.passage_id)) {
        passageGroups.set(q.passage_id, []);
        passageOrder.push(q.passage_id);
      }
      passageGroups.get(q.passage_id)!.push(q);
    }

    return [
      ...passageOrder.flatMap(
        (passageId) => passageGroups.get(passageId) ?? [],
      ),
      ...noPassage,
    ];
  });

  createEffect(
    () => orderedQs().length,
    (len) => {
      setTimeLeft(Math.max(0, (len - 1) * 60));
    },
  );

  const currentQuestion = () => orderedQs()[quizState.index];

  const currentPassage = createMemo(() => {
    const q = currentQuestion();
    if (!q?.passage_id) return null;
    return passageMap().get(q.passage_id) ?? null;
  });

  const answeredMap = createProjection<
    Record<string, { selectedIndex: number; isCorrect: boolean }>
  >(
    (draft) => {
      const seen = new Set<string>();
      for (const a of quizState.userAnswers) {
        seen.add(a.$id);
        const selectedIndex = (a as any).selectedIndex ?? 7;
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

  // Match answer by question ID
  const currentUserAnswer = createMemo(() => {
    const q = currentQuestion();
    if (!q) return undefined;
    return quizState.userAnswers.find((a) => a.$id === q.$id);
  });

  // Hard-stop sequential progress bar (1 DOM node, razor-sharp segments):
  // main = correct, warn = wrong, transparent = unanswered
  const progressGradient = createMemo(() => {
    const qs = orderedQs();
    const total = qs.length;
    if (total === 0) return "none";

    const stops: string[] = [];
    for (let i = 0; i < total; i++) {
      const entry = answeredMap[qs[i].$id];
      const color = !entry
        ? "transparent"
        : entry.isCorrect
          ? "var(--color-main)"
          : "var(--color-warn)";
      const start = ((i / total) * 100).toFixed(3);
      const end = (((i + 1) / total) * 100).toFixed(3);
      stops.push(`${color} ${start}% ${end}%`);
    }

    return `linear-gradient(to left, ${stops.join(", ")})`;
  });

  const currentMarkerPercent = createMemo(() => {
    const total = orderedQs().length;
    if (total <= 0) return 0;
    return Math.min(100, Math.max(0, ((quizState.index + 0.5) / total) * 100));
  });

  // ─── Navigation guard ───────────────────────────────────────────────────────

  useBeforeLeave(() => {
    sessionStorage.removeItem(SESSION_KEY());
    addAnswersToProgress(snapshot(quizState.userAnswers));
  });

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const buildAnswerRecord = (q: Question, optIdx: number, content: string) => ({
    $id: q.$id,
    subject: subject(),
    season_id: q.season_id,
    year_id: q.year_id,
    state: true,
    answer: q.correctIndex == optIdx,
    answerContent: content,
    selectedIndex: optIdx,
    answeredAt: Date.now(),
    attempts: 1,
  });

  const handleOptionSelect = (q: Question, optIdx: number, content: string) => {
    const isCorrect = q.correctIndex == optIdx;
    recordActivityToday();
    if (quizState.audioEnabled) playSound(isCorrect);

    setQuizState((draft) => {
      const record = buildAnswerRecord(q, optIdx, content);
      const existingIndex = draft.userAnswers.findIndex((a) => a.$id === q.$id);
      if (existingIndex >= 0) {
        Object.assign(draft.userAnswers[existingIndex], record);
      } else {
        draft.userAnswers.push(record);
      }
      draft.selectedOption = optIdx;
      draft.isOptionDisabled = true;
    });
  };

  const handleSolveCurrent = async () => {
    const q = currentQuestion();
    if (!q) return;
    const record = buildAnswerRecord(
      q,
      q.correctIndex,
      q.options?.[q.correctIndex] ?? "",
    );
    setQuizState((draft) => {
      const existingIndex = draft.userAnswers.findIndex((a) => a.$id === q.$id);
      if (existingIndex >= 0) {
        Object.assign(draft.userAnswers[existingIndex], record);
      } else {
        draft.userAnswers.push(record);
      }
      draft.selectedOption = q.correctIndex;
      draft.isOptionDisabled = true;
    });
    await addAnswersToProgress([record]);
  };

  const handleResetCurrent = async () => {
    const q = currentQuestion();
    if (!q) return;
    setQuizState((draft) => {
      const index = draft.userAnswers.findIndex((a) => a.$id === q.$id);
      if (index >= 0) draft.userAnswers.splice(index, 1);
      draft.selectedOption = 7;
      draft.isOptionDisabled = false;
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
      draft.selectedOption = 7;
      draft.isOptionDisabled = false;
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
      draft.selectedOption = 7;
      draft.isOptionDisabled = false;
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
      setQuizState((draft) => {
        draft.selectedOption = 7;
        draft.isOptionDisabled = false;
      });
      return;
    }

    setQuestionOverride(updated);
    setQuizState((draft) => {
      draft.selectedOption = 7;
      draft.isOptionDisabled = false;
    });
  };

  createEffect(
    () => ({ len: orderedQs().length, index: quizState.index }),
    ({ len, index }) => {
      if (len > 0 && index >= len) {
        setQuizState((draft) => {
          draft.index = len - 1;
        });
      }
    },
  );

  const isLastAnswered = createMemo(() => {
    const qs = orderedQs();
    const last = qs[qs.length - 1];
    return !!last && answeredMap[last.$id] !== undefined;
  });

  const finishQuiz = () => {
    addAnswersToProgress(snapshot(quizState.userAnswers));
    setQuizState((draft) => {
      draft.showResult = true;
    });
  };

  const resetFilters = () => {
    setFilters(filtersFromLegacySection("") || EMPTY_FILTERS);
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
          <header class="shrink-0 border-b border-line-light bg-surface-light/90 backdrop-blur-xl dark:border-line-dark dark:bg-base-dark/90">
            <div class="mx-auto max-w-3xl px-4 pt-3 pb-2.5">
              {/* Row 1: Back | Subject Title | Audio Toggle */}
              <div class="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => history.back()}
                  aria-label="رجوع"
                  class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-soft-light transition hover:bg-chip-light hover:text-ink-light active:scale-95 dark:text-ink-soft-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
                >
                  <RightArrow />
                </button>

                <h1 class="truncate text-center text-base font-bold sm:text-lg">
                  {subjectName()}
                </h1>

                <button
                  type="button"
                  onClick={() => setAudio(!audioEnabled())}
                  aria-label={audioEnabled() ? "كتم الصوت" : "تشغيل الصوت"}
                  title={audioEnabled() ? "كتم الصوت" : "تشغيل الصوت"}
                  class={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition active:scale-95 ${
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

              {/* Row 2: Progress Counter | Filter & Tools | Timer */}
              <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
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
                    <span class="rounded-full bg-chip-light px-2.5 py-1 text-ink-light dark:bg-chip-dark dark:text-ink-dark">
                      {quizState.index + 1} / {orderedQs().length}
                    </span>
                  </Show>
                </div>

                {/* Filter & Tools */}
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilterSheetOpen(true)}
                    class={`relative inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition active:scale-95 ${
                      filterCount() > 0
                        ? "border-main bg-main text-white shadow-sm"
                        : "border-line-light bg-surface-light text-ink-soft-light hover:bg-chip-light dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark dark:hover:bg-chip-dark"
                    }`}
                  >
                    <Filter class="h-3 w-3" />
                    <span>فلترة</span>
                    <Show when={filterCount() > 0}>
                      <span class="bg-secondary flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black text-white tabular-nums">
                        {filterCount()}
                      </span>
                    </Show>
                  </button>

                  <button
                    type="button"
                    onClick={() => setToolsSheetOpen(true)}
                    class="inline-flex items-center gap-1.5 rounded-full border border-line-light bg-surface-light px-3 py-1 text-xs font-semibold text-ink-soft-light transition hover:bg-chip-light active:scale-95 dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark dark:hover:bg-chip-dark"
                  >
                    <Wrench class="h-3 w-3" />
                    <span>أدوات</span>
                  </button>
                </div>

                {/* Timer */}
                <Show when={orderedQs().length > 0 && timeLeft() > 0}>
                  <div
                    class={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums transition ${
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
                      class="rounded-full p-0.5 transition hover:bg-black/10 active:scale-90 dark:hover:bg-white/10"
                    >
                      <Show
                        when={isPaused()}
                        fallback={<Pause class="h-3.5 w-3.5 fill-current" />}
                      >
                        <Play class="h-3.5 w-3.5 fill-current" />
                      </Show>
                    </button>
                  </div>
                </Show>
              </div>

              {/* Hard-Stop Sequential Progress Bar */}
              <div class="bg-darker-light-2 dark:bg-lighter-dark-2 relative mt-2.5 h-2 w-full overflow-hidden rounded-full">
                <div
                  class="h-full w-full transition-all duration-300 ease-out"
                  style={{ background: progressGradient() }}
                />
                <Show when={orderedQs().length > 0}>
                  <span
                    aria-hidden="true"
                    class="bg-ink-light dark:bg-ink-dark ring-surface-light dark:ring-base-dark pointer-events-none absolute top-1/2 h-2.5 w-2.5 translate-x-1/2 -translate-y-1/2 rounded-full ring-2 transition-all duration-200"
                    style={{ right: `${currentMarkerPercent()}%` }}
                  />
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
                        class="bg-main mt-1 inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 active:scale-95"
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
                  subject={subject()}
                  subjectName={subjectName()}
                  answeredMap={answeredMap}
                  weakAttemptsMap={weakAttemptsMap()}
                  startIndex={quizState.index}
                  onSelect={handleOptionSelect}
                  onIndexChange={(idx) =>
                    setQuizState((draft) => {
                      draft.index = idx;
                    })
                  }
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
            hasCurrentQuestion={!!currentQuestion()}
            onSolveCurrent={handleSolveCurrent}
            onResetCurrent={handleResetCurrent}
            onSolveAll={handleSolveAll}
            onClearAll={handleClearAll}
            onClose={() => setToolsSheetOpen(false)}
          />

          {/* Footer (only render when there is an active question) */}
          <Show when={currentQuestion()}>
            <div class="shrink-0 border-t border-line-light/70 bg-surface-light/95 backdrop-blur-xl dark:border-line-dark/70 dark:bg-base-dark/95">
              <div class="mx-auto max-w-3xl">
                <QuizFooter
                  isDisabled={quizState.isOptionDisabled}
                  currentQuestion={currentQuestion()}
                  passage={currentPassage()?.content}
                  userAnswer={currentUserAnswer()}
                  subjectId={subject()}
                  onQuestionChanged={handleQuestionChanged}
                  canFinish={isLastAnswered()}
                  onFinish={finishQuiz}
                />
              </div>
            </div>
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