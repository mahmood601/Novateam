import { createMemo, createSignal, For, Show } from "solid-js";
import {
  AlertTriangle,
  ChevronDown,
  FileText,
  FileUp,
  Info,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Search,
  Sparkles,
  Upload,
  X,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { supabase } from "../../shared/services/supabase";
import { insertPassage } from "../services/passages";
import type { Section } from "../services/types";
import { SectionSelectors } from "./SectionSelectors";

const SHARED_TEXT_METRICS =
  "box-border px-2.5 sm:px-3.5 text-sm leading-relaxed whitespace-pre-wrap break-words";

type IssueReason = "no-options" | "no-correct";

type QuestionIssue = {
  qNum: number;
  lineIndex: number;
  reason: IssueReason;
};

type AnnotatedLine = {
  text: string;
  qNum: number | null;
  issue: IssueReason | null;
};

export function SmartImporter(props: {
  subjectId: string;
  sections: Section[];
  onComplete: () => void;
}) {
  const [rawText, setRawText] = createSignal("");
  const [importedFileName, setImportedFileName] = createSignal("");
  const [readingFile, setReadingFile] = createSignal(false);
  const [expanded, setExpanded] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [seasonId, setSeasonId] = createSignal<number | null>(null);
  const [yearId, setYearId] = createSignal<number | null>(null);
  let fileInputRef: HTMLInputElement | undefined;
  let scrollContainerRef: HTMLDivElement | undefined;

  const parsedPreview = createMemo(() => {
    const rawLines = rawText().split("\n");
    const lines: AnnotatedLine[] = rawLines.map((text) => ({
      text,
      qNum: null,
      issue: null,
    }));
    const issues: QuestionIssue[] = [];

    let qNum = 0;
    let currentQStart: number | null = null;
    let currentQNum = 0;
    let optionCount = 0;
    let hasCorrect = false;

    const flush = () => {
      if (currentQStart === null) return;
      let reason: IssueReason | null = null;
      if (optionCount === 0) reason = "no-options";
      else if (!hasCorrect) reason = "no-correct";

      if (reason) {
        lines[currentQStart].issue = reason;
        issues.push({ qNum: currentQNum, lineIndex: currentQStart, reason });
      }
      currentQStart = null;
    };

    for (let i = 0; i < rawLines.length; i++) {
      const trimmed = rawLines[i].trim();
      if (trimmed === "@@" || trimmed.startsWith("@")) {
        flush();
      } else if (trimmed.startsWith("#")) {
        flush();
        qNum++;
        currentQStart = i;
        currentQNum = qNum;
        optionCount = 0;
        hasCorrect = false;
        lines[i].qNum = qNum;
      } else if (currentQStart !== null) {
        if (trimmed.startsWith("+")) {
          optionCount++;
          hasCorrect = true;
        } else if (trimmed.startsWith("=")) {
          optionCount++;
        }
      }
    }
    flush();

    return { lines, count: qNum, issues };
  });

  const previewCount = () => parsedPreview().count;
  const issues = () => parsedPreview().issues;

  const scrollToQuestion = (qNum: number) => {
    const el = scrollContainerRef?.querySelector(`[data-q-num="${qNum}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const handleFileImport = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    setReadingFile(true);
    try {
      const content = await file.text();
      const normalized = content
        .replace(/^\uFEFF/, "")
        .replace(/\r\n?/g, "\n");
      setRawText(normalized);
      setImportedFileName(file.name);

      const count = normalized
        .split("\n")
        .filter((l) => l.trim().startsWith("#")).length;
      if (count > 0) {
        toast.success(`تم استيراد ${count} سؤال من ${file.name}`);
      } else {
        toast.info(
          `تم تحميل الملف (${file.name}) — لم يُكتشف أي سؤال يبدأ بـ #`,
        );
      }
    } catch {
      toast.error("تعذر قراءة الملف النصي، يرجى المحاولة مرة أخرى");
    } finally {
      setReadingFile(false);
      input.value = "";
    }
  };

  const clearText = () => {
    setRawText("");
    setImportedFileName("");
    if (fileInputRef) fileInputRef.value = "";
  };

  const parseAndUpload = async () => {
    if (!seasonId() || !yearId()) {
      toast.error("يرجى اختيار الفصل والسنة أولاً");
      return;
    }
    setLoading(true);

    const inputLines = rawText().split("\n");
    const questionBlocks: {
      text: string;
      rawBlock: string;
      passageText: string | null;
    }[] = [];
    let currentPassageText: string | null = null;
    let currentQuestionLines: string[] = [];
    let currentRawLines: string[] = [];

    const flushQuestion = () => {
      if (currentQuestionLines.length > 0) {
        questionBlocks.push({
          text: currentQuestionLines.join("\n").trim(),
          rawBlock: currentRawLines.join("\n").trim(),
          passageText: currentPassageText,
        });
        currentQuestionLines = [];
        currentRawLines = [];
      }
    };

    for (const line of inputLines) {
      const trimmed = line.trim();
      if (trimmed === "@@") {
        flushQuestion();
        currentPassageText = null;
      } else if (trimmed.startsWith("@")) {
        flushQuestion();
        currentPassageText = trimmed.slice(1).trim();
      } else if (trimmed.startsWith("#")) {
        flushQuestion();
        currentQuestionLines = [trimmed.slice(1).trim()];
        currentRawLines = [trimmed];
      } else if (
        trimmed.startsWith("=") ||
        trimmed.startsWith("+") ||
        trimmed.startsWith("!")
      ) {
        currentQuestionLines.push(trimmed);
        currentRawLines.push(trimmed);
      } else if (
        trimmed &&
        currentPassageText !== null &&
        currentQuestionLines.length === 0
      ) {
        currentPassageText += "\n" + trimmed;
      }
    }
    flushQuestion();

    if (questionBlocks.length === 0) {
      toast.error("لم يتم العثور على أسئلة في النص");
      setLoading(false);
      console.log("[SmartImporter] No questions found");
      return;
    }

    const passageCache = new Map<string, string>();
    for (const block of questionBlocks) {
      if (block.passageText && !passageCache.has(block.passageText)) {
        const id = await insertPassage(props.subjectId, {
          content: block.passageText,
          season_id: seasonId(),
          year_id: yearId(),
        });
        if (id) passageCache.set(block.passageText, id);
      }
    }

    const questions = questionBlocks.map((block) => {
      const blockLines = block.text.split(/\n(?=[=+!])/g);
      const question = blockLines[0].trim();
      const optionLines = blockLines.filter(
        (l) => l.trim().startsWith("=") || l.trim().startsWith("+"),
      );
      const correctLine = optionLines.findIndex((l) => l.startsWith("+"));
      const correct_index = correctLine >= 0 ? correctLine : 0;
      const options = optionLines.map((l) =>
        l.trim().replace(/^[=+]/, "").trim(),
      );
      const explLine = blockLines.find((l) => l.trim().startsWith("!"));
      const explanation = explLine ? explLine.replace("!", "").trim() : null;
      const passage_id = block.passageText
        ? passageCache.get(block.passageText) ?? null
        : null;

      return {
        rawBlock: block.rawBlock,
        passageText: block.passageText,
        payload: {
          subject_id: props.subjectId,
          season_id: seasonId(),
          year_id: yearId(),
          question,
          explanation,
          options,
          correct_index,
          passage_id,
        },
      };
    });

    const [current, setCurrent] = createSignal(0);
    const [failed, setFailed] = createSignal(0);
    const total = questions.length;

    const toastId = toast.custom(
      () => {
        const pct = () => Math.round((current() / total) * 100);
        const isDone = () => current() + failed() >= total;

        return (
          <div
            dir="rtl"
            class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark min-w-[260px] rounded-2xl border px-4 py-3 shadow-lg"
          >
            <div class="mb-2 flex items-center justify-between gap-2">
              <span class="text-ink-light dark:text-ink-dark flex items-center gap-1.5 text-xs font-black">
                <Upload class="text-main size-3.5" />
                <span>رفع الأسئلة</span>
              </span>
              <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold tabular-nums">
                {current()}/{total}
              </span>
            </div>
            <div class="bg-chip-light dark:bg-chip-dark h-2 overflow-hidden rounded-full">
              <div
                class="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct()}%`,
                  background: isDone()
                    ? failed() > 0
                      ? "#f97316"
                      : "#10b981"
                    : "var(--color-main, #06b6d4)",
                }}
              />
            </div>
            <p class="text-ink-muted-light dark:text-ink-muted-dark mt-1.5 text-right text-[11px] font-medium">
              {isDone()
                ? failed() > 0
                  ? `نجح ${current()} · فشل ${failed()}`
                  : "اكتمل الرفع بنجاح"
                : "جاري الرفع..."}
            </p>
          </div>
        );
      },
      { duration: Infinity, unmountDelay: 0 },
    );

    let successCount = 0;
    let failCount = 0;
    let pendingCount = 0;
    const failedBlocks: { rawBlock: string; passageText: string | null }[] = [];

    for (const q of questions) {
      // ask for the status back: a contributor's rows are saved as "pending"
      const { data: row, error: qErr } = await supabase
        .from("questions")
        .insert(q.payload)
        .select("status")
        .single();
      if (qErr) {
        failCount++;
        failedBlocks.push({
          rawBlock: q.rawBlock,
          passageText: q.passageText,
        });
        setFailed(failCount);
      } else {
        successCount++;
        if (row?.status && row.status !== "published") pendingCount++;
        setCurrent(successCount);
      }
    }

    setTimeout(() => toast.dismiss(toastId), 2000);
    setLoading(false);

    if (pendingCount > 0) {
      toast.success(`أُرسل ${pendingCount} سؤال للمراجعة قبل ظهورها للطلاب`);
    }

    if (failCount > 0) {
      // الاحتفاظ بالأسئلة التي فشل رفعها فقط حتى لا تضيع البيانات
      const rebuiltLines: string[] = [];
      let prevPassage: string | null = null;
      for (const fb of failedBlocks) {
        if (fb.passageText !== prevPassage) {
          if (fb.passageText === null) {
            rebuiltLines.push("@@", "");
          } else {
            rebuiltLines.push(`@ ${fb.passageText}`, "");
          }
          prevPassage = fb.passageText;
        }
        rebuiltLines.push(fb.rawBlock, "");
      }
      setRawText(rebuiltLines.join("\n").trim());
      setImportedFileName("");
      toast.error(
        successCount > 0
          ? `نجح ${successCount} وبقي ${failCount} سؤال في المربع لإعادة المحاولة`
          : `فشل رفع ${failCount} سؤال — بقيت الأسئلة في المربع لإعادة المحاولة`,
      );
      if (successCount > 0) props.onComplete();
    } else if (successCount > 0) {
      clearText();
      props.onComplete();
    }
  };

  return (
    <div class="space-y-4" dir="rtl">
      <SectionSelectors
        sections={props.sections}
        seasonId={seasonId()}
        yearId={yearId()}
        onSeasonChange={setSeasonId}
        onYearChange={setYearId}
      />

      <details class="group border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark rounded-2xl border">
        <summary class="text-ink-soft-light dark:text-ink-soft-dark flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-bold">
          <span class="flex items-center gap-1.5">
            <Info class="text-main size-3.5" />
            <span>تعليمات التنسيق</span>
          </span>
          <ChevronDown class="size-4 opacity-70 transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <div class="border-line-light dark:border-line-dark space-y-2 border-t px-4 py-3 text-xs leading-relaxed">
          <p class="text-ink-soft-light dark:text-ink-soft-dark flex flex-wrap items-center gap-1.5">
            <code class="bg-main/10 text-main rounded-md px-1.5 py-0.5 font-mono font-bold">
              @
            </code>
            <span>نص المقالة — تفعيل مقالة للأسئلة التالية</span>
          </p>
          <p class="text-ink-soft-light dark:text-ink-soft-dark flex flex-wrap items-center gap-1.5">
            <code class="bg-chip-light text-ink-light dark:bg-chip-dark dark:text-ink-dark rounded-md px-1.5 py-0.5 font-mono font-bold">
              @@
            </code>
            <span>إلغاء المقالة (العودة للأسئلة العادية بعدها)</span>
          </p>
          <div class="flex flex-wrap items-center gap-2 pt-0.5">
            <span class="inline-flex items-center gap-1">
              <code class="rounded-md bg-purple-500/10 px-1.5 py-0.5 font-mono font-bold text-purple-700 dark:bg-purple-400/15 dark:text-purple-300">
                #
              </code>
              <span class="text-ink-soft-light dark:text-ink-soft-dark">
                سؤال
              </span>
            </span>
            <span class="inline-flex items-center gap-1">
              <code class="rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-mono font-bold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                +
              </code>
              <span class="text-ink-soft-light dark:text-ink-soft-dark">
                صحيح
              </span>
            </span>
            <span class="inline-flex items-center gap-1">
              <code class="rounded-md bg-red-500/10 px-1.5 py-0.5 font-mono font-bold text-red-600 dark:bg-red-500/15 dark:text-red-400">
                =
              </code>
              <span class="text-ink-soft-light dark:text-ink-soft-dark">
                خاطئ
              </span>
            </span>
            <span class="inline-flex items-center gap-1">
              <code class="rounded-md bg-amber-500/10 px-1.5 py-0.5 font-mono font-bold text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                !
              </code>
              <span class="text-ink-soft-light dark:text-ink-soft-dark">
                شرح
              </span>
            </span>
          </div>
        </div>
      </details>

      {/* شريط استيراد ملف نصي + توسيع/تصغير المربع */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,text/plain"
            onChange={handleFileImport}
            class="hidden"
            aria-label="استيراد ملف أسئلة نصي"
          />
          <button
            type="button"
            disabled={loading() || readingFile()}
            onClick={() => fileInputRef?.click()}
            class="border-line-light bg-base-light text-ink-light hover:border-main hover:text-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:hover:border-main inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Show
              when={readingFile()}
              fallback={<FileUp class="text-main size-3.5" />}
            >
              <LoaderCircle class="text-main size-3.5 animate-spin" />
            </Show>
            <span>
              {readingFile() ? "جاري قراءة الملف..." : "استيراد من ملف نصي"}
            </span>
          </button>

          <Show when={importedFileName()}>
            <span class="bg-chip-light text-ink-soft-light dark:bg-chip-dark dark:text-ink-soft-dark inline-flex max-w-[180px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold">
              <FileText class="text-main size-3 shrink-0" />
              <span class="truncate">{importedFileName()}</span>
              <button
                type="button"
                onClick={clearText}
                aria-label="إزالة الملف ومسح النص"
                class="hover:text-ink-light dark:hover:text-ink-dark shrink-0 opacity-70 transition-opacity hover:opacity-100"
              >
                <X class="size-3" />
              </button>
            </span>
          </Show>
        </div>

        <div class="flex items-center gap-1.5">
          <Show when={rawText().length > 0 && !importedFileName()}>
            <button
              type="button"
              disabled={loading()}
              onClick={clearText}
              class="text-ink-muted-light hover:text-ink-light dark:text-ink-muted-dark dark:hover:text-ink-dark inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50"
            >
              <X class="size-3" />
              <span>مسح</span>
            </button>
          </Show>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded() ? "تصغير مربع الإدخال" : "توسيع مربع الإدخال"}
            class="border-line-light bg-base-light text-ink-soft-light hover:border-main hover:text-main dark:border-line-dark dark:bg-base-dark dark:text-ink-soft-dark dark:hover:border-main inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors"
          >
            <Show
              when={expanded()}
              fallback={<Maximize2 class="size-3" />}
            >
              <Minimize2 class="size-3" />
            </Show>
            <span>{expanded() ? "تصغير" : "توسيع"}</span>
          </button>
        </div>
      </div>

      {/* مربع إدخال الأسئلة مع ترقيم جانبي بجانب كل # دون حجب المحتوى */}
      <div
        ref={scrollContainerRef}
        class={`border-line-light bg-base-light focus-within:border-main dark:border-line-dark dark:bg-base-dark dark:focus-within:border-main w-full overflow-y-auto rounded-2xl border transition-[height,border-color] duration-200 ${
          expanded() ? "h-[32rem]" : "h-64"
        }`}
      >
        <div class="relative min-h-full w-full" dir="rtl">
          {/* طبقة محاذاة مطابقة لبناء ارتفاع كل سطر ووضع رقم السؤال في الهامش الجانبي */}
          <div
            class="pointer-events-none relative min-h-full w-full py-3.5"
            aria-hidden="true"
          >
            <div class="bg-chip-light/40 border-line-light/70 dark:bg-chip-dark/30 dark:border-line-dark/70 pointer-events-none absolute inset-y-0 right-0 w-7 border-l sm:w-9" />
            <For each={parsedPreview().lines}>
              {(line) => (
                <div
                  class="grid grid-cols-[1.75rem_minmax(0,1fr)] sm:grid-cols-[2.25rem_minmax(0,1fr)]"
                  data-q-num={line.qNum ?? undefined}
                >
                  <div class="relative z-10 flex items-start justify-center select-none">
                    <Show when={line.qNum !== null}>
                      <span
                        class={`mt-[3px] inline-flex min-w-[1.125rem] items-center justify-center rounded-md px-0.5 py-0.5 text-[9px] sm:min-w-[1.25rem] sm:px-1 sm:text-[10px] leading-none font-bold tabular-nums ${
                          line.issue === "no-options"
                            ? "bg-red-500/15 text-red-600 ring-1 ring-red-500/40 dark:bg-red-500/20 dark:text-red-400"
                            : line.issue === "no-correct"
                              ? "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/40 dark:bg-amber-400/20 dark:text-amber-300"
                              : "bg-purple-500/10 text-purple-700 dark:bg-purple-400/15 dark:text-purple-300"
                        }`}
                      >
                        {line.qNum}
                      </span>
                    </Show>
                  </div>
                  <div
                    class={`${SHARED_TEXT_METRICS} text-transparent select-none`}
                  >
                    {line.text || "\u200b"}
                  </div>
                </div>
              )}
            </For>
          </div>

          <textarea
            value={rawText()}
            onInput={(e) => setRawText(e.currentTarget.value)}
            placeholder={
              "@ نص المقالة هنا...\n\n# السؤال الأول\n= خيار خاطئ\n+ خيار صحيح\n! شرح اختياري\n\n@@\n\n# سؤال عادي بدون مقالة\n+ ..."
            }
            class={`text-ink-light placeholder:text-ink-muted-light dark:text-ink-dark dark:placeholder:text-ink-muted-dark absolute inset-y-0 right-7 left-0 h-full w-[calc(100%-1.75rem)] sm:right-9 sm:w-[calc(100%-2.25rem)] resize-none overflow-hidden bg-transparent py-3.5 outline-none placeholder:text-right ${SHARED_TEXT_METRICS}`}
            dir="rtl"
          />
        </div>
      </div>

      {/* تنبيهات فورية قبل الرفع للأسئلة الناقصة */}
      <Show when={issues().length > 0}>
        <div class="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs dark:border-amber-400/25 dark:bg-amber-400/10">
          <div class="mb-1.5 flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
            <AlertTriangle class="size-3.5 shrink-0" />
            <span>
              انتبه: {issues().length}{" "}
              {issues().length === 1 ? "سؤال يحتاج مراجعة" : "أسئلة تحتاج مراجعة"}{" "}
              قبل الرفع
            </span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <For each={issues()}>
              {(item) => (
                <button
                  type="button"
                  onClick={() => scrollToQuestion(item.qNum)}
                  class={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-opacity hover:opacity-80 ${
                    item.reason === "no-options"
                      ? "bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-300"
                      : "bg-amber-500/20 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200"
                  }`}
                >
                  <span class="tabular-nums">#{item.qNum}</span>
                  <span>
                    {item.reason === "no-options"
                      ? "بدون خيارات"
                      : "بدون (+)"}
                  </span>
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>

      <Show when={previewCount() > 0}>
        <div class="bg-main/10 text-main mx-auto flex w-fit items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold tabular-nums">
          <Search class="size-3.5" />
          <span>تم اكتشاف {previewCount()} سؤال جاهز للرفع</span>
        </div>
      </Show>

      <button
        type="button"
        disabled={loading() || previewCount() === 0}
        onClick={parseAndUpload}
        class="bg-main flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold text-white shadow-sm transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
      >
        <Show when={loading()} fallback={<Sparkles class="size-4" />}>
          <LoaderCircle class="size-4 animate-spin" />
        </Show>
        <span>
          {loading()
            ? "جاري التحليل والرفع..."
            : `تحليل ورفع ${previewCount() > 0 ? previewCount() + " أسئلة" : "الكل"} دفعة واحدة`}
        </span>
      </button>
    </div>
  );
}
