import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  onCleanup,
  Show,
} from "solid-js";
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  FolderInput,
  ImagePlus,
  Lightbulb,
  LoaderCircle,
  Pencil,
  PenLine,
  Trash2,
  X,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { supabase } from "../../shared/services/supabase";
import { deleteQuestion, setQuestionStatus } from "../services/questions";
import { useUser } from "../../shared/context/user";
import {
  uploadQuestionImage,
  deleteQuestionImage,
} from "../../shared/services/imageUpload";
import ImageLightbox from "./ImageLightbox";
import { ManualForm } from "./ManualForm";
import { ConfirmDialog } from "./ConfirmDialog";
import type { QuestionUI, Section } from "../services/types";

function sortByNumericValue(list: Section[], desc = false): Section[] {
  return [...list].sort((a, b) => {
    const na = Number(a.value);
    const nb = Number(b.value);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      return desc ? nb - na : na - nb;
    }
    return desc
      ? b.value.localeCompare(a.value, "ar", { numeric: true })
      : a.value.localeCompare(b.value, "ar", { numeric: true });
  });
}

export function QuestionCard(props: {
  question: QuestionUI;
  index: number;
  subjectId: string;
  sections: Section[];
  namesMap: Map<string, string>;
  passagesMap: Map<string, string>;
  onRefetch: () => void;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  selectionMode: boolean;
}) {
  const { user, can } = useUser();

  const [open, setOpen] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
  const [movingOpen, setMovingOpen] = createSignal(false);
  const [movingBusy, setMovingBusy] = createSignal(false);
  const [copiedId, setCopiedId] = createSignal(false);

  const [targetSeasonId, setTargetSeasonId] = createSignal<number | null>(
    props.question.season_id,
  );
  const [targetYearId, setTargetYearId] = createSignal<number | null>(
    props.question.year_id,
  );

  const [deleting, setDeleting] = createSignal(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = createSignal(false);
  const [confirmUnpublishOpen, setConfirmUnpublishOpen] = createSignal(false);
  const [confirmImageDeleteUrl, setConfirmImageDeleteUrl] = createSignal<
    string | null
  >(null);
  const [deletingImage, setDeletingImage] = createSignal(false);
  const [changingStatus, setChangingStatus] = createSignal(false);

  const [localImageUrl, setLocalImageUrl] = createSignal<string | null>(
    props.question.image_url ?? null,
  );
  const [lightbox, setLightbox] = createSignal(false);
  const [uploadingImage, setUploadingImage] = createSignal(false);

  // Sync local image state if parent refetches after inline edit
  createEffect(
    () => props.question.image_url ?? null,
    (url) => {
      setLocalImageUrl(url);
    },
  );

  // Sync target move selectors when the question row changes (while panel is closed)
  createEffect(
    () =>
      movingOpen()
        ? null
        : {
            id: props.question.$id,
            seasonId: props.question.season_id,
            yearId: props.question.year_id,
          },
    (next) => {
      if (!next) return;
      setTargetSeasonId(next.seasonId);
      setTargetYearId(next.yearId);
    },
  );

  // Close inline move panel on Escape (avoid fighting ManualForm inputs during editing)
  createEffect(
    () => movingOpen(),
    (isOpen) => {
      if (!isOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape" && !movingBusy()) {
          setMovingOpen(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      onCleanup(() => window.removeEventListener("keydown", onKeyDown));
    },
  );

  // ── Permissions (UI only; Postgres RLS + trigger enforce the same rules) ──
  const status = () => props.question.status ?? "published";
  const isOwn = () => !!user()?.id && props.question.user_id === user()?.id;
  const canPublish = () => can("quiz", props.subjectId, "publish");
  const canDelete = () => can("quiz", props.subjectId, "manage");
  const canEdit = () =>
    canPublish() ||
    (can("quiz", props.subjectId, "contribute") &&
      isOwn() &&
      status() !== "published");
  const hasAnyAction = () => canPublish() || canDelete();

  const sortedSeasons = createMemo(() =>
    sortByNumericValue(
      props.sections.filter((s) => s.type === "season"),
      false,
    ),
  );

  const sortedYears = createMemo(() =>
    sortByNumericValue(
      props.sections.filter((s) => s.type === "year"),
      true,
    ),
  );

  const seasonLabel = (id: number | null) =>
    sortedSeasons().find((s) => s.id === id)?.name ?? "غير محدد";
  const yearLabel = (id: number | null) =>
    sortedYears().find((y) => y.id === id)?.name ?? "غير محدد";

  const moveChanged = () =>
    targetSeasonId() !== props.question.season_id ||
    targetYearId() !== props.question.year_id;

  const inserterName = () =>
    props.question.user_id
      ? props.namesMap.get(props.question.user_id)
      : undefined;

  const passagePreview = () =>
    props.question.passage_id
      ? props.passagesMap.get(props.question.passage_id)
      : undefined;

  const copyId = async (e: MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(props.question.$id);
      setCopiedId(true);
      toast.success("تم نسخ معرف السؤال");
      setTimeout(() => setCopiedId(false), 1400);
    } catch {
      toast.error("تعذر نسخ المعرف");
    }
  };

  const openInlineEdit = (e?: MouseEvent) => {
    e?.stopPropagation();
    setMovingOpen(false);
    setOpen(true);
    setEditing(true);
  };

  const toggleMovePanel = (e?: MouseEvent) => {
    e?.stopPropagation();
    if (movingBusy()) return;
    setEditing(false);
    if (!movingOpen()) {
      setTargetSeasonId(props.question.season_id);
      setTargetYearId(props.question.year_id);
    }
    setMovingOpen((prev) => !prev);
    setOpen(true);
  };

  const handleMove = async () => {
    if (movingBusy() || !moveChanged()) return;

    const updates: Record<string, number | null> = {};
    if (targetSeasonId() !== props.question.season_id) {
      updates.season_id = targetSeasonId();
    }
    if (targetYearId() !== props.question.year_id) {
      updates.year_id = targetYearId();
    }

    if (
      "season_id" in updates &&
      updates.season_id === null &&
      "year_id" in updates &&
      updates.year_id === null
    ) {
      toast.error("يجب اختيار فصل أو سنة على الأقل");
      return;
    }

    setMovingBusy(true);
    const { data: rows, error } = await supabase
      .from("questions")
      .update(updates)
      .eq("id", props.question.$id)
      .eq("subject_id", props.subjectId)
      .select("id");

    setMovingBusy(false);

    if (error) {
      toast.error("فشل النقل: " + error.message);
      return;
    }
    if (!rows || rows.length === 0) {
      toast.error("لا تملك صلاحية نقل هذا السؤال");
      return;
    }

    toast.success("تم نقل السؤال بنجاح");
    setMovingOpen(false);
    props.onRefetch();
  };

  const changeStatus = async (next: "published" | "pending") => {
    if (changingStatus()) return;
    setChangingStatus(true);
    const { error } = await setQuestionStatus(props.question.$id, next);
    setChangingStatus(false);
    setConfirmUnpublishOpen(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(next === "published" ? "تم نشر السؤال" : "أُلغي نشر السؤال");
    props.onRefetch();
  };

  const confirmDeleteQuestion = async () => {
    if (deleting()) return;
    setDeleting(true);
    const res = await deleteQuestion(props.subjectId, props.question.$id);
    setDeleting(false);
    setConfirmDeleteOpen(false);
    if (res?.error) return;
    // deleteQuestion already shows the success toast
    props.onRefetch();
  };

  const confirmDeleteImg = async () => {
    const url = confirmImageDeleteUrl();
    if (!url || deletingImage()) return;
    setDeletingImage(true);
    // Update the row FIRST: if RLS refuses (0 rows) we must not
    // delete the file of a question we don't own.
    const { data: rows, error } = await supabase
      .from("questions")
      .update({ image_url: null })
      .eq("id", props.question.$id)
      .select("id");
    if (error || !rows || rows.length === 0) {
      toast.error("لا تملك صلاحية تعديل هذا السؤال");
      setDeletingImage(false);
      setConfirmImageDeleteUrl(null);
      return;
    }
    await deleteQuestionImage(url);
    setLocalImageUrl(null);
    toast.success("تم حذف الصورة");
    setDeletingImage(false);
    setConfirmImageDeleteUrl(null);
  };

  const handleImageUpload = async (file: File) => {
    if (uploadingImage()) return;
    setUploadingImage(true);
    try {
      const uploadedUrl = await uploadQuestionImage(file);
      const { data: rows, error } = await supabase
        .from("questions")
        .update({ image_url: uploadedUrl })
        .eq("id", props.question.$id)
        .select("id");
      if (error || !rows || rows.length === 0) {
        await deleteQuestionImage(uploadedUrl);
        toast.error("لا تملك صلاحية تعديل هذا السؤال");
        return;
      }
      setLocalImageUrl(uploadedUrl);
      toast.success("تم رفع الصورة");
    } catch {
      toast.error("فشل رفع الصورة");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCardClick = () => {
    if (editing()) return;
    if (props.selectionMode) {
      props.onToggleSelect(props.question.$id);
      return;
    }
    setOpen((prev) => !prev);
  };

  return (
    <article
      onClick={handleCardClick}
      class={`rounded-2xl border p-4 shadow-sm transition-all sm:p-5 ${
        editing()
          ? "border-main bg-surface-light ring-main/15 dark:bg-surface-dark shadow-md ring-2"
          : props.isSelected
            ? "border-main bg-main/5 dark:bg-main/10 ring-main/20 cursor-pointer ring-1"
            : "border-line-light bg-surface-light hover:border-main/40 dark:border-line-dark dark:bg-surface-dark cursor-pointer hover:shadow-md"
      }`}
    >
      {/* الرأس: الرقم + المعرّف القابل للنسخ + الشارات + أزرار سريعة غير خطرة */}
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <Show
            when={props.selectionMode}
            fallback={
              <span class="bg-main/10 text-main flex h-6 min-w-6 items-center justify-center rounded-lg px-1.5 text-[11px] font-black tabular-nums">
                {props.index}
              </span>
            }
          >
            <span
              class={`flex size-6 items-center justify-center rounded-lg border-2 text-[10px] font-black transition-all ${
                props.isSelected
                  ? "border-main bg-main text-white"
                  : "border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark text-ink-muted-light"
              }`}
            >
              {props.isSelected ? <Check class="size-3.5" /> : props.index}
            </span>
          </Show>

          <button
            type="button"
            onClick={copyId}
            title="نسخ معرّف السؤال"
            aria-label="نسخ معرّف السؤال"
            class="bg-chip-light text-ink-muted-light hover:text-ink-light dark:bg-chip-dark dark:text-ink-muted-dark dark:hover:text-ink-dark inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] transition-colors"
          >
            <Show when={copiedId()} fallback={<Copy class="size-2.5 opacity-70" />}>
              <Check class="size-2.5 text-emerald-500" />
            </Show>
            <span>#{props.question.$id.slice(0, 6)}</span>
          </button>

          <Show when={status() !== "published"}>
            <span
              class={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                status() === "pending"
                  ? "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
                  : "bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark"
              }`}
            >
              <Clock class="size-3" />
              <span>
                {status() === "pending" ? "بانتظار المراجعة" : "مسودة"}
              </span>
            </span>
          </Show>

          <Show when={props.question.seasonName}>
            <span class="bg-main/10 text-main inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold">
              <BookOpen class="size-3" />
              <span>{props.question.seasonName}</span>
            </span>
          </Show>

          <Show when={props.question.yearName}>
            <span class="inline-flex items-center gap-1 rounded-md bg-purple-500/10 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-400/15 dark:text-purple-300">
              <CalendarDays class="size-3" />
              <span>{props.question.yearName}</span>
            </span>
          </Show>
        </div>

        {/* أزرار رأس سريعة آمنة (تعديل + نقل + توسيع) — الحذف داخل التفاصيل لتفادي الضغط بالخطأ */}
        <Show when={!props.selectionMode && !editing()}>
          <div
            class="flex shrink-0 items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <Show when={canEdit()}>
              <button
                type="button"
                onClick={openInlineEdit}
                title="تعديل في المكان"
                aria-label="تعديل السؤال في المكان"
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-xl transition-colors hover:bg-amber-500/15 hover:text-amber-700 active:scale-95 dark:hover:text-amber-300"
              >
                <Pencil class="size-3.5" />
              </button>
            </Show>
            <Show when={canPublish()}>
              <button
                type="button"
                onClick={toggleMovePanel}
                title="نقل إلى فصل أو سنة"
                aria-label="نقل السؤال"
                aria-expanded={movingOpen()}
                class={`flex size-8 items-center justify-center rounded-xl transition-colors active:scale-95 ${
                  movingOpen()
                    ? "bg-main text-white"
                    : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:bg-main/15 hover:text-main"
                }`}
              >
                <FolderInput class="size-3.5" />
              </button>
            </Show>
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              title={open() ? "طي التفاصيل" : "عرض التفاصيل والإجراءات"}
              aria-label={open() ? "طي التفاصيل" : "عرض التفاصيل والإجراءات"}
              aria-expanded={open()}
              class="text-ink-muted-light dark:text-ink-muted-dark hover:bg-chip-light dark:hover:bg-chip-dark flex size-8 items-center justify-center rounded-xl transition-colors active:scale-95"
            >
              <ChevronDown
                class={`size-4 transition-transform duration-200 ${open() ? "rotate-180" : ""}`}
              />
            </button>
          </div>
        </Show>

        <Show when={editing()}>
          <div class="flex items-center gap-2">
            <span class="text-main text-xs font-bold">وضع التعديل السريع</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEditing(false);
              }}
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-xl transition-opacity hover:opacity-80"
              aria-label="إغلاق وضع التعديل"
            >
              <X class="size-4" />
            </button>
          </div>
        </Show>
      </div>

      {/* وضع التعديل في المكان */}
      <Show when={editing()}>
        <div
          class="border-line-light dark:border-line-dark border-t pt-3"
          onClick={(e) => e.stopPropagation()}
        >
          <Loading
            on={editing()}
            fallback={
              <div class="text-ink-muted-light dark:text-ink-muted-dark flex items-center justify-center gap-2 py-8 text-xs font-bold">
                <LoaderCircle class="text-main size-4 animate-spin" />
                <span>جاري تجهيز نموذج التعديل...</span>
              </div>
            }
          >
            <ManualForm
              subjectId={props.subjectId}
              sections={props.sections}
              editQuestion={props.question}
              compact
              onCancel={() => setEditing(false)}
              onComplete={() => {
                setEditing(false);
                props.onRefetch();
              }}
            />
          </Loading>
        </div>
      </Show>

      {/* العرض الطبيعي للبطاقة */}
      <Show when={!editing()}>
        {/* لوحة النقل السريع داخل البطاقة */}
        <Show when={movingOpen()}>
          <div
            class="border-main/30 bg-main/5 dark:bg-main/10 mb-3 space-y-2.5 rounded-2xl border p-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="flex items-center justify-between gap-2">
              <p class="text-ink-light dark:text-ink-dark flex items-center gap-1.5 text-xs font-black">
                <FolderInput class="text-main size-3.5" />
                <span>نقل السؤال إلى</span>
              </p>
              <button
                type="button"
                disabled={movingBusy()}
                onClick={() => setMovingOpen(false)}
                class="text-ink-muted-light hover:text-ink-light dark:hover:text-ink-dark rounded-lg p-1"
                aria-label="إغلاق لوحة النقل"
              >
                <X class="size-3.5" />
              </button>
            </div>

            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label class="flex flex-col gap-1">
                <span class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                  الفصل (الحالي: {seasonLabel(props.question.season_id)})
                </span>
                <select
                  disabled={movingBusy()}
                  class="border-line-light bg-surface-light text-ink-light focus:border-main dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark rounded-xl border px-3 py-2 text-xs outline-none disabled:opacity-60"
                  onChange={(e) =>
                    setTargetSeasonId(
                      e.currentTarget.value
                        ? Number(e.currentTarget.value)
                        : null,
                    )
                  }
                >
                  <option value="" selected={!targetSeasonId()}>
                    بدون فصل
                  </option>
                  <For each={sortedSeasons()}>
                    {(s) => (
                      <option
                        value={s.id}
                        selected={targetSeasonId() === s.id}
                      >
                        {s.name}
                      </option>
                    )}
                  </For>
                </select>
              </label>

              <label class="flex flex-col gap-1">
                <span class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                  السنة (الحالية: {yearLabel(props.question.year_id)})
                </span>
                <select
                  disabled={movingBusy()}
                  class="border-line-light bg-surface-light text-ink-light focus:border-main dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark rounded-xl border px-3 py-2 text-xs outline-none disabled:opacity-60"
                  onChange={(e) =>
                    setTargetYearId(
                      e.currentTarget.value
                        ? Number(e.currentTarget.value)
                        : null,
                    )
                  }
                >
                  <option value="" selected={!targetYearId()}>
                    بدون سنة
                  </option>
                  <For each={sortedYears()}>
                    {(y) => (
                      <option value={y.id} selected={targetYearId() === y.id}>
                        {y.name}
                      </option>
                    )}
                  </For>
                </select>
              </label>
            </div>

            <div class="flex gap-2">
              <button
                type="button"
                disabled={movingBusy() || !moveChanged()}
                onClick={handleMove}
                class="bg-main flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
              >
                <Show when={movingBusy()}>
                  <LoaderCircle class="size-3.5 animate-spin" />
                </Show>
                <span>{movingBusy() ? "جاري النقل..." : "تأكيد النقل"}</span>
              </button>
              <button
                type="button"
                disabled={movingBusy()}
                onClick={() => setMovingOpen(false)}
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                إلغاء
              </button>
            </div>
          </div>
        </Show>

        {/* نص السؤال */}
        <p
          class="text-ink-light dark:text-ink-dark mb-3 text-sm leading-relaxed font-bold sm:text-[15px]"
          dir="auto"
        >
          {props.question.question}
        </p>

        {/* الخيارات */}
        <div class="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <For each={props.question.options}>
            {(opt, i) => {
              const isCorrect = () => props.question.correctIndex == i();
              return (
                <div
                  dir="auto"
                  class={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed sm:text-sm ${
                    isCorrect()
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/30 dark:text-emerald-300"
                      : "border-transparent bg-base-light text-ink-soft-light dark:bg-base-dark/60 dark:text-ink-muted-dark"
                  }`}
                >
                  <span
                    class={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
                      isCorrect()
                        ? "bg-emerald-500 text-white"
                        : "bg-chip-light text-ink-muted-light dark:bg-chip-dark"
                    }`}
                  >
                    {isCorrect() ? <Check class="size-2.5" /> : i() + 1}
                  </span>
                  <span class="min-w-0 flex-1">{opt}</span>
                </div>
              );
            }}
          </For>
        </div>

        {/* الشرح (مختصر سطرين عند الطي، كامل عند التوسيع) */}
        <Show when={props.question.explanation}>
          <p
            class={`mt-2.5 flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:bg-amber-400/10 dark:text-amber-300`}
            dir="auto"
          >
            <Lightbulb class="mt-0.5 size-3.5 shrink-0" />
            <span class={`min-w-0 flex-1 ${open() ? "" : "line-clamp-2"}`}>
              {props.question.explanation}
            </span>
          </p>
        </Show>

        {/* شارات إضافية: المؤلف / المقالة */}
        <Show when={inserterName() || passagePreview()}>
          <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
            <Show when={inserterName()}>
              <span class="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                <PenLine class="size-3" />
                <span>{inserterName()}</span>
              </span>
            </Show>
            <Show when={passagePreview()}>
              <span
                class="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
                title={passagePreview()}
              >
                <FileText class="size-3" />
                <span class="max-w-52 truncate">{passagePreview()}</span>
              </span>
            </Show>
          </div>
        </Show>

        {/* صورة السؤال */}
        <Show when={localImageUrl()}>
          {(url) => (
            <>
              <div
                class="border-line-light dark:border-line-dark relative mt-3 overflow-hidden rounded-xl border"
                onClick={(e) => e.stopPropagation()}
              >
                <img
                  src={url()}
                  alt="صورة السؤال"
                  class="bg-chip-light dark:bg-base-dark max-h-48 w-full cursor-zoom-in object-contain"
                  onClick={() => setLightbox(true)}
                />
                <Show when={canEdit()}>
                  <button
                    type="button"
                    class="absolute top-2 left-2 flex size-7 items-center justify-center rounded-lg bg-red-500 text-white shadow-sm transition hover:bg-red-600 disabled:opacity-50"
                    disabled={deletingImage()}
                    aria-label="حذف الصورة"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmImageDeleteUrl(url());
                    }}
                  >
                    <Trash2 class="size-3.5" />
                  </button>
                </Show>
              </div>
              <Show when={lightbox()}>
                <ImageLightbox
                  src={url()}
                  onClose={() => setLightbox(false)}
                />
              </Show>
            </>
          )}
        </Show>

        {/* إضافة صورة عند التوسيع */}
        <Show when={open() && !localImageUrl() && canEdit()}>
          <label
            class={`border-line-light text-ink-muted-light hover:border-main/60 dark:border-line-dark dark:text-ink-muted-dark mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-xs font-bold transition-colors ${uploadingImage() ? "pointer-events-none opacity-60" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <Show
              when={uploadingImage()}
              fallback={<ImagePlus class="size-4" />}
            >
              <LoaderCircle class="text-main size-4 animate-spin" />
            </Show>
            <span>{uploadingImage() ? "جاري رفع الصورة..." : "إضافة صورة"}</span>
            <input
              type="file"
              accept="image/*"
              class="hidden"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) void handleImageUpload(file);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </Show>

        {/* نص المقالة الكامل عند التوسيع */}
        <Show when={open() && passagePreview()}>
          <div
            class="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800/40 dark:bg-amber-950/20 dark:text-amber-200"
            dir="auto"
            onClick={(e) => e.stopPropagation()}
          >
            <p class="mb-1 flex items-center gap-1.5 font-bold">
              <FileText class="size-3.5" />
              <span>نص المقالة</span>
            </p>
            <p class="whitespace-pre-wrap">{passagePreview()}</p>
          </div>
        </Show>

        {/* شريط الإجراءات الإضافية عند التوسيع (نشر/إلغاء نشر + حذف) لتقليل التكرار والازدحام */}
        <Show when={open() && hasAnyAction()}>
          <div
            class="border-line-light dark:border-line-dark mt-3.5 flex flex-wrap gap-2 border-t pt-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Show when={canPublish() && status() !== "published"}>
              <button
                type="button"
                onClick={() => void changeStatus("published")}
                disabled={changingStatus()}
                class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 dark:bg-emerald-400/15 dark:text-emerald-300"
              >
                <Show
                  when={changingStatus()}
                  fallback={<Eye class="size-3.5" />}
                >
                  <LoaderCircle class="size-3.5 animate-spin" />
                </Show>
                <span>نشر السؤال</span>
              </button>
            </Show>
            <Show when={canPublish() && status() === "published"}>
              <button
                type="button"
                onClick={() => setConfirmUnpublishOpen(true)}
                disabled={changingStatus()}
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
              >
                <EyeOff class="size-3.5" />
                <span>إلغاء النشر</span>
              </button>
            </Show>
            <Show when={canDelete()}>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={deleting()}
                class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500/10 px-3 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-500/20 disabled:opacity-50 dark:bg-red-500/15 dark:text-red-400"
              >
                <Trash2 class="size-3.5" />
                <span>حذف السؤال</span>
              </button>
            </Show>
          </div>
        </Show>
      </Show>

      {/* نوافذ التأكيد */}
      <ConfirmDialog
        open={confirmDeleteOpen()}
        title={`حذف السؤال #${props.question.$id.slice(0, 6)}؟`}
        description="سيتم حذف السؤال نهائياً ولا يمكن التراجع عن هذا الإجراء."
        confirmLabel="تأكيد الحذف"
        tone="danger"
        busy={deleting()}
        onConfirm={() => void confirmDeleteQuestion()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ConfirmDialog
        open={confirmUnpublishOpen()}
        title="إلغاء نشر هذا السؤال؟"
        description="سيُعاد السؤال إلى حالة «بانتظار المراجعة» وسيختفي عن الطلاب."
        confirmLabel="إلغاء النشر"
        tone="warning"
        busy={changingStatus()}
        onConfirm={() => void changeStatus("pending")}
        onCancel={() => setConfirmUnpublishOpen(false)}
      />

      <ConfirmDialog
        open={!!confirmImageDeleteUrl()}
        title="حذف صورة السؤال؟"
        description="سيتم إزالة الصورة المرفقة نهائياً من هذا السؤال."
        confirmLabel="حذف الصورة"
        tone="danger"
        busy={deletingImage()}
        onConfirm={() => void confirmDeleteImg()}
        onCancel={() => setConfirmImageDeleteUrl(null)}
      />
    </article>
  );
}
