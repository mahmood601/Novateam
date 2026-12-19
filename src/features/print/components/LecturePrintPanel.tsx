// طباعة محاضرة داخل «مركز الطباعة»: منتقي المحاضرة + المعاينة (Paged.js).
// كان هذا المنطق في lectures/pages/PrintPage.tsx (مسار /print) وصار هنا ليعيش
// مع طباعة الأسئلة في صفحة واحدة مقصورة على المشرفين.
import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import { Portal } from "@solidjs/web";
import { getLecture, getLectureStatuses } from "@/features/shared/services/lecturesUpdates";
import { getSeasonsFromRemote } from "@/features/shared/services/sections";
import { getSubjectInfo, trasnlationMap } from "@/features/shared/services/subjects";
import LecturePrint from "@/features/lectures/components/Print/LecturePrint";
import type { CoverKind } from "@/features/editor/lib/printFrontMatter";

// أغلفة المحاضرة فقط — الأسئلة لها غلافها الخاص في تبويب الأسئلة
const COVER_OPTIONS: { id: CoverKind; label: string }[] = [
  { id: "lecture", label: "غلاف محاضرة" },
  { id: "summary", label: "غلاف ملخص" },
];

export default function LecturePrintPanel(props: {
  subjectId: string;
  /** id القسم (season) المختار، أو undefined إن لم يُختر شيء */
  seasonId?: string;
  onSelect: (seasonId: string) => void;
  /** عنصر في الشريط الجانبي تُرسم فيه إعدادات المحاضرة (Portal) */
  controlsMount?: HTMLElement;
}) {
  const [cover, setCover] = createSignal<CoverKind>("lecture");
  const seasons = createMemo(() => getSeasonsFromRemote(props.subjectId));
  const statuses = createMemo(() => getLectureStatuses(props.subjectId));
  const subject = createMemo(() => getSubjectInfo(props.subjectId));
  const lecture = createMemo(() =>
    props.seasonId
      ? getLecture({ subjectId: props.subjectId, seasonId: props.seasonId })
      : Promise.resolve(undefined),
  );

  // المحاضرات التي لها محتوى فعلاً فقط (بدون أقسام فارغة)
  const options = createMemo(() => {
    const st = statuses();
    return (seasons() ?? []).filter((s) => st?.has(s.id));
  });

  const season = () => seasons()?.find((s) => String(s.id) === props.seasonId);

  // كائن جديد لكل محاضرة (الـkeyed Show يعيد التركيب عند تغيير المحاضرة)
  const payload = createMemo(() => {
    const row = lecture()?.data?.[0];
    const content = row?.content?.raw;
    const sea = season();
    const info = subject();
    if (!row || !content || !sea || !info) return null;
    return {
      subjectName: info.name ?? "",
      subjectId: props.subjectId,
      lectureNumber: String(sea.value ?? ""),
      seasonName: sea.name ?? "",
      lectureTitle: sea.name ?? "",
      doctorName: (row.doctor_name as string) || "",
      year: trasnlationMap[info.year_key] ?? "",
      semester: trasnlationMap[info.semester] ?? "",
      content,
    };
  });

  const controls = (
    <div dir="rtl" class="flex flex-col gap-3">
      <Loading
        on={props.subjectId}
        fallback={
          <div class="h-14 animate-pulse rounded-xl bg-chip-light dark:bg-chip-dark" />
        }
      >
        <label class="flex flex-col gap-1 text-sm font-bold text-ink-light dark:text-ink-dark">
          المحاضرة
          <select
            class="rounded-xl border border-black/20 bg-white px-3 py-1.5 text-sm font-normal text-black"
            value={props.seasonId ?? ""}
            onChange={(e) => e.currentTarget.value && props.onSelect(e.currentTarget.value)}
          >
            <option value="" disabled>
              اختر محاضرة…
            </option>
            <For each={options()}>
              {(s) => (
                <option value={String(s.id)}>
                  {s.name}
                  {statuses()?.get(s.id) !== "published" ? " (غير منشورة)" : ""}
                </option>
              )}
            </For>
          </select>
        </label>
        <Show when={options().length === 0}>
          <span class="text-sm text-ink-muted-light">لا توجد محاضرات مكتوبة لهذه المادة بعد.</span>
        </Show>
      </Loading>

      <div class="flex flex-col gap-1 text-sm font-bold text-ink-light dark:text-ink-dark">
        الغلاف
        <div class="flex gap-1 rounded-2xl bg-black/5 p-1" role="radiogroup" aria-label="الغلاف">
          <For each={COVER_OPTIONS}>
            {(c) => (
              <button
                role="radio"
                aria-checked={cover() === c.id}
                onClick={() => setCover(c.id)}
                class={[
                  "flex-1 rounded-xl px-3 py-1 text-sm font-bold transition",
                  {
                    "bg-main text-main-light shadow": cover() === c.id,
                    "text-ink-light dark:text-ink-dark": cover() !== c.id,
                  },
                ]}
              >
                {c.label}
              </button>
            )}
          </For>
        </div>
      </div>
    </div>
  );

  return (
    <div dir="rtl" class="flex flex-col">
      <Show when={props.controlsMount}>
        <Portal mount={props.controlsMount!}>{controls}</Portal>
      </Show>

      <Show
        when={props.seasonId}
        fallback={
          <p class="p-10 text-center text-ink-muted-light print:hidden">
            اختر محاضرة لمعاينتها وطباعتها.
          </p>
        }
      >
        <Loading
          on={`${props.subjectId}-${props.seasonId}`}
          fallback={<LecturePreviewSkeleton />}
        >
          <Show
            when={payload()}
            keyed
            fallback={
              <p class="p-10 text-center text-ink-muted-light print:hidden">
                لا يوجد محتوى لهذه المحاضرة.
              </p>
            }
          >
            {(p) => <LecturePrint {...p} cover={cover()} embedded />}
          </Show>
        </Loading>
      </Show>
    </div>
  );
}

function LecturePreviewSkeleton() {
  return (
    <div
      class="mx-auto w-full max-w-3xl space-y-5 p-6 print:hidden"
      dir="rtl"
      aria-busy="true"
      aria-live="polite"
    >
      <div class="rounded-2xl bg-surface-light p-6 shadow-sm dark:bg-surface-dark">
        <div class="mb-5 flex items-center justify-between border-b border-black/10 pb-4">
          <div class="space-y-2">
            <div class="h-6 w-44 animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
            <div class="h-4 w-28 animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
          </div>
          <div class="h-10 w-20 animate-pulse rounded-lg bg-chip-light dark:bg-chip-dark" />
        </div>
        <div class="space-y-3">
          <div class="h-4 w-full animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
          <div class="h-4 w-11/12 animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
          <div class="h-4 w-4/5 animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
        </div>
        <div class="mt-6 h-32 w-full animate-pulse rounded-xl bg-base-light dark:bg-base-dark" />
      </div>
    </div>
  );
}
