import {
  createEffect,
  createMemo,
  createSignal,
  refresh,
  Show,
} from "solid-js";
import { Download, LoaderCircle } from "@lucide/solid";
import { toast } from "solid-sonner";
import {
  addQuestionsToFirstDB,
  getAnswers,
  getQuestions,
} from "../../quizzes/services/local/indexeddb";
import { updateStore } from "../../quizzes/stores/stores/updateStore";
import { BoxSnowCap } from "./Snow/Snowfall";
import type { SeasonEventId } from "../lib/seasonalEvents";

export default function Box(props: {
  subject?: string;
  info: string;
  link: string;
  children?: any;
  /** اختياري: إظهار/إخفاء الثلج المتراكم فوق الصندوق (افتراضياً يتبع مناسبة AppName) */
  showSnow?: boolean;
  /** اختياري: لتجربة تأثير موسمي فوراً بدون تغيير تاريخ الجهاز */
  forceEvent?: SeasonEventId | null;
}) {
  const [downloadStatus, setDownloadStatus] = createSignal<"pending" | "">("");

  const stats = createMemo(async () => {
    if (!props.subject) {
      return { qLen: 0, aLen: 0 };
    }
    const q = await getQuestions(props.subject);
    const a = await getAnswers(props.subject);

    return {
      qLen: q?.length || 0,
      aLen: Array.isArray(a) ? a.filter((i) => i.answer).length : 0,
    };
  });

  const percentage = () => {
    const s = stats();
    return s && s.qLen ? Math.round((s.aLen / s.qLen) * 100) : 0;
  };

  const counts = () => {
    const s = stats();
    if (!s || !s.qLen) return null;
    return `${s.aLen} / ${s.qLen} سؤال`;
  };

  createEffect(
    () => updateStore.pending.length,
    (_len, prev) => {
      if (prev === undefined) return; // بديل defer: true في Solid 2.0
      void refresh(stats);
    },
  );

  const handleDownload = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const subject = props.subject;
    if (!subject || downloadStatus() === "pending") return;

    setDownloadStatus("pending");
    const task = addQuestionsToFirstDB(subject, true, true)
      .then(() => refresh(stats))
      .finally(() => setDownloadStatus(""));

    toast.promise(task, {
      loading: "جار التحميل ...",
      success: "تم التحميل",
      error: (err) => String(err ?? "حدث خطأ أثناء التحميل"),
    });
  };

  return (
    <a
      href={props.link}
      class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark relative flex w-full flex-col gap-3 rounded-3xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-md active:scale-[0.99] dark:hover:border-cyan-700"
    >
      {/* ثلج متراكم فوق الصندوق في فترة الكريسماس */}
      <Show when={props.showSnow !== false}>
        <BoxSnowCap
          seed={props.subject ?? props.info}
          forceEvent={props.forceEvent}
        />
      </Show>

      {/* الصف العلوي: أيقونة المادة + الاسم + دائرة التقدم */}
      <div class="flex items-center gap-3">
        <img
          src={"/subjectsIcons/" + props.subject + ".webp"}
          alt={props.info}
          class="from-main/20 to-main/5 size-14 shrink-0 rounded-2xl bg-linear-to-br object-cover"
        />

        <div class="min-w-0 flex-1">
          <p class="text-ink-light dark:text-ink-dark line-clamp-2 text-sm font-black leading-snug">
            {props.info}
          </p>
          <p class="text-ink-muted-light dark:text-ink-muted-dark mt-1 text-[11px] font-medium tabular-nums">
            {counts() ?? "لم تُحمّل الأسئلة بعد"}
          </p>
          {props.children}
        </div>

        {/* مؤشر التقدم */}
        <div
          style={{
            background: `conic-gradient(var(--color-main) ${percentage()}%, var(--color-chip-light, rgba(148,163,184,0.22)) 0)`,
          }}
          class="flex size-14 shrink-0 items-center justify-center rounded-full p-1 transition-all duration-500"
        >
          <div class="bg-surface-light dark:bg-surface-dark flex size-full items-center justify-center rounded-full">
            <span class="text-ink-light dark:text-ink-dark text-[11px] font-black tabular-nums">
              {percentage()}%
            </span>
          </div>
        </div>
      </div>

      {/* شريط الإجراء السفلي */}
      <div class="border-line-light dark:border-line-dark flex items-center justify-between border-t pt-2.5">
        <span class="text-ink-muted-light dark:text-ink-muted-dark text-[11px] font-bold transition-colors group-hover:text-cyan-600 dark:group-hover:text-cyan-400">
          فتح المادة
        </span>

        <button
          type="button"
          disabled={downloadStatus() === "pending"}
          onClick={handleDownload}
          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all hover:bg-cyan-500/15 hover:text-cyan-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:text-cyan-300"
        >
          <Show
            when={downloadStatus() === "pending"}
            fallback={<Download class="size-3.5" />}
          >
            <LoaderCircle class="size-3.5 animate-spin" />
          </Show>
          <span>{counts() ? "تحديث الأسئلة" : "تحميل الأسئلة"}</span>
        </button>
      </div>
    </a>
  );
}