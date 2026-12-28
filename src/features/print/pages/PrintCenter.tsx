// مركز الطباعة — صفحة واحدة بلا تبويبات: المحاضرة والأسئلة قسمان اختياريان
// يمكن تفعيل أيٍّ منهما أو كليهما، وتُطبعان معاً في ملف واحد (المحاضرة ثم الأسئلة).
// المسار: /dashboard/:subject/print?season=<id>   (الرابط القديم ?tab=questions ما زال يعمل)
// للمشرفين فقط: يقع تحت AdminGate، وكل قسم يتطلب صلاحية المادة نفسها
// (المحاضرة ← lecture، الأسئلة ← quiz). Postgres (RLS) هو المرجع الفعلي.
//
// التخطيط: الإعدادات في شريط جانبي ثابت، والسكرول داخل منطقة المعاينة فقط
// (لا سكرول لصفحة الويب كلها). عند الطباعة يُلغى كل ذلك وتُطبع الصفحات فقط.
import { useParams, useSearchParams } from "@solidjs/router";
import { ChevronDown, ExternalLink } from "@lucide/solid";
import { createEffect, createMemo, createSignal, Loading, Show } from "solid-js";
import { useUser } from "@/features/shared/context/user";
import { getSubjectInfo } from "@/features/shared/services/subjects";
import {
  isTelegramMiniApp,
  openExternalOrLink,
} from "@/features/shared/lib/telegram";
import LecturePrintPanel from "../components/LecturePrintPanel";
import QuestionsPrintPage from "./QuestionsPrintPage";

export default function PrintCenter() {
  const params = useParams();
  const [search, setSearch] = useSearchParams();
  const { can } = useUser();
  const subjectId = () => params.subject!;
  const subject = createMemo(() => getSubjectInfo(subjectId()));

  const canLecture = () => can("lecture", subjectId());
  const canQuiz = () => can("quiz", subjectId());
  const [settingsOpen, setSettingsOpen] = createSignal(false);

  // الحالة الابتدائية: من الرابط القديم (?tab=questions) أو المحاضرة افتراضياً
  const wantsQuestions = createMemo(() => search.tab === "questions");
  const [incLecture, setIncLecture] = createSignal(false);
  const [incQuestions, setIncQuestions] = createSignal(false);
  let initialSelectionApplied = false;
  createEffect(
    () => ({
      lectureAllowed: canLecture(),
      quizAllowed: canQuiz(),
      questionsRequested: wantsQuestions(),
    }),
    ({ lectureAllowed, quizAllowed, questionsRequested }) => {
      if (initialSelectionApplied) return;
      setIncLecture(lectureAllowed && !(questionsRequested && quizAllowed));
      setIncQuestions(quizAllowed && (questionsRequested || !lectureAllowed));
      initialSelectionApplied = true;
    },
  );

  // عناصر الشريط الجانبي التي ترسم فيها اللوحات إعداداتها (Portal)
  const [lectureMount, setLectureMount] = createSignal<HTMLElement>();
  const [questionsMount, setQuestionsMount] = createSignal<HTMLElement>();

  const nothingSelected = () => !(incLecture() && canLecture()) && !(incQuestions() && canQuiz());

  return (
    <div
      class="flex h-dvh flex-col overflow-hidden bg-base-light print:block print:h-auto print:overflow-visible dark:bg-base-dark"
      dir="rtl"
    >
      <Show
        when={canLecture() || canQuiz()}
        fallback={
          <div class="flex min-h-dvh flex-col items-center justify-center gap-3 px-5 text-center">
            <span class="text-5xl">🔒</span>
            <p class="font-bold text-ink-light dark:text-ink-dark">لم تُمنح صلاحية الطباعة على هذه المادة</p>
            <a href="/dashboard" class="rounded-2xl bg-main px-5 py-2 text-sm font-bold text-main-light">
              العودة للوحة التحكم
            </a>
          </div>
        }
      >
        <header
          class="flex shrink-0 flex-wrap items-center gap-3 border-b border-black/10 bg-surface-light px-4 py-2 print:hidden dark:bg-surface-dark"
          style={{ "min-height": "52px" }}
        >
          <a href={`/dashboard/${subjectId()}`} class="text-sm font-bold text-ink-muted-light hover:underline">
            ← <Loading fallback={subjectId()}>{subject()?.name ?? subjectId()}</Loading>
          </a>
          <h1 class="text-base font-black text-ink-light dark:text-ink-dark">🖨️ مركز الطباعة</h1>
        </header>

        <div class="flex min-h-0 flex-1 flex-col md:flex-row print:block">
          {/* ===== الإعدادات (شريط جانبي) ===== */}
          <aside class="relative z-20 shrink-0 border-b border-black/10 bg-surface-light md:w-80 md:border-b-0 md:border-e print:hidden dark:bg-surface-dark">
            <button
              type="button"
              onClick={() => setSettingsOpen((open) => !open)}
              aria-expanded={settingsOpen()}
              aria-controls="print-settings-panel"
              class="flex w-full items-center justify-between px-4 py-3 font-bold text-ink-light md:hidden dark:text-ink-dark"
            >
              إعدادات الطباعة
              <ChevronDown class={`size-5 transition-transform ${settingsOpen() ? "rotate-180" : ""}`} />
            </button>

            <div
              id="print-settings-panel"
              class={[
                "absolute start-0 top-full z-30 hidden max-h-[65dvh] w-full flex-col gap-4 overflow-y-auto border-b border-black/10 bg-surface-light p-4 shadow-xl md:static md:flex md:max-h-none md:overflow-visible md:border-0 md:p-4 md:shadow-none dark:bg-surface-dark",
                { "!flex": settingsOpen() },
              ]}
            >
              <button
                onClick={() => window.print()}
                disabled={nothingSelected()}
                class="rounded-xl bg-main px-5 py-2.5 font-bold text-main-light shadow transition hover:opacity-90 disabled:opacity-40"
              >
                🖨️ طباعة / حفظ PDF
              </button>

              <Show when={isTelegramMiniApp()}>
                <button
                  type="button"
                  onClick={() => openExternalOrLink(window.location.href)}
                  class="flex items-center justify-center gap-2 rounded-xl border border-black/15 px-4 py-2 text-sm font-bold text-ink-light transition hover:bg-black/5 dark:border-white/15 dark:text-ink-dark dark:hover:bg-white/10"
                >
                  <ExternalLink class="size-4" />
                  فتح في المتصفح للطباعة
                </button>
              </Show>

              <Show when={canLecture()}>
                <section class="flex flex-col gap-3 rounded-2xl border border-black/10 p-3">
                  <label class="flex items-center gap-2 font-black text-ink-light dark:text-ink-dark">
                    <input
                      type="checkbox"
                      checked={incLecture()}
                      onChange={(e) => setIncLecture(e.currentTarget.checked)}
                    />
                    📄 المحاضرة
                  </label>
                  <div ref={setLectureMount} />
                </section>
              </Show>

              <Show when={canQuiz()}>
                <section class="flex flex-col gap-3 rounded-2xl border border-black/10 p-3">
                  <label class="flex items-center gap-2 font-black text-ink-light dark:text-ink-dark">
                    <input
                      type="checkbox"
                      checked={incQuestions()}
                      onChange={(e) => setIncQuestions(e.currentTarget.checked)}
                    />
                    📋 الأسئلة
                  </label>
                  <div ref={setQuestionsMount} />
                </section>
              </Show>
            </div>
          </aside>

          {/* ===== المعاينة: هنا فقط يكون السكرول ===== */}
          <main class="min-h-0 flex-1 overflow-auto print:block print:overflow-visible">
            <Show when={incLecture() && canLecture()}>
              <Loading
                on={`${incLecture()}-${subjectId()}`}
                fallback={<PrintPanelSkeleton label="جاري تحضير المحاضرة..." />}
              >
                <LecturePrintPanel
                  subjectId={subjectId()}
                  seasonId={search.season as string | undefined}
                  onSelect={(id) => setSearch({ season: id })}
                  controlsMount={lectureMount()}
                />
              </Loading>
            </Show>

            <Show when={incQuestions() && canQuiz()}>
              <Loading
                on={`${incQuestions()}-${subjectId()}`}
                fallback={<PrintPanelSkeleton label="جاري تحضير الأسئلة..." />}
              >
                <QuestionsPrintPage subjectId={subjectId()} panelMount={questionsMount()} />
              </Loading>
            </Show>

            <Show when={nothingSelected()}>
              <p class="p-10 text-center text-ink-muted-light print:hidden">
                فعّل «المحاضرة» أو «الأسئلة» (أو كليهما) من الإعدادات لعرضها وطباعتها.
              </p>
            </Show>
          </main>
        </div>
      </Show>
    </div>
  );
}

function PrintPanelSkeleton(props: { label: string }) {
  return (
    <div
      class="mx-auto max-w-3xl space-y-5 p-6 print:hidden"
      dir="rtl"
      aria-busy="true"
      aria-live="polite"
    >
      <p class="text-center text-sm font-bold text-ink-muted-light">{props.label}</p>
      <div class="rounded-2xl bg-surface-light p-6 shadow-sm dark:bg-surface-dark">
        <div class="mb-4 h-6 w-2/5 animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
        <div class="space-y-3">
          <div class="h-4 w-full animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
          <div class="h-4 w-11/12 animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
          <div class="h-4 w-3/4 animate-pulse rounded bg-chip-light dark:bg-chip-dark" />
        </div>
        <div class="mt-6 h-28 w-full animate-pulse rounded-xl bg-base-light dark:bg-base-dark" />
      </div>
    </div>
  );
}
