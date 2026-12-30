import {
  createMemo,
  createSignal,
  onSettled,
  For,
  Show,
  type Setter,
} from "solid-js";
import { getQuizTagClass } from "../utils/tagColors";
import { useNavigate, useParams } from "@solidjs/router";
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Heart,
  Image as ImageIcon,
  Lightbulb,
  Pencil,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  X,
  XCircle,
} from "@lucide/solid";
import type { Favorite } from "../services/local/indexeddb";
import {
  getFavorites,
  getSeasonName,
  getYearName,
  getPassageById,
  syncPassagesOfflineFirst,
  removeFavorite,
  updateFavoriteNote,
} from "../services/local/indexeddb";
import { toast } from "solid-sonner";
import Loading from "../../shared/components/Loading";
import LeftArrow from "../../shared/components/Icons/LeftArrow";
import RightArrow from "@/features/shared/components/Icons/RightArrow";

type FilterMode = "all" | "notes" | "passages" | "images";
type SortMode = "newest" | "oldest";

function formatSavedDate(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "الآن";
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `منذ ${diffHours} س`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "أمس";
  if (diffDays < 7) return `منذ ${diffDays} أيام`;
  return new Date(timestamp).toLocaleDateString("ar", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function FavoritesPage() {
  const params = useParams();
  const navigate = useNavigate();
  const subject = () => params.subject;

  const [favorites, setFavorites] = createSignal<Favorite[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [refreshing, setRefreshing] = createSignal(false);

  // Search, filter, sort & study mode
  const [searchQuery, setSearchQuery] = createSignal("");
  const [filterMode, setFilterMode] = createSignal<FilterMode>("all");
  const [sortMode, setSortMode] = createSignal<SortMode>("newest");
  const [studyMode, setStudyMode] = createSignal(false);

  async function load(isRefresh = false) {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const favs = await getFavorites(subject());
      setFavorites(favs);
    } catch (err) {
      console.error("load favorites:", err);
      toast.error("فشل تحميل المفضلة");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  onSettled(() => {
    load(false);
  });

  // Counts for filter pills
  const counts = createMemo(() => {
    const all = favorites();
    return {
      all: all.length,
      notes: all.filter((f) => !!f.note?.trim()).length,
      passages: all.filter((f) => !!f.snapshot?.passage_id).length,
      images: all.filter((f) => !!f.snapshot?.image_url).length,
    };
  });

  const filteredFavorites = createMemo(() => {
    const q = searchQuery().trim().toLowerCase();
    const filter = filterMode();
    const sort = sortMode();

    const list = favorites().filter((fav) => {
      if (filter === "notes" && !fav.note?.trim()) return false;
      if (filter === "passages" && !fav.snapshot?.passage_id) return false;
      if (filter === "images" && !fav.snapshot?.image_url) return false;

      if (!q) return true;
      const inQuestion = fav.snapshot?.question?.toLowerCase().includes(q);
      const inNote = fav.note?.toLowerCase().includes(q);
      const inOptions = fav.snapshot?.options?.some((o) =>
        o?.toLowerCase().includes(q),
      );
      const inExplanation = fav.snapshot?.explanation
        ?.toLowerCase()
        .includes(q);
      return !!(inQuestion || inNote || inOptions || inExplanation);
    });

    return [...list].sort((a, b) =>
      sort === "newest" ? b.savedAt - a.savedAt : a.savedAt - b.savedAt,
    );
  });

  const hasActiveFilters = () =>
    searchQuery().trim().length > 0 || filterMode() !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setFilterMode("all");
  };

  return (
    <div
      dir="rtl"
      class="bg-base-light dark:bg-main-dark text-ink-light dark:text-ink-dark min-h-screen"
    >
      {/* Sticky Header */}
      <header class="sticky top-0 z-20 border-b border-line-light bg-surface-light/85 backdrop-blur-xl dark:border-line-dark dark:bg-base-dark/85">
        <div class="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => history.back()}
            aria-label="رجوع"
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-soft-light transition hover:bg-chip-light hover:text-ink-light active:scale-95 dark:text-ink-soft-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
          >
            <RightArrow />
          </button>

          <div class="flex min-w-0 items-center gap-2">
            <Heart class="text-main h-5 w-5 shrink-0 fill-current" />
            <h1 class="truncate text-lg font-bold">المفضلة</h1>
            <Show when={!loading() && favorites().length > 0}>
              <span class="bg-main/10 text-main rounded-full px-2 py-0.5 text-xs font-bold tabular-nums">
                {favorites().length}
              </span>
            </Show>
          </div>

          <button
            type="button"
            onClick={() => load(true)}
            disabled={refreshing() || loading()}
            aria-label="تحديث المفضلة"
            title="تحديث"
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-soft-light transition hover:bg-chip-light hover:text-ink-light active:scale-95 disabled:opacity-50 dark:text-ink-soft-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
          >
            <RefreshCw
              class={`h-4.5 w-4.5 ${refreshing() ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </header>

      <main class="mx-auto max-w-3xl px-4 pt-4 pb-16">
        <Show when={!loading()} fallback={<Loading />}>
          <Show
            when={favorites().length > 0}
            fallback={
              <div class="flex flex-col items-center justify-center gap-4 px-4 py-24 text-center">
                <div class="bg-main/10 text-main flex h-20 w-20 items-center justify-center rounded-3xl">
                  <Heart class="h-10 w-10" />
                </div>
                <div class="space-y-1.5">
                  <h2 class="text-lg font-bold">لا توجد أسئلة في المفضلة بعد</h2>
                  <p class="max-w-xs text-sm leading-relaxed text-ink-soft-light dark:text-ink-soft-dark">
                    اضغط على أيقونة القلب أثناء حل الأسئلة لحفظها هنا مع ملاحظاتك
                    للرجوع إليها سريعاً.
                  </p>
                </div>
                <Show when={subject()}>
                  <button
                    type="button"
                    onClick={() => navigate(`/${subject()}`)}
                    class="bg-main mt-2 rounded-full px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 active:scale-95"
                  >
                    استعرض أسئلة المادة
                  </button>
                </Show>
              </div>
            }
          >
            {/* Search & Study Mode Toolbar */}
            <div class="mb-4 space-y-3">
              <div class="flex items-center gap-2">
                <div class="relative flex-1">
                  <Search class="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-ink-muted-light dark:text-ink-muted-dark" />
                  <input
                    type="text"
                    value={searchQuery()}
                    onInput={(e) => setSearchQuery(e.currentTarget.value)}
                    placeholder="ابحث في الأسئلة أو الملاحظات..."
                    class="w-full rounded-xl border border-line-light bg-surface-light py-2.5 pr-9 pl-9 text-sm text-ink-light placeholder:text-ink-muted-light transition focus:border-main focus:ring-2 focus:ring-main/15 focus:outline-none dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark"
                  />
                  <Show when={searchQuery()}>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="مسح البحث"
                      class="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-full p-1 text-ink-muted-light hover:bg-chip-light hover:text-ink-light dark:text-ink-muted-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
                    >
                      <X class="h-3.5 w-3.5" />
                    </button>
                  </Show>
                </div>

                {/* Sort Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    setSortMode((m) => (m === "newest" ? "oldest" : "newest"))
                  }
                  title={
                    sortMode() === "newest"
                      ? "الترتيب: الأحدث أولاً"
                      : "الترتيب: الأقدم أولاً"
                  }
                  class="flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-line-light bg-surface-light px-3 text-xs font-medium text-ink-soft-light transition hover:bg-chip-light hover:text-ink-light dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark dark:hover:bg-chip-dark dark:hover:text-ink-dark"
                >
                  <ArrowUpDown class="h-3.5 w-3.5" />
                  <span class="hidden sm:inline">
                    {sortMode() === "newest" ? "الأحدث" : "الأقدم"}
                  </span>
                </button>
              </div>

              {/* Filter Chips + Study Mode */}
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-1.5">
                  <FilterChip
                    active={filterMode() === "all"}
                    label="الكل"
                    count={counts().all}
                    onClick={() => setFilterMode("all")}
                  />
                  <Show when={counts().notes > 0}>
                    <FilterChip
                      active={filterMode() === "notes"}
                      label="بملاحظة"
                      count={counts().notes}
                      onClick={() => setFilterMode("notes")}
                    />
                  </Show>
                  <Show when={counts().passages > 0}>
                    <FilterChip
                      active={filterMode() === "passages"}
                      label="مقالات"
                      count={counts().passages}
                      onClick={() => setFilterMode("passages")}
                    />
                  </Show>
                  <Show when={counts().images > 0}>
                    <FilterChip
                      active={filterMode() === "images"}
                      label="بصور"
                      count={counts().images}
                      onClick={() => setFilterMode("images")}
                    />
                  </Show>
                </div>

                {/* Review / Study mode toggle */}
                <button
                  type="button"
                  onClick={() => setStudyMode((v) => !v)}
                  class={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                    studyMode()
                      ? "border-main bg-main text-white shadow-sm"
                      : "border-line-light bg-surface-light text-ink-soft-light hover:border-main/40 hover:text-main dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark"
                  }`}
                >
                  <Show
                    when={studyMode()}
                    fallback={<EyeOff class="h-3.5 w-3.5" />}
                  >
                    <Eye class="h-3.5 w-3.5" />
                  </Show>
                  <span>
                    {studyMode() ? "إظهار الإجابات" : "وضع المراجعة"}
                  </span>
                </button>
              </div>
            </div>

            {/* Results list or filtered empty state */}
            <Show
              when={filteredFavorites().length > 0}
              fallback={
                <div class="rounded-2xl border border-dashed border-line-light bg-surface-light px-4 py-12 text-center dark:border-line-dark dark:bg-surface-dark">
                  <Search class="mx-auto mb-2.5 h-8 w-8 text-ink-muted-light dark:text-ink-muted-dark" />
                  <p class="font-semibold text-ink-light dark:text-ink-dark">
                    لا توجد نتائج مطابقة
                  </p>
                  <p class="mt-1 text-xs text-ink-muted-light dark:text-ink-muted-dark">
                    جرّب كلمة بحث أخرى أو قم بإلغاء التصفية الحالية
                  </p>
                  <Show when={hasActiveFilters()}>
                    <button
                      type="button"
                      onClick={resetFilters}
                      class="bg-main/10 text-main mt-4 rounded-full px-4 py-1.5 text-xs font-semibold transition hover:bg-main/20"
                    >
                      إعادة ضبط الفلاتر
                    </button>
                  </Show>
                </div>
              }
            >
              <ul class="space-y-4">
                <For each={filteredFavorites()}>
                  {(fav) => (
                    <FavBox
                      fav={fav}
                      studyMode={studyMode()}
                      setFavorites={setFavorites}
                    />
                  )}
                </For>
              </ul>
            </Show>
          </Show>
        </Show>
      </main>
    </div>
  );
}

function FilterChip(props: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      class={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
        props.active
          ? "border-main bg-main/10 text-main"
          : "border-line-light bg-surface-light text-ink-soft-light hover:bg-chip-light dark:border-line-dark dark:bg-surface-dark dark:text-ink-soft-dark dark:hover:bg-chip-dark"
      }`}
    >
      <span>{props.label}</span>
      <span
        class={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
          props.active
            ? "bg-main/15 text-main"
            : "bg-chip-light text-ink-muted-light dark:bg-chip-dark dark:text-ink-muted-dark"
        }`}
      >
        {props.count}
      </span>
    </button>
  );
}

function FavBox(props: {
  fav: Favorite;
  studyMode: boolean;
  setFavorites: Setter<Favorite[]>;
}) {
  const snapshot = () => props.fav.snapshot;

  const yearName = createMemo(() => {
    const s = snapshot();
    if (!s?.year_id) return Promise.resolve(s?.yearValue ?? null);
    return getYearName(s.subject ?? props.fav.subject, s.year_id).then(
      (name) => name ?? s?.yearValue ?? null,
    );
  });

  const seasonName = createMemo(() => {
    const s = snapshot();
    if (!s?.season_id) return Promise.resolve(s?.seasonName ?? null);
    return getSeasonName(s.subject ?? props.fav.subject, s.season_id).then(
      (name) => name ?? s?.seasonName ?? null,
    );
  });

  const [passageOpen, setPassageOpen] = createSignal(false);
  const passage = createMemo(async () => {
    const passageId = passageOpen() ? snapshot()?.passage_id : null;
    if (!passageId) return undefined;
    await syncPassagesOfflineFirst(snapshot()?.subject ?? props.fav.subject);
    return getPassageById(passageId);
  });

  // Per-card answer reveal when global studyMode is enabled
  const [revealed, setRevealed] = createSignal(false);
  const showAnswers = () => !props.studyMode || revealed();

  // Inline note editing state (replaces window.prompt)
  const [editingNote, setEditingNote] = createSignal(false);
  const [noteDraft, setNoteDraft] = createSignal("");
  const [savingNote, setSavingNote] = createSignal(false);

  // Two-step remove confirmation (replaces window.confirm)
  const [confirmRemove, setConfirmRemove] = createSignal(false);
  const [removing, setRemoving] = createSignal(false);

  const openNoteEditor = () => {
    setNoteDraft(props.fav.note ?? "");
    setEditingNote(true);
    setConfirmRemove(false);
  };

  const handleSaveNote = async () => {
    const newNote = noteDraft().trim();
    setSavingNote(true);
    try {
      await updateFavoriteNote(props.fav.questionId, newNote);
      props.setFavorites((prev) =>
        prev.map((p) =>
          p.questionId === props.fav.questionId ? { ...p, note: newNote } : p,
        ),
      );
      setEditingNote(false);
      toast.success(newNote ? "تم حفظ الملاحظة" : "تم مسح الملاحظة");
    } catch (err) {
      console.error("updateFavoriteNote:", err);
      toast.error("فشل حفظ الملاحظة");
    } finally {
      setSavingNote(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      await removeFavorite(props.fav.questionId);
      props.setFavorites((prev) =>
        prev.filter((p) => p.questionId !== props.fav.questionId),
      );
      toast.success("أُزيل من المفضلة");
    } catch (err) {
      console.error("removeFavorite:", err);
      toast.error("فشل الحذف");
      setRemoving(false);
    }
  };

  const isUserChoice = (option: string, idx: number) => {
    const ua = snapshot()?.userAnswer;
    if (ua === undefined || ua === null) return false;
    return ua === option || (typeof ua === "number" && ua === idx);
  };

  const visibleOptions = () =>
    (snapshot()?.options ?? []).filter((opt): opt is string => !!opt);

  return (
    <li class="overflow-hidden rounded-2xl border border-line-light bg-surface-light shadow-sm transition-shadow hover:shadow-md dark:border-line-dark dark:bg-surface-dark">
      <div class="p-4 sm:p-5">
        {/* Meta Row: Year/Season & Saved Time */}
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted-light dark:text-ink-muted-dark">
          <div class="flex flex-wrap items-center gap-1.5">
            <Show when={yearName()}>
              <span class={`rounded-full px-2.5 py-0.5 font-bold ${getQuizTagClass(yearName()!, "year")}`}>
                <bdi dir="auto">{yearName()}</bdi>
              </span>
            </Show>
            <Show when={seasonName()}>
              <span class={`rounded-full px-2.5 py-0.5 font-semibold ${getQuizTagClass(seasonName()!, "season")}`}>
                <bdi dir="auto">{seasonName()}</bdi>
              </span>
            </Show>
            <Show when={snapshot()?.image_url}>
              <span class="inline-flex items-center gap-1 rounded-full bg-chip-light px-2 py-0.5 text-[11px] font-medium text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark">
                <ImageIcon class="h-3 w-3" />
                صورة
              </span>
            </Show>
          </div>

          <span
            class="inline-flex shrink-0 items-center gap-1 text-[11px]"
            title={new Date(props.fav.savedAt).toLocaleString("ar")}
          >
            <Clock class="h-3 w-3" />
            {formatSavedDate(props.fav.savedAt)}
          </span>
        </div>

        {/* Question Text */}
        <p class="mb-3 text-right text-[15px] leading-relaxed font-semibold text-ink-light dark:text-ink-dark">
          {snapshot()?.question ?? "سؤال محفوظ"}
        </p>

        {/* Passage Toggle */}
        <Show when={snapshot()?.passage_id}>
          <div class="mb-3">
            <button
              type="button"
              onClick={() => setPassageOpen((v) => !v)}
              class="inline-flex items-center gap-1.5 rounded-full border border-main/25 bg-main/10 px-3 py-1 text-xs font-semibold text-main transition hover:bg-main/20"
            >
              <FileText class="h-3.5 w-3.5" />
              <span>مقالة / حالة سريرية</span>
              <Show
                when={passageOpen()}
                fallback={<ChevronDown class="h-3.5 w-3.5" />}
              >
                <ChevronUp class="h-3.5 w-3.5" />
              </Show>
            </button>

            <Show when={passageOpen()}>
              <div class="mt-2 rounded-xl border border-main/25 bg-main/5 p-3.5 text-sm leading-relaxed dark:border-main/30 dark:bg-main/10">
                <Show
                  when={passage()}
                  fallback={
                    <p class="text-xs text-ink-muted-light dark:text-ink-muted-dark">
                      جاري تحميل المقالة...
                    </p>
                  }
                >
                  <p class="whitespace-pre-wrap text-right text-ink-light dark:text-ink-soft-dark">
                    {passage()?.content}
                  </p>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        {/* Question Image */}
        <Show when={snapshot()?.image_url}>
          <div class="mb-3 overflow-hidden rounded-xl border border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark">
            <img
              src={snapshot()!.image_url!}
              alt="صورة السؤال"
              loading="lazy"
              class="max-h-60 w-full object-contain"
            />
          </div>
        </Show>

        {/* Options */}
        <div class="space-y-2">
          <For each={visibleOptions()}>
            {(option, index) => {
              const isCorrect = () => snapshot()?.correctIndex == index();
              const isWrongUser = () =>
                isUserChoice(option, index()) && !isCorrect();
              const highlightCorrect = () => showAnswers() && isCorrect();
              const highlightWrong = () => showAnswers() && isWrongUser();

              return (
                <div
                  class={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition ${
                    highlightCorrect()
                      ? "border-true/40 bg-true/12 text-ink-light font-semibold dark:bg-true/15 dark:text-ink-dark"
                      : highlightWrong()
                        ? "border-warn/35 bg-warn/10 text-warn dark:bg-warn/15"
                        : "border-line-light/70 bg-base-light text-ink-light dark:border-line-dark/70 dark:bg-lighter-dark-1 dark:text-ink-soft-dark"
                  }`}
                >
                  <span
                    class={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                      highlightCorrect()
                        ? "bg-true text-white"
                        : highlightWrong()
                          ? "bg-warn text-white"
                          : "bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark"
                    }`}
                  >
                    {index() + 1}
                  </span>

                  <span class="flex-1 leading-relaxed">{option}</span>

                  <Show when={highlightCorrect()}>
                    <CheckCircle2 class="text-true mt-0.5 h-4 w-4 shrink-0" />
                  </Show>
                  <Show when={highlightWrong()}>
                    <XCircle class="text-warn mt-0.5 h-4 w-4 shrink-0" />
                  </Show>
                </div>
              );
            }}
          </For>
        </div>

        {/* Per-card reveal button in Study Mode */}
        <Show when={props.studyMode}>
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            class="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-main/40 bg-main/5 py-2 text-xs font-semibold text-main transition hover:bg-main/10"
          >
            <Show
              when={revealed()}
              fallback={<Eye class="h-3.5 w-3.5" />}
            >
              <EyeOff class="h-3.5 w-3.5" />
            </Show>
            <span>{revealed() ? "إخفاء الإجابة" : "إظهار الإجابة والشرح"}</span>
          </button>
        </Show>

        {/* Explanation (shown when answer is revealed) */}
        <Show when={showAnswers() && snapshot()?.explanation}>
          <div class="mt-3 flex items-start gap-2 rounded-xl border border-secondary/35 bg-secondary/10 p-3 text-xs leading-relaxed text-ink-light dark:border-secondary/30 dark:bg-secondary/10 dark:text-ink-soft-dark">
            <Lightbulb class="text-secondary mt-0.5 h-4 w-4 shrink-0" />
            <p class="flex-1 whitespace-pre-wrap">{snapshot()!.explanation}</p>
          </div>
        </Show>

        {/* Note Display / Inline Editor */}
        <Show
          when={editingNote()}
          fallback={
            <Show when={props.fav.note?.trim()}>
              <div class="mt-3 flex items-start gap-2 rounded-xl border border-main/20 bg-main/5 p-3 text-xs leading-relaxed dark:border-main/30 dark:bg-main/10">
                <StickyNote class="text-main mt-0.5 h-4 w-4 shrink-0" />
                <p class="flex-1 whitespace-pre-wrap text-ink-light dark:text-ink-soft-dark">
                  {props.fav.note}
                </p>
              </div>
            </Show>
          }
        >
          <div class="mt-3 space-y-2 rounded-xl border border-main/30 bg-main/5 p-3 dark:bg-main/10">
            <textarea
              rows={3}
              value={noteDraft()}
              onInput={(e) => setNoteDraft(e.currentTarget.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleSaveNote();
                } else if (e.key === "Escape") {
                  setEditingNote(false);
                }
              }}
              placeholder="اكتب ملاحظتك حول هذا السؤال..."
              class="w-full resize-none rounded-lg border border-line-light bg-surface-light p-2.5 text-sm text-ink-light placeholder:text-ink-muted-light focus:border-main focus:ring-2 focus:ring-main/15 focus:outline-none dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark"
            />
            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingNote(false)}
                disabled={savingNote()}
                class="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-soft-light transition hover:bg-chip-light dark:text-ink-soft-dark dark:hover:bg-chip-dark"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveNote}
                disabled={savingNote()}
                class="bg-main rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
              >
                {savingNote() ? "جاري الحفظ..." : "حفظ الملاحظة"}
              </button>
            </div>
          </div>
        </Show>
      </div>

      {/* Footer Actions */}
      <div class="flex items-center justify-between gap-2 border-t border-line-light/70 bg-base-light/60 px-4 py-2.5 dark:border-line-dark/70 dark:bg-lighter-dark-1/60">
        <Show
          when={!confirmRemove()}
          fallback={
            <div class="flex w-full items-center justify-between gap-2">
              <span class="text-xs font-medium text-warn">
                إزالة السؤال من المفضلة؟
              </span>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmRemove(false)}
                  disabled={removing()}
                  class="rounded-lg px-2.5 py-1 text-xs font-medium text-ink-soft-light transition hover:bg-chip-light dark:text-ink-soft-dark dark:hover:bg-chip-dark"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  disabled={removing()}
                  class="bg-warn rounded-lg px-3 py-1 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                >
                  {removing() ? "جاري الإزالة..." : "تأكيد الإزالة"}
                </button>
              </div>
            </div>
          }
        >
          <button
            type="button"
            onClick={openNoteEditor}
            class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-soft-light transition hover:bg-chip-light hover:text-main dark:text-ink-soft-dark dark:hover:bg-chip-dark dark:hover:text-main"
          >
            <Pencil class="h-3.5 w-3.5" />
            <span>
              {props.fav.note?.trim() ? "تعديل الملاحظة" : "إضافة ملاحظة"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingNote(false);
              setConfirmRemove(true);
            }}
            class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-muted-light transition hover:bg-warn/10 hover:text-warn dark:text-ink-muted-dark dark:hover:bg-warn/15 dark:hover:text-warn"
          >
            <Trash2 class="h-3.5 w-3.5" />
            <span>إزالة</span>
          </button>
        </Show>
      </div>
    </li>
  );
}