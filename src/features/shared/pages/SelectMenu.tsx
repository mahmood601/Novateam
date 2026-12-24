import {
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  onSettled,
  refresh,
  Show,
} from "solid-js";
import { useParams } from "@solidjs/router";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Flame,
  Heart,
  Inbox,
  LoaderCircle,
  Play,
} from "@lucide/solid";
import { Tabs } from "@kobalte/core/tabs";
import {
  getFavorites,
  syncAndGetSections,
} from "../../quizzes/services/local/indexeddb";
import { preloadLectureRenderer } from "../../lectures/lib/lectureContentHtml";
import { clearPosition, loadPosition, loadProgress } from "../../lectures/lib/lectureResume";

// Warms the lecture page chunk (small) as soon as the browser is idle.
const preloadLecturePage = () =>
  void import("../../lectures/pages/LectureViewPage");

// ─── Lecture completion persistence (per subject, per device) ────────────────

const doneKey = (subjectId: string) => `nova:lecture-done:${subjectId}`;
const AUTO_COMPLETE_PERCENT = 95;

function readCompletedIds(subjectId: string): number[] {
  try {
    const raw = localStorage.getItem(doneKey(subjectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is number => typeof id === "number")
      : [];
  } catch {
    return [];
  }
}

function writeCompletedIds(subjectId: string, ids: number[]) {
  try {
    localStorage.setItem(doneKey(subjectId), JSON.stringify(ids));
  } catch {
    /* storage full / blocked */
  }
}

export default function SelectMenu() {
  const params = useParams<{ subject: string }>();
  const subject = () => params.subject;

  // Solid 2.0 async memos
  const sections = createMemo(() => syncAndGetSections(subject()));
  const favorites = createMemo(() => getFavorites(subject()));

  const seasons = createMemo(
    () =>
      sections()
        ?.filter((s) => s.type === "season" && s.name !== "غير مصنف")
        .sort((a, b) => +a.value - +b.value) ?? [],
  );

  const favoriteCount = createMemo(() => favorites()?.length ?? 0);
  const [activeIndex, setActiveIndex] = createSignal<number | null>(null);

  // Per-subject completed lectures (no createEffect needed — pure derivation)
  const [doneBySubject, setDoneBySubject] = createSignal<
    Record<string, number[]>
  >({});

  const completedIds = createMemo(() => {
    const subj = subject();
    return doneBySubject()[subj] ?? readCompletedIds(subj);
  });

  const completedSet = createMemo(() => new Set(completedIds()));

const [progressVersion, setProgressVersion] = createSignal(0);

  const toggleCompleted = (seasonId: number) => {
    const subj = subject();
    const currentlyDone = getStatus(seasonId).isDone;
    const current = completedIds();

    if (currentlyDone) {
      const next = current.filter((id) => id !== seasonId);
      setDoneBySubject((prev) => ({ ...prev, [subj]: next }));
      writeCompletedIds(subj, next);
      clearPosition(subj, seasonId);
      setProgressVersion((v) => v + 1);
    } else {
      const next = current.includes(seasonId) ? current : [...current, seasonId];
      setDoneBySubject((prev) => ({ ...prev, [subj]: next }));
      writeCompletedIds(subj, next);
    }
  };

  // Read saved scroll percentage (0–100) and legacy started status per lecture
  const lectureProgressMap = createMemo(() => {
    progressVersion();
    const subj = subject();
    const map = new Map<
      number,
      { percent: number | null; hasPosition: boolean }
    >();
    for (const s of seasons()) {
      const hasPosition = loadPosition(subj, s.id) !== null;
      const percent = loadProgress(subj, s.id);
      map.set(s.id, { percent, hasPosition });
    }
    return map;
  });

  const getStatus = (seasonId: number) => {
    const manuallyDone = completedSet().has(seasonId);
    const info = lectureProgressMap().get(seasonId);
    const savedPercent = info?.percent ?? null;
    const isDone =
      manuallyDone ||
      (savedPercent !== null && savedPercent >= AUTO_COMPLETE_PERCENT);
    const displayPercent = isDone ? 100 : (savedPercent ?? 0);
    const isStarted = !isDone && (info?.hasPosition || displayPercent > 0);
    return { isDone, isStarted, savedPercent, displayPercent };
  };

  const completedCount = createMemo(
    () => seasons().filter((s) => getStatus(s.id).isDone).length,
  );

  const inProgressCount = createMemo(
    () => seasons().filter((s) => getStatus(s.id).isStarted).length,
  );

  // Average progress across all lectures (so a lecture at 50% counts as 50%)
  const progressPercent = createMemo(() => {
    const list = seasons();
    if (list.length === 0) return 0;
    const sum = list.reduce(
      (acc, s) => acc + getStatus(s.id).displayPercent,
      0,
    );
    return Math.round(sum / list.length);
  });

  onSettled(() => {
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(preloadLecturePage);
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(preloadLecturePage, 800);
    return () => clearTimeout(id);
  });

  const favoritesFallbackBox = (
    <SectionBox
      text="المفضلة"
      subtitle="الأسئلة التي حفظتها للمراجعة لاحقاً"
      icon={<Heart class="size-5" />}
      iconClass="bg-rose-500/15 text-rose-500"
      index={1}
      activeIndex={activeIndex}
      setActiveIndex={setActiveIndex}
      dropdown={false}
      link={`/${subject()}/favorite`}
    />
  );

  return (
    <div
      dir="rtl"
      class="bg-main-light dark:bg-main-dark flex h-dvh w-full justify-center overflow-hidden px-4 pt-20"
    >
      <Tabs
        defaultValue="quizzes"
        class="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col"
      >
        {/* Segmented Tab Bar */}
        <Tabs.List class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark relative mb-5 grid w-full shrink-0 grid-cols-2 rounded-2xl border p-1.5 shadow-sm">
          <Tabs.Indicator class="bg-main absolute top-1.5 bottom-1.5 left-0 rounded-2xl shadow-sm transition-all duration-300 ease-out" />
          <Tabs.Trigger
            value="quizzes"
            class="text-ink-soft-light dark:text-ink-soft-dark relative z-10 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors data-[selected]:text-white"
          >
            <ClipboardList class="size-4 shrink-0" />
            <span>أسئلة الدورات</span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="lectures"
            class="group text-ink-soft-light dark:text-ink-soft-dark relative z-10 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors data-[selected]:text-white"
          >
            <BookOpen class="size-4 shrink-0" />
            <span>المحاضرات</span>
            <Loading fallback={null}>
              <Errored fallback={null}>
                <Show when={seasons().length > 0}>
                  <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums group-data-[selected]:bg-white/20 group-data-[selected]:text-white">
                    {completedCount()}/{seasons().length}
                  </span>
                </Show>
              </Errored>
            </Loading>
          </Tabs.Trigger>
        </Tabs.List>

        {/* Quizzes Tab */}
        <Tabs.Content
          value="quizzes"
          class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pt-2 pb-[calc(6rem+env(safe-area-inset-bottom))]"
        >
          {/* Start Quiz */}
          <SectionBox
            text="ابدأ الاختبار"
            subtitle="كل الفصول والدورات مع إمكانية الفلترة داخل الاختبار"
            icon={<Play class="size-5" />}
            iconClass="bg-main/15 text-main"
            index={0}
            activeIndex={activeIndex}
            setActiveIndex={setActiveIndex}
            dropdown={false}
            link={`/${subject()}/quiz`}
          />

          {/* Favorites */}
          <Loading fallback={favoritesFallbackBox}>
            <Errored fallback={favoritesFallbackBox}>
              <SectionBox
                text="المفضلة"
                subtitle="الأسئلة التي حفظتها للمراجعة لاحقاً"
                badge={favoriteCount() > 0 ? `${favoriteCount()}` : undefined}
                icon={<Heart class="size-5" />}
                iconClass="bg-rose-500/15 text-rose-500"
                index={1}
                activeIndex={activeIndex}
                setActiveIndex={setActiveIndex}
                dropdown={true}
              >
                <Show
                  when={favoriteCount() > 0}
                  fallback={
                    <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center gap-2 py-4 text-center text-sm">
                      <Inbox class="size-5 opacity-70" />
                      <p>لا توجد أسئلة مفضلة لهذه المادة بعد</p>
                    </div>
                  }
                >
                  <a
                    href={`/${subject()}/favorite`}
                    class="bg-main inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-95"
                  >
                    <Heart class="size-4" />
                    <span class="tabular-nums">
                      ابدأ مراجعة {favoriteCount()} سؤال بالمفضلة
                    </span>
                  </a>
                </Show>
              </SectionBox>
            </Errored>
          </Loading>

          {/* Weak / Hard Questions */}
          <SectionBox
            text="الأسئلة الصعبة"
            subtitle="ركّز على الأسئلة التي أخطأت فيها سابقاً"
            icon={<Flame class="size-5" />}
            iconClass="bg-amber-500/15 text-amber-500"
            index={2}
            activeIndex={activeIndex}
            setActiveIndex={setActiveIndex}
            dropdown={false}
            link={`/${subject()}/weak`}
          />
        </Tabs.Content>

        {/* Lectures Tab */}
        <Tabs.Content
          value="lectures"
          class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pt-2 pb-[calc(6rem+env(safe-area-inset-bottom))]"
        >
          <Loading
            fallback={
              <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-12 text-sm">
                <LoaderCircle class="text-main size-6 animate-spin" />
                <span>جاري تحميل المحاضرات...</span>
              </div>
            }
          >
            <Errored
              fallback={(_error, reset) => (
                <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col items-center justify-center gap-2 rounded-3xl border py-12 text-center text-sm text-red-500">
                  <p>تعذر تحميل المحاضرات</p>
                  <button
                    type="button"
                    onClick={() => void refresh(sections).then(reset)}
                    class="rounded-full bg-red-500/10 px-3 py-1 text-xs font-bold text-red-600 dark:text-red-400"
                  >
                    إعادة المحاولة
                  </button>
                </div>
              )}
            >
              <Show
                when={seasons().length > 0}
                fallback={
                  <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-3 rounded-3xl border py-14 text-center">
                    <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                      <Inbox class="size-5 opacity-70" />
                    </div>
                    <p class="text-sm font-medium">
                      لا توجد محاضرات متاحة حالياً
                    </p>
                  </div>
                }
              >
                {/* ملخص التقدم في المحاضرات */}
                <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark mb-0.5 flex flex-col gap-2.5 rounded-2xl border p-4 shadow-sm">
                  <div class="flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <p class="text-ink-light dark:text-ink-dark text-sm font-bold">
                        تقدمك في المحاضرات
                      </p>
                      <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-xs tabular-nums">
                        أتممت {completedCount()} من {seasons().length} محاضرة
                        <Show when={inProgressCount() > 0}>
                          <span> · {inProgressCount()} قيد القراءة</span>
                        </Show>
                      </p>
                    </div>
                    <span class="bg-main/10 text-main shrink-0 rounded-full px-2.5 py-1 text-xs font-black tabular-nums">
                      {progressPercent()}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="نسبة إنجاز المحاضرات"
                    aria-valuenow={progressPercent()}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    class="bg-chip-light dark:bg-chip-dark h-2 w-full overflow-hidden rounded-full"
                  >
                    <div
                      class="bg-main h-full rounded-full transition-all duration-300 ease-out"
                      style={{ width: `${progressPercent()}%` }}
                    />
                  </div>
                </div>

                {/* قائمة المحاضرات مع دائرة التقدم وزر الإتمام */}
                <For each={seasons()}>
                  {(section, index) => {
                    const status = () => getStatus(section.id);
                    const isDone = () => status().isDone;
                    const isStarted = () => status().isStarted;
                    const percent = () => status().displayPercent;
                    const hasSavedPercent = () =>
                      status().savedPercent !== null;

                    return (
                      <div
                        class={[
                          "group bg-surface-light dark:bg-surface-dark flex w-full items-center gap-2 rounded-2xl border p-2.5 pr-3 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md",
                          {
                            "border-true/35 bg-true/[0.03]": isDone(),
                            "border-line-light dark:border-line-dark hover:border-main/60":
                              !isDone(),
                          },
                        ]}
                      >
                        <button
                          type="button"
                          onClick={() => toggleCompleted(section.id)}
                          aria-pressed={isDone()}
                          aria-label={
                            isDone()
                              ? `إلغاء تحديد ${section.name} كمكتملة`
                              : `تحديد ${section.name} كمكتملة`
                          }
                          title={
                            isDone() ? "مكتملة (اضغط للإلغاء)" : "تحديد كمكتملة"
                          }
                          class="relative flex size-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95"
                        >
                          <ProgressRing
                            percent={percent()}
                            isDone={isDone()}
                            isStarted={isStarted()}
                            hasSavedPercent={hasSavedPercent()}
                          />
                        </button>

                        <a
                          href={`/${subject()}/lectures/${section.id}`}
                          onPointerEnter={preloadLectureRenderer}
                          onTouchStart={preloadLectureRenderer}
                          class="flex min-w-0 flex-1 items-center gap-3 py-1.5 text-right"
                        >
                          <span
                            class={[
                              "flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold tabular-nums",
                              {
                                "bg-true/10 text-true": isDone(),
                                "bg-main/10 text-main": !isDone(),
                              },
                            ]}
                          >
                            {section.value || index() + 1}
                          </span>
                          <div class="min-w-0 flex-1">
                            <p
                              class={[
                                "min-w-0 truncate text-sm leading-6 font-bold",
                                {
                                  "text-ink-soft-light dark:text-ink-soft-dark":
                                    isDone(),
                                  "text-ink-light dark:text-ink-dark":
                                    !isDone(),
                                },
                              ]}
                            >
                              {section.name}
                            </p>

                            <Show when={isDone() || isStarted()}>
                              <p
                                class={[
                                  "mt-0.5 text-[11px] font-bold tabular-nums",
                                  {
                                    "text-true": isDone(),
                                    "text-main": !isDone(),
                                  },
                                ]}
                              >
                                {isDone()
                                  ? "مكتملة · 100%"
                                  : hasSavedPercent()
                                    ? `${percent()}% من المحاضرة`
                                    : "قيد القراءة"}
                              </p>
                            </Show>
                          </div>
                          <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark group-hover:text-main ml-1 size-5 shrink-0 transition-transform duration-200 group-hover:-translate-x-0.5" />
                        </a>
                      </div>
                    );
                  }}
                </For>
              </Show>
            </Errored>
          </Loading>
        </Tabs.Content>
      </Tabs>
    </div>
  );
}

// ─── ProgressRing ─────────────────────────────────────────────────────────────

const RING_RADIUS = 15;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function ProgressRing(props: {
  percent: number;
  isDone: boolean;
  isStarted: boolean;
  hasSavedPercent: boolean;
}) {
  const clamped = () => Math.max(0, Math.min(100, props.percent));
  const dashOffset = () => RING_CIRCUMFERENCE * (1 - clamped() / 100);

  return (
    <div
      class={[
        "relative flex size-9 items-center justify-center rounded-full transition-colors",
        {
          "bg-true/10 text-true": props.isDone,
          "hover:bg-chip-light dark:hover:bg-chip-dark": !props.isDone,
        },
      ]}
    >
      <svg
        viewBox="0 0 36 36"
        class="size-9 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="18"
          cy="18"
          r={RING_RADIUS}
          fill="none"
          stroke-width="2.5"
          class="stroke-line-light dark:stroke-line-dark"
        />
        <Show when={props.isDone || (props.isStarted && props.hasSavedPercent)}>
          <circle
            cx="18"
            cy="18"
            r={RING_RADIUS}
            fill="none"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-dasharray={`${RING_CIRCUMFERENCE}`}
            stroke-dashoffset={`${dashOffset()}`}
            class={[
              "transition-[stroke-dashoffset] duration-300 ease-out",
              {
                "stroke-true": props.isDone,
                "stroke-main": !props.isDone,
              },
            ]}
          />
        </Show>
      </svg>

      <span class="absolute inset-0 flex items-center justify-center">
        <Show
          when={props.isDone}
          fallback={
            <Show
              when={props.isStarted}
              fallback={null}
            >
              <Show
                when={props.hasSavedPercent}
                fallback={<span class="bg-main size-2 rounded-full" />}
              >
                <span class="text-main text-[9px] font-black tabular-nums">
                  {Math.round(clamped())}%
                </span>
              </Show>
            </Show>
          }
        >
          <Check class="size-4 stroke-[3]" />
        </Show>
      </span>
    </div>
  );
}

// ─── SectionBox ───────────────────────────────────────────────────────────────

function SectionBox(props: {
  text: string;
  subtitle?: string;
  badge?: string;
  icon: JSX.Element;
  iconClass: string;
  index: number;
  activeIndex: () => number | null;
  setActiveIndex: (i: number | null) => void;
  dropdown: boolean;
  link?: string;
  children?: JSX.Element;
}) {
  const isActive = () => props.activeIndex() === props.index;

  const content = (
    <div class="flex w-full items-center gap-3.5 text-right">
      <span
        class={[
          "flex size-11 shrink-0 items-center justify-center rounded-2xl",
          props.iconClass,
        ]}
      >
        {props.icon}
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <p class="text-ink-light dark:text-ink-dark truncate text-base font-bold">
            {props.text}
          </p>
          <Show when={props.badge}>
            <span class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-full px-2 py-0.5 text-xs font-bold tabular-nums">
              {props.badge}
            </span>
          </Show>
        </div>
        <Show when={props.subtitle}>
          <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-xs leading-5">
            {props.subtitle}
          </p>
        </Show>
      </div>
      <Show
        when={props.dropdown}
        fallback={
          <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark group-hover:text-main size-5 shrink-0 transition-transform duration-200 group-hover:-translate-x-0.5" />
        }
      >
        <ChevronDown
          class={[
            "text-ink-muted-light dark:text-ink-muted-dark size-5 shrink-0 transition-transform duration-200",
            { "rotate-180": isActive() },
          ]}
        />
      </Show>
    </div>
  );

  return (
    <div class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark hover:border-main/60 w-full overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <Show
        when={!props.dropdown}
        fallback={
          <>
            <button
              type="button"
              onClick={() =>
                props.setActiveIndex(isActive() ? null : props.index)
              }
              class="w-full p-4"
              aria-expanded={isActive()}
            >
              {content}
            </button>
            <div
              class="grid transition-all duration-200 ease-out"
              style={{
                "grid-template-rows": isActive() ? "1fr" : "0fr",
              }}
            >
              <div class="overflow-hidden">
                <div class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark m-3 mt-0 rounded-2xl border p-3">
                  <Show when={isActive()}>{props.children}</Show>
                </div>
              </div>
            </div>
          </>
        }
      >
        <a
          href={props.link!}
          onClick={() => props.setActiveIndex(isActive() ? null : props.index)}
          class="block w-full p-4"
        >
          {content}
        </a>
      </Show>
    </div>
  );
}