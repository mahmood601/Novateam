// src/pages/PrintPage.tsx
import { useSearchParams } from "@solidjs/router";
import { createMemo, Loading, Show } from "solid-js";
import { getLecture } from "@/features/shared/services/lecturesUpdates";
import LecturePrint from "../components/Print/LecturePrint";
import { getSeasonsFromRemote } from "@/features/shared/services/sections";
import { getSubjectInfo, trasnlationMap } from "@/features/shared/services/subjects";

export default function PrintPage() {
  const [params] = useSearchParams();
  const subjectId = () => String(params.subject ?? "");
  const seasonValue = () => String(params.season ?? "");

  const seasons = createMemo(() => getSeasonsFromRemote(subjectId()));

  // استخراج رقم واسم الفصل من نفس القائمة دون طلب إضافي
  const targetSeason = createMemo(() => {
    const list = seasons();
    const targetId = Number.parseInt(seasonValue(), 10);
    if (!list || list.length === 0 || Number.isNaN(targetId)) return null;
    return list.find((s) => Number(s.id) === targetId) ?? null;
  });

  const lectureNumber = () => targetSeason()?.value ?? -1;
  const seasonName = () => targetSeason()?.name ?? "";

  const lecture = createMemo(() =>
    getLecture({ subjectId: subjectId(), seasonId: seasonValue() }),
  );

  const firstLecture = () => lecture()?.data?.[0];
  const content = () => firstLecture()?.content?.raw;

  const subjectInfo = createMemo(() =>
    getSubjectInfo(subjectId()).then((res) => ({
      name: res?.name ?? "",
      year_key: res?.year_key ? trasnlationMap[res.year_key] : "",
      semester: res?.semester ? trasnlationMap[res.semester] : "",
    })),
  );

  return (
    <Loading
      on={`${subjectId()}-${seasonValue()}`}
      fallback={<PrintPageSkeleton />}
    >
      <Show
        when={content()}
        fallback={
          <div class="flex min-h-screen items-center justify-center p-8 text-center text-sm text-ink-muted-light" dir="rtl">
            لا يوجد محتوى متاح لطباعة هذه المحاضرة.
          </div>
        }
      >
        {(rawContent) => (
          <LecturePrint
            subjectName={subjectInfo()?.name ?? ""}
            lectureNumber={lectureNumber()}
            subjectId={subjectId()}
            seasonName={seasonName()}
            doctorName={firstLecture()?.doctor_name || ""}
            content={rawContent()}
            lectureTitle={seasonName()}
            year={subjectInfo()?.year_key ?? ""}
            semester={subjectInfo()?.semester ?? ""}
          />
        )}
      </Show>
    </Loading>
  );
}

function PrintPageSkeleton() {
  return (
    <div
      class="mx-auto min-h-screen max-w-3xl space-y-6 bg-white p-8"
      dir="rtl"
      aria-busy="true"
      aria-live="polite"
    >
      {/* ترويسة ورقة الطباعة */}
      <div class="flex items-center justify-between border-b border-slate-200 pb-4">
        <div class="space-y-2">
          <div class="h-6 w-48 animate-pulse rounded bg-slate-200" />
          <div class="h-4 w-32 animate-pulse rounded bg-slate-100" />
        </div>
        <div class="h-12 w-24 animate-pulse rounded-lg bg-slate-100" />
      </div>

      {/* فقرات وهمية تحاكي محتوى المحاضرة */}
      <div class="space-y-3">
        <div class="h-5 w-2/5 animate-pulse rounded bg-slate-200" />
        <div class="h-4 w-full animate-pulse rounded bg-slate-100" />
        <div class="h-4 w-11/12 animate-pulse rounded bg-slate-100" />
        <div class="h-4 w-4/5 animate-pulse rounded bg-slate-100" />
      </div>

      <div class="space-y-3 pt-4">
        <div class="h-5 w-1/3 animate-pulse rounded bg-slate-200" />
        <div class="h-4 w-full animate-pulse rounded bg-slate-100" />
        <div class="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
        <div class="h-24 w-full animate-pulse rounded-xl bg-slate-100" />
      </div>
    </div>
  );
}
