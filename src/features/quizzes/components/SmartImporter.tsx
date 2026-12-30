import { createSignal, Show } from "solid-js";
import {
  ChevronDown,
  Info,
  LoaderCircle,
  Search,
  Sparkles,
  Upload,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { supabase } from "../../shared/services/supabase";
import { insertPassage } from "../services/passages";
import type { Section } from "../services/types";
import { SectionSelectors } from "./SectionSelectors";

export function SmartImporter(props: {
  subjectId: string;
  sections: Section[];
  onComplete: () => void;
}) {
  const [rawText, setRawText] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [seasonId, setSeasonId] = createSignal<number | null>(null);
  const [yearId, setYearId] = createSignal<number | null>(null);

  const previewCount = () => {
    const lines = rawText().split("\n");
    return lines.filter((l) => l.trim().startsWith("#")).length;
  };

  const parseAndUpload = async () => {
    if (!seasonId() || !yearId()) {
      toast.error("يرجى اختيار الفصل والسنة أولاً");
      return;
    }
    setLoading(true);

    const inputLines = rawText().split("\n");
    const questionBlocks: { text: string; passageText: string | null }[] = [];
    let currentPassageText: string | null = null;
    let currentQuestionLines: string[] = [];

    const flushQuestion = () => {
      if (currentQuestionLines.length > 0) {
        questionBlocks.push({
          text: currentQuestionLines.join("\n").trim(),
          passageText: currentPassageText,
        });
        currentQuestionLines = [];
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
      } else if (
        trimmed.startsWith("=") ||
        trimmed.startsWith("+") ||
        trimmed.startsWith("!")
      ) {
        currentQuestionLines.push(trimmed);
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
        subject_id: props.subjectId,
        season_id: seasonId(),
        year_id: yearId(),
        question,
        explanation,
        options,
        correct_index,
        passage_id,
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

    for (const q of questions) {
      // ask for the status back: a contributor's rows are saved as "pending"
      const { data: row, error: qErr } = await supabase
        .from("questions")
        .insert(q)
        .select("status")
        .single();
      if (qErr) {
        failCount++;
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

    if (successCount > 0) {
      setRawText("");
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

      <textarea
        value={rawText()}
        onInput={(e) => setRawText(e.currentTarget.value)}
        placeholder={
          "@ نص المقالة هنا...\n\n# السؤال الأول\n= خيار خاطئ\n+ خيار صحيح\n! شرح اختياري\n\n@@\n\n# سؤال عادي بدون مقالة\n+ ..."
        }
        class="border-line-light bg-base-light text-ink-light placeholder:text-ink-muted-light focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark dark:focus:border-main h-64 w-full overflow-x-auto rounded-2xl border p-3.5 text-sm leading-relaxed transition-colors outline-none placeholder:text-right"
        dir="auto"
      />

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
