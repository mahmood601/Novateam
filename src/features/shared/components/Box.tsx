import {
  createEffect,
  createMemo,
  createSignal,
  refresh,
  Show,
} from "solid-js";
import {
  addQuestionsToFirstDB,
  getAnswers,
  getQuestions,
} from "../../quizzes/services/local/indexeddb";
import { toast } from "solid-sonner";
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
      class="hover:border-main dark:border-lighter-dark-2 w-80 transition-transform duration-300 h-45 bg-main-light relative flex justify-between rounded-2xl border p-5 gap-2 shadow-sm hover:-translate-y-1 hover:shadow-xl dark:bg-surface-dark"
    >
      {/* ثلج متراكم فوق الصندوق في فترة الكريسماس */}
      <Show when={props.showSnow !== false}>
        <BoxSnowCap
          seed={props.subject ?? props.info}
          forceEvent={props.forceEvent}
        />
      </Show>

      {/* المعلومات */}
      <div class="flex flex-1 flex-col items-center justify-center gap-2">
        <img
          src={"/subjectsIcons/" + props.subject + ".webp"}
          alt={props.info}
          class="from-main/30 to-main/10 size-16 rounded-lg bg-linear-to-br"
        />

        <p class="text-center text-wrap w-full text-lg font-bold">{props.info}</p>

        {props.children}
      </div>

      <div class="flex flex-col items-center justify-between">
        {/* progress circle */}
        <div class="relative flex items-center justify-center">
          <div
            style={{
              background: `conic-gradient(var(--color-main) ${percentage()}%, var(--color-main-light) 0)`,
            }}
            class="flex size-20 items-center justify-center rounded-full shadow-md transition-all duration-500"
          >
            <div class="bg-background flex size-14 items-center justify-center rounded-full shadow-inner">
              <span class="text-sm font-bold">{percentage()}%</span>
            </div>
          </div>
        </div>

        {/* download button */}
        <button
          disabled={downloadStatus() === "pending"}
          onClick={handleDownload}
          class={`border-darkder-light-1 dark:border-lighter-dark-2 hover:bg-main flex items-center justify-center rounded-[6px] border p-1 transition-all duration-300 hover:text-white disabled:opacity-50 ${downloadStatus() === "pending" ? "cursor-not-allowed" : ""}`}
        >
          تحميل الاسئلة
        </button>
      </div>
    </a>
  );
}
