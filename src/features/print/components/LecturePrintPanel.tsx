// طباعة محاضرة داخل «مركز الطباعة»: منتقي المحاضرة + المعاينة (Paged.js).
// كان هذا المنطق في lectures/pages/PrintPage.tsx (مسار /print) وصار هنا ليعيش
// مع طباعة الأسئلة في صفحة واحدة مقصورة على المشرفين.
import { createMemo, createResource, createSignal, For, Show } from "solid-js";
import { Portal } from "solid-js/web";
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
  const [seasons] = createResource(() => props.subjectId, getSeasonsFromRemote);
  const [statuses] = createResource(() => props.subjectId, getLectureStatuses);
  const [subject] = createResource(() => props.subjectId, getSubjectInfo);
  const [lecture] = createResource(
    () => (props.seasonId ? { s: props.subjectId, id: props.seasonId } : null),
    ({ s, id }) => getLecture({ subjectId: s, seasonId: id }),
  );

  // المحاضرات التي لها محتوى فعلاً فقط (بدون أقسام فارغة)
  const options = createMemo(() => {
    const st = statuses();
    return (seasons() ?? []).filter((s) => st?.has(s.id));
  });

  const season = () => seasons()?.find((s) => String(s.id) === props.seasonId);

  // يبقى null حتى تصل كل البيانات؛ ثم كائن جديد لكل محاضرة (الـkeyed Show يعيد التركيب)
  const payload = createMemo(() => {
    if (seasons.loading || subject.loading || lecture.loading) return null;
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

  const loading = () => seasons.loading || statuses.loading || lecture.loading || subject.loading;

  const controls = (
    <div dir="rtl" class="flex flex-col gap-3">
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
      <div class="flex flex-col gap-1 text-sm font-bold text-ink-light dark:text-ink-dark">
        الغلاف
        <div class="flex gap-1 rounded-2xl bg-black/5 p-1" role="radiogroup" aria-label="الغلاف">
          <For each={COVER_OPTIONS}>
            {(c) => (
              <button
                role="radio"
                aria-checked={cover() === c.id}
                onClick={() => setCover(c.id)}
                class="flex-1 rounded-xl px-3 py-1 text-sm font-bold transition"
                classList={{
                  "bg-main text-main-light shadow": cover() === c.id,
                  "text-ink-light dark:text-ink-dark": cover() !== c.id,
                }}
              >
                {c.label}
              </button>
            )}
          </For>
        </div>
      </div>
      <Show when={!seasons.loading && !statuses.loading && options().length === 0}>
        <span class="text-sm text-ink-muted-light">لا توجد محاضرات مكتوبة لهذه المادة بعد.</span>
      </Show>
    </div>
  );

  return (
    <div dir="rtl" class="flex flex-col">
      <Show when={props.controlsMount}>
        <Portal mount={props.controlsMount!}>{controls}</Portal>
      </Show>

      <Show
        when={props.seasonId}
        fallback={<p class="p-10 text-center text-ink-muted-light print:hidden">اختر محاضرة لمعاينتها وطباعتها.</p>}
      >
        <Show
          when={payload()}
          keyed
          fallback={
            <p class="p-10 text-center text-ink-muted-light print:hidden">
              {loading() ? "جارٍ التحميل…" : "لا يوجد محتوى لهذه المحاضرة."}
            </p>
          }
        >
          {(p) => <LecturePrint {...p} cover={cover()} embedded />}
        </Show>
      </Show>
    </div>
  );
}
