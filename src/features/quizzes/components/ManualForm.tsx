import { createMemo, createSignal, For, Show } from "solid-js";
import { toast } from "solid-sonner";
import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  ImagePlus,
  LoaderCircle,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "@lucide/solid";
import {
  deleteQuestionImage,
  uploadQuestionImage,
} from "../../shared/services/imageUpload";
import { insertQuestion, updateQuestion } from "../services/questions";
import { insertPassage, getPassages } from "../services/passages";
import type { Section, QuestionUI } from "../services/types";
import { SectionSelectors } from "./SectionSelectors";

const fieldCls =
  "w-full rounded-xl border border-line-light bg-base-light px-3.5 py-2.5 text-sm text-ink-light placeholder:text-ink-muted-light transition-colors outline-none focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark dark:focus:border-main";

export function ManualForm(props: {
  subjectId: string;
  sections: Section[];
  editQuestion?: QuestionUI | null;
  onComplete: () => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const isEdit = () => !!props.editQuestion;

  const [seasonId, setSeasonId] = createSignal<number | null>(
    props.editQuestion?.season_id ?? null,
  );
  const [yearId, setYearId] = createSignal<number | null>(
    props.editQuestion?.year_id ?? null,
  );
  const [question, setQuestion] = createSignal(
    props.editQuestion?.question ?? "",
  );
  const [explanation, setExplanation] = createSignal(
    props.editQuestion?.explanation ?? "",
  );
  const [options, setOptions] = createSignal<string[]>(
    props.editQuestion?.options?.length
      ? [...props.editQuestion.options, ...Array(4).fill("")].slice(
          0,
          Math.max(props.editQuestion.options.length, 4),
        )
      : ["", "", "", ""],
  );
  const [correctIndex, setCorrectIndex] = createSignal<number>(
    props.editQuestion?.correctIndex ?? 0,
  );
  const [saving, setSaving] = createSignal(false);
  const [imageUrl, setImageUrl] = createSignal<string | null>(
    props.editQuestion?.image_url ?? null,
  );
  const [imageUploading, setImageUploading] = createSignal(false);

  const passages = createMemo(() => getPassages(props.subjectId));
  const [passageId, setPassageId] = createSignal<string | null>(
    props.editQuestion?.passage_id ?? null,
  );
  const [newPassageText, setNewPassageText] = createSignal("");
  const [showNewPassage, setShowNewPassage] = createSignal(false);

  const selectedPassageContent = () =>
    passages()?.find((p) => p.$id === passageId())?.content;

  const toggleCorrect = (idx: number) => setCorrectIndex(idx);

  const updateOption = (idx: number, val: string) => {
    setOptions((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const removeOption = (idx: number) => {
    setOptions((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setCorrectIndex((curr) => {
        if (curr === idx) return 0;
        if (curr > idx) return curr - 1;
        return Math.min(curr, Math.max(0, next.length - 1));
      });
      return next;
    });
  };

  const save = async () => {
    if (saving()) return;
    if (!seasonId() || !yearId()) {
      toast.error("اختر الفصل والسنة");
      return;
    }
    if (!question().trim()) {
      toast.error("أدخل نص السؤال");
      return;
    }

    // Keep track of which non-empty option matches the chosen correctIndex
    const rawOptions = options();
    const mappedOptions = rawOptions
      .map((text, idx) => ({ text: text.trim(), isCorrect: idx === correctIndex() }))
      .filter((o) => o.text.length > 0);

    if (mappedOptions.length < 2) {
      toast.error("أدخل خيارين على الأقل");
      return;
    }

    const filledOptions = mappedOptions.map((o) => o.text);
    const resolvedCorrectIdx = mappedOptions.findIndex((o) => o.isCorrect);
    const finalCorrectIndex = resolvedCorrectIdx >= 0 ? resolvedCorrectIdx : 0;

    setSaving(true);

    let finalPassageId = passageId();
    if (showNewPassage() && newPassageText().trim()) {
      const id = await insertPassage(props.subjectId, {
        content: newPassageText().trim(),
        season_id: seasonId(),
        year_id: yearId(),
      });
      if (id) finalPassageId = id;
    }

    let userId = "";
    try {
      userId = JSON.parse(localStorage.getItem("user") ?? "{}").id ?? "";
    } catch {
      userId = "";
    }

    const data = {
      subject: props.subjectId,
      season_id: seasonId(),
      year_id: yearId(),
      question: question().trim(),
      explanation: explanation().trim() || null,
      options: filledOptions,
      correctIndex: finalCorrectIndex,
      user_id: userId,
      passage_id: finalPassageId ?? null,
      image_url: imageUrl() ?? null,
    };

    if (isEdit() && props.editQuestion) {
      const res = await updateQuestion(
        props.subjectId,
        props.editQuestion.$id,
        data,
      );
      setSaving(false);
      if (res?.error) return;
    } else {
      await insertQuestion(props.subjectId, data);
      setSaving(false);
    }

    props.onComplete();
  };

  return (
    <div
      class={props.compact ? "space-y-3 text-right" : "space-y-4 text-right"}
      dir="rtl"
    >
      <SectionSelectors
        sections={props.sections}
        seasonId={seasonId()}
        yearId={yearId()}
        onSeasonChange={setSeasonId}
        onYearChange={setYearId}
      />

      <label class="flex flex-col gap-1.5">
        <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
          نص السؤال
        </span>
        <textarea
          value={question()}
          onInput={(e) => setQuestion(e.currentTarget.value)}
          placeholder="اكتب نص السؤال هنا..."
          rows={props.compact ? 2 : 3}
          dir="auto"
          class={fieldCls}
        />
      </label>

      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
            الخيارات
            <span class="text-ink-muted-light dark:text-ink-muted-dark mr-1.5 font-normal">
              (اضغط على الرقم لتحديد الإجابة الصحيحة)
            </span>
          </span>
          <Show when={options().length < 5}>
            <button
              type="button"
              onClick={() => setOptions([...options(), ""])}
              class="text-main hover:bg-main/10 flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition-colors"
            >
              <Plus class="size-3.5" />
              <span>إضافة خيار</span>
            </button>
          </Show>
        </div>

        <For each={options()}>
          {(opt, i) => {
            const isCorrect = () => correctIndex() === i();
            return (
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleCorrect(i())}
                  class={`flex size-9 shrink-0 items-center justify-center rounded-xl border text-xs font-black transition-all active:scale-95 ${
                    isCorrect()
                      ? "border-emerald-500 bg-emerald-500 text-white shadow-sm"
                      : "border-line-light bg-base-light text-ink-muted-light hover:border-emerald-400 hover:text-emerald-600 dark:border-line-dark dark:bg-base-dark dark:text-ink-muted-dark"
                  }`}
                  title="تعيين كإجابة صحيحة"
                  aria-label={`تعيين الخيار ${i() + 1} كإجابة صحيحة`}
                  aria-pressed={isCorrect()}
                >
                  {isCorrect() ? <Check class="size-4" /> : i() + 1}
                </button>
                <input
                  value={opt}
                  onInput={(e) => updateOption(i(), e.currentTarget.value)}
                  placeholder={`الخيار ${i() + 1}${i() < 2 ? " *" : ""}`}
                  required={i() < 2}
                  dir="auto"
                  class={`min-w-0 flex-1 rounded-xl border px-3.5 py-2.5 text-sm transition-colors outline-none ${
                    isCorrect()
                      ? "border-emerald-400/70 bg-emerald-50/60 text-ink-light focus:border-emerald-500 dark:border-emerald-700/60 dark:bg-emerald-950/20 dark:text-ink-dark"
                      : "border-line-light bg-base-light text-ink-light placeholder:text-ink-muted-light focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark dark:focus:border-main"
                  }`}
                />
                <Show when={i() >= 2 && options().length > 2}>
                  <button
                    type="button"
                    onClick={() => removeOption(i())}
                    class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-500 transition-colors hover:bg-red-500/20"
                    title="حذف هذا الخيار"
                    aria-label={`حذف الخيار ${i() + 1}`}
                  >
                    <X class="size-4" />
                  </button>
                </Show>
              </div>
            );
          }}
        </For>
      </div>

      <label class="flex flex-col gap-1.5">
        <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
          الشرح
          <span class="text-ink-muted-light dark:text-ink-muted-dark mr-1 font-normal">
            (اختياري)
          </span>
        </span>
        <textarea
          value={explanation()}
          onInput={(e) => setExplanation(e.currentTarget.value)}
          placeholder="أضف شرحاً يظهر للطالب بعد الإجابة..."
          rows={props.compact ? 2 : 2}
          dir="auto"
          class="border-line-light bg-base-light text-ink-light placeholder:text-ink-muted-light dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark w-full rounded-xl border px-3.5 py-2.5 text-sm transition-colors outline-none focus:border-amber-400"
        />
      </label>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* صورة السؤال */}
        <div class="border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark space-y-2.5 rounded-2xl border p-3.5">
          <p class="text-ink-soft-light dark:text-ink-soft-dark flex items-center gap-1.5 text-xs font-bold">
            <ImagePlus class="size-3.5" />
            <span>صورة السؤال (اختياري)</span>
          </p>

          <Show when={imageUrl()}>
            <div class="relative overflow-hidden rounded-xl border border-line-light dark:border-line-dark">
              <img
                src={imageUrl()!}
                alt="صورة السؤال"
                class="bg-chip-light dark:bg-chip-dark max-h-40 w-full object-contain"
              />
              <div class="absolute top-2 left-2 flex items-center gap-1.5">
                <label
                  class="flex size-8 cursor-pointer items-center justify-center rounded-xl bg-black/60 text-white shadow-sm backdrop-blur-sm transition hover:bg-black/75"
                  title="استبدال الصورة"
                >
                  <Show
                    when={imageUploading()}
                    fallback={<RefreshCw class="size-3.5" />}
                  >
                    <LoaderCircle class="size-3.5 animate-spin" />
                  </Show>
                  <input
                    type="file"
                    accept="image/*"
                    class="hidden"
                    onChange={async (e) => {
                      const file = e.currentTarget.files?.[0];
                      if (!file) return;
                      setImageUploading(true);
                      try {
                        await deleteQuestionImage(imageUrl()!);
                        const url = await uploadQuestionImage(file);
                        setImageUrl(url);
                        toast.success("تم تغيير الصورة");
                      } catch {
                        toast.error("فشل تغيير الصورة");
                      } finally {
                        setImageUploading(false);
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteQuestionImage(imageUrl()!);
                    setImageUrl(null);
                  }}
                  class="flex size-8 items-center justify-center rounded-xl bg-red-500 text-white shadow-sm transition hover:bg-red-600"
                  title="حذف الصورة"
                  aria-label="حذف الصورة"
                >
                  <Trash2 class="size-3.5" />
                </button>
              </div>
            </div>
          </Show>

          <Show when={!imageUrl()}>
            <label
              class={`border-line-light hover:border-main/60 dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-4 transition-colors ${imageUploading() ? "pointer-events-none opacity-60" : ""}`}
            >
              <Show
                when={imageUploading()}
                fallback={<ImagePlus class="size-5 opacity-75" />}
              >
                <LoaderCircle class="text-main size-5 animate-spin" />
              </Show>
              <span class="text-xs font-medium">
                {imageUploading() ? "جاري رفع الصورة..." : "اضغط لرفع صورة"}
              </span>
              <input
                type="file"
                accept="image/*"
                class="hidden"
                onChange={async (e) => {
                  const file = e.currentTarget.files?.[0];
                  if (!file) return;
                  setImageUploading(true);
                  try {
                    const url = await uploadQuestionImage(file);
                    setImageUrl(url);
                    toast.success("تم رفع الصورة");
                  } catch {
                    toast.error("فشل رفع الصورة");
                  } finally {
                    setImageUploading(false);
                  }
                }}
              />
            </label>
          </Show>
        </div>

        {/* المقالة المرتبطة */}
        <div class="border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark space-y-2.5 rounded-2xl border p-3.5">
          <div class="flex items-center justify-between gap-2">
            <p class="text-ink-soft-light dark:text-ink-soft-dark flex items-center gap-1.5 text-xs font-bold">
              <FileText class="size-3.5" />
              <span>مقالة مرتبطة (اختياري)</span>
            </p>
            <button
              type="button"
              onClick={() => {
                setShowNewPassage(!showNewPassage());
                setPassageId(null);
                setNewPassageText("");
              }}
              class="text-main flex items-center gap-1 text-[11px] font-bold hover:underline"
            >
              <Show
                when={showNewPassage()}
                fallback={
                  <>
                    <Plus class="size-3" />
                    <span>جديدة</span>
                  </>
                }
              >
                <ArrowRight class="size-3" />
                <span>اختر موجودة</span>
              </Show>
            </button>
          </div>

          <Show when={!showNewPassage()}>
            <select
              class="border-line-light bg-surface-light text-ink-light focus:border-main dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark dark:focus:border-main w-full rounded-xl border px-3 py-2 text-xs outline-none"
              onChange={(e) => setPassageId(e.currentTarget.value || null)}
            >
              <option value="" selected={!passageId()}>
                بدون مقالة
              </option>
              <For each={passages() ?? []}>
                {(p) => (
                  <option value={p.$id} selected={passageId() === p.$id}>
                    [{p.$id.slice(0, 6)}] {p.content.slice(0, 45)}...
                  </option>
                )}
              </For>
            </select>

            <Show when={selectedPassageContent()}>
              <div
                class="rounded-xl bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-800 dark:bg-amber-400/10 dark:text-amber-300"
                dir="auto"
              >
                <p class="mb-1 flex items-center gap-1 font-bold">
                  <BookOpen class="size-3" />
                  <span>معاينة المقالة:</span>
                </p>
                <p class="line-clamp-3 whitespace-pre-wrap">
                  {selectedPassageContent()}
                </p>
              </div>
            </Show>
          </Show>

          <Show when={showNewPassage()}>
            <textarea
              value={newPassageText()}
              onInput={(e) => setNewPassageText(e.currentTarget.value)}
              placeholder="أدخل نص المقالة الجديدة..."
              rows={3}
              dir="auto"
              class="border-line-light bg-surface-light text-ink-light placeholder:text-ink-muted-light focus:border-main dark:border-line-dark dark:bg-surface-dark dark:text-ink-dark dark:focus:border-main w-full rounded-xl border px-3 py-2 text-xs outline-none"
            />
          </Show>
        </div>
      </div>

      <div class="flex gap-2 pt-1">
        <button
          type="button"
          onClick={save}
          disabled={saving() || imageUploading()}
          class="bg-main flex flex-1 items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-bold text-white shadow-sm transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
        >
          <Show
            when={saving()}
            fallback={
              <Show when={isEdit()} fallback={<Plus class="size-4" />}>
                <Save class="size-4" />
              </Show>
            }
          >
            <LoaderCircle class="size-4 animate-spin" />
          </Show>
          <span>
            {saving()
              ? "جاري الحفظ..."
              : isEdit()
                ? "حفظ التعديلات"
                : "حفظ السؤال"}
          </span>
        </button>

        <Show when={props.onCancel}>
          <button
            type="button"
            disabled={saving()}
            onClick={() => props.onCancel?.()}
            class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-5 py-3 text-sm font-bold transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            إلغاء
          </button>
        </Show>
      </div>
    </div>
  );
}
