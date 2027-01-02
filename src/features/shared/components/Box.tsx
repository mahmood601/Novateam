import {
  createEffect,
  createMemo,
  createSignal,
  refresh,
  Show,
} from "solid-js";
import { Download, LoaderCircle, RefreshCw } from "@lucide/solid";
import { toast } from "solid-sonner";
import {
  addQuestionsToFirstDB,
  getAnswers,
  getQuestions,
  syncPassagesOfflineFirst,
} from "../../quizzes/services/local/indexeddb";
import { setUpdateStore, updateStore } from "../../quizzes/stores/stores/updateStore";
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
    const [q, a] = await Promise.all([
      getQuestions(props.subject),
      getAnswers(props.subject),
    ]);

    const questionIds = new Set(q.map((item) => item.$id));
    const answeredCount = Array.isArray(a)
      ? a.filter((i) => i.answer && questionIds.has(i.$id)).length
      : 0;

    return {
      qLen: q.length,
      aLen: answeredCount,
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

  const pendingUpdate = () =>
    props.subject
      ? updateStore.pending.find((u) => u.subject === props.subject)
      : undefined;
  const pendingCount = () => pendingUpdate()?.changes.length ?? 0;

  const openUpdatesPanel = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setUpdateStore((draft) => {
      draft.panelOpen = true;
    });
  };

  // مراقبة تغيّر التحديثات المعلّقة لهذه المادة تحديداً (وليس طول المصفوفة فقط)
  createEffect(
    () => `${pendingCount()}_${pendingUpdate()?.remoteModified ?? ""}`,
    (_sig, prev) => {
      if (prev === undefined) return; // بديل defer: true في Solid 2.0
      void refresh(stats);
    },
  );

  const handleDownload = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const subject = props.subject;
    if (!subject || downloadStatus() === "pending") return;

    setDownloadStatus("pending");
    try {
      const ok = await addQuestionsToFirstDB(subject, true, true);
      if (!ok) {
        toast.error(
          navigator.onLine
            ? `فشل تحميل ${props.info}، حاول مجدداً`
            : "لا يوجد اتصال بالإنترنت",
        );
        return;
      }

      // تحديث الحالات السريرية المرفقة بالأسئلة أيضاً
      await syncPassagesOfflineFirst(subject, true);

      // إزالة التحديث المعلّق لهذه المادة بعد التحميل اليدوي الناجح
      setUpdateStore((draft) => {
        draft.pending = draft.pending.filter((p) => p.subject !== subject);
      });

      await refresh(stats);
      toast.success(`تم تحميل ${props.info}`);
    } catch (err) {
      toast.error(String(err ?? "حدث خطأ أثناء التحميل"));
    } finally {
      setDownloadStatus("");
    }
  };

  return (
    <a
      href={props.link}
      class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark hover:border-main/50 relative flex w-full flex-col gap-3 rounded-3xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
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
          class="size-14 shrink-0 rounded-2xl border border-main/15 bg-main/10 object-cover"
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
        <span class="text-ink-muted-light dark:text-ink-muted-dark group-hover:text-main text-[11px] font-bold transition-colors">
          فتح المادة
        </span>

        <Show
          when={pendingCount() > 0 && downloadStatus() !== "pending"}
          fallback={
            <button
              type="button"
              disabled={downloadStatus() === "pending"}
              onClick={handleDownload}
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:bg-main/15 hover:text-main flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Show
                when={downloadStatus() === "pending"}
                fallback={<Download class="size-3.5" />}
              >
                <LoaderCircle class="size-3.5 animate-spin" />
              </Show>
              <span>
                {downloadStatus() === "pending"
                  ? "جار التحميل..."
                  : counts()
                    ? "تحديث الأسئلة"
                    : "تحميل الأسئلة"}
              </span>
            </button>
          }
        >
          <button
            type="button"
            onClick={openUpdatesPanel}
            class="bg-main flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold text-white shadow-sm transition-all hover:opacity-90 active:scale-95"
          >
            <RefreshCw class="size-3.5" />
            <span>تحديث الأسئلة</span>
            <span class="rounded-full bg-white/25 px-1.5 py-0.5 text-[10px] leading-none font-black tabular-nums">
              {pendingCount()}
            </span>
          </button>
        </Show>
      </div>
    </a>
  );
}