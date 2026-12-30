import { createMemo, createSignal, For, Show } from "solid-js";
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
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

  // ── What may THIS admin do with THIS question? ──────────────────
  // (UI only. Postgres enforces the same rules with RLS + a trigger.)
  const status = () => props.question.status ?? "published";
  const isOwn = () => !!user()?.id && props.question.user_id === user()?.id;
  const canPublish = () => can("quiz", props.subjectId, "publish");
  const canDelete = () => can("quiz", props.subjectId, "manage");
  // publishers edit anything; contributors only their own unpublished questions
  const canEdit = () =>
    canPublish() ||
    (can("quiz", props.subjectId, "contribute") &&
      isOwn() &&
      status() !== "published");

  const sortedSeasons = createMemo(() =>
    props.sections
      .filter((s) => s.type === "season")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return a.value.localeCompare(b.value, "ar", { numeric: true });
      }),
  );

  const sortedYears = createMemo(() =>
    props.sections
      .filter((s) => s.type === "year")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
        return b.value.localeCompare(a.value, "ar", { numeric: true });
      }),
  );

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

  const openInlineEdit = (e?: MouseEvent) => {
    e?.stopPropagation();
    setMovingOpen(false);
    setOpen(true);
    setEditing(true);
  };

  const openMovePanel = (e?: MouseEvent) => {
    e?.stopPropagation();
    setEditing(false);
    setTargetSeasonId(props.question.season_id);
    setTargetYearId(props.question.year_id);
    setMovingOpen((prev) => !prev);
    setOpen(true);
  };

  const handleMove = async () => {
    if (!moveChanged()) return;
    if (!targetSeasonId() && !targetYearId()) {
      toast.error("اختر فصلاً أو سنة للنقل إليها");
      return;
    }

    setMovingBusy(true);
    const updates: Record<string, number> = {};
    if (targetSeasonId()) updates.season_id = targetSeasonId()!;
    if (targetYearId()) updates.year_id = targetYearId()!;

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
    if (!url) return;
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

  const handleCardClick = () => {
    if (editing()) return;
    if (props.selectionMode) {
      props.onToggleSelect(props.question.$id);
    } else {
      setOpen(!open());
    }
  };

  return (
    <article
      onClick={handleCardClick}
      class={`rounded-2xl border p-4 shadow-sm transition-all sm:p-5 ${
        editing()
          ? "border-main bg-surface-light ring-main/15 dark:bg-surface-dark shadow-md ring-2"
          : props.isSelected
            ? "border-main bg-main/5 dark:bg-main/10 cursor-pointer"
            : "border-line-light bg-surface-light hover:border-main/40 dark:border-line-dark dark:bg-surface-dark cursor-pointer hover:shadow-md"
      }`}
    >
      {/* الرأس: الرقم + المعرف + الحالة + أزرار سريعة */}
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

          <span class="bg-chip-light text-ink-muted-light dark:bg-chip-dark dark:text-ink-muted-dark rounded-md px-1.5 py-0.5 font-mono text-[10px]">
            #{props.question.$id.slice(0, 6)}
          </span>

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

        {/* أزرار سريعة على البطاقة مباشرة دون الحاجة للتوسيع */}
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
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-xl transition-colors hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300"
              >
                <Pencil class="size-3.5" />
              </button>
            </Show>
            <Show when={canPublish()}>
              <button
                type="button"
                onClick={openMovePanel}
                title="نقل إلى فصل أو سنة"
                aria-label="نقل السؤال"
                class={`flex size-8 items-center justify-center rounded-xl transition-colors ${
                  movingOpen()
                    ? "bg-main text-white"
                    : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:bg-main/15 hover:text-main"
                }`}
              >
                <FolderInput class="size-3.5" />
              </button>
            </Show>
            <Show when={canDelete()}>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                title="حذف السؤال"
                aria-label="حذف السؤال"
                class="flex size-8 items-center justify-center rounded-xl bg-red-500/10 text-red-600 transition-colors hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-400"
              >
                <Trash2 class="size-3.5" />
              </button>
            </Show>
            <button
              type="button"
              onClick={() => setOpen(!open())}
              title={open() ? "طي التفاصيل" : "عرض التفاصيل"}
              aria-label={open() ? "طي التفاصيل" : "عرض التفاصيل"}
              class="text-ink-muted-light dark:text-ink-muted-dark flex size-8 items-center justify-center rounded-xl transition-colors hover:bg-chip-light dark:hover:bg-chip-dark"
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
            <div class="flex items-center justify-between">
              <p class="text-ink-light dark:text-ink-dark flex items-center gap-1.5 text-xs font-black">
                <FolderInput class="text-main size-3.5" />
                <span>نقل السؤال إلى</span>
              </p>
              <button
                type="button"
                onClick={() => setMovingOpen(false)}
                class="text-ink-muted-light hover:text-ink-light dark:hover:text-ink-dark rounded-lg p-1"
                aria-label="إغلاق لوحة النقل"
              >
                <X class="size-3.5" />
              </button>
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                class="border-line-light bg-surface-light text-ink-light focus:border-main dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark rounded-xl border px-3 py-2 text-xs outline-none"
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
              <select
                class="border-line-light bg-surface-light text-ink-light focus:border-main dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark rounded-xl border px-3 py-2 text-xs outline-none"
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
            </div>
            <div class="flex gap-2">
              <button
                type="button"
                disabled={movingBusy() || !moveChanged()}
                onClick={handleMove}
                class="bg-main flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-white transition-opacity disabled:opacity-50"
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
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
            </div>
          </div>
        </Show>

        <p
          class="text-ink-light dark:text-ink-dark mb-3 text-sm leading-relaxed font-bold sm:text-[15px]"
          dir="auto"
        >
          {props.question.question}
        </p>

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

        <Show when={props.question.explanation}>
          <p
            class="mt-2.5 flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:bg-amber-400/10 dark:text-amber-300"
            dir="auto"
          >
            <Lightbulb class="mt-0.5 size-3.5 shrink-0" />
            <span class="min-w-0 flex-1">{props.question.explanation}</span>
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
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0];
                if (!file) return;
                setUploadingImage(true);
                try {
                  const uploadedUrl = await uploadQuestionImage(file);
                  const { data: rows, error } = await supabase
                    .from("questions")
                    .update({ image_url: uploadedUrl })
                    .eq("id", props.question.$id)
                    .select("id");
                  if (error || !rows || rows.length === 0) {
                    // refused: don't leave an orphan file in the bucket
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
              }}
            />
          </label>
        </Show>

        {/* نص المقالة عند التوسيع */}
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

        {/* شريط الإجراءات الكامل عند التوسيع */}
        <Show when={open()}>
          <div
            class="border-line-light dark:border-line-dark mt-3.5 flex flex-wrap gap-2 border-t pt-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Show when={canPublish() && status() !== "published"}>
              <button
                type="button"
                onClick={() => changeStatus("published")}
                disabled={changingStatus()}
                class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 dark:bg-emerald-400/15 dark:text-emerald-300"
              >
                <Eye class="size-3.5" />
                <span>نشر</span>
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
            <Show when={canEdit()}>
              <button
                type="button"
                onClick={openInlineEdit}
                class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-500/20 dark:bg-amber-400/15 dark:text-amber-300"
              >
                <Pencil class="size-3.5" />
                <span>تعديل</span>
              </button>
            </Show>
            <Show when={canPublish()}>
              <button
                type="button"
                onClick={openMovePanel}
                class="bg-main/10 text-main hover:bg-main/20 flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors"
              >
                <FolderInput class="size-3.5" />
                <span>نقل</span>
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
                <span>حذف</span>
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
        onConfirm={confirmDeleteQuestion}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ConfirmDialog
        open={confirmUnpublishOpen()}
        title="إلغاء نشر هذا السؤال؟"
        description="سيُعاد السؤال إلى حالة «بانتظار المراجعة» وسيختفي عن الطلاب."
        confirmLabel="إلغاء النشر"
        tone="warning"
        busy={changingStatus()}
        onConfirm={() => changeStatus("pending")}
        onCancel={() => setConfirmUnpublishOpen(false)}
      />

      <ConfirmDialog
        open={!!confirmImageDeleteUrl()}
        title="حذف صورة السؤال؟"
        description="سيتم إزالة الصورة المرفقة نهائياً من هذا السؤال."
        confirmLabel="حذف الصورة"
        tone="danger"
        busy={deletingImage()}
        onConfirm={confirmDeleteImg}
        onCancel={() => setConfirmImageDeleteUrl(null)}
      />
    </article>
  );
}
