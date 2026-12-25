import { createMemo, createSignal, Loading, Show } from "solid-js";
import { Columns3, Pencil, Rows3, Sparkles } from "@lucide/solid";
import FavoriteButton from "./Favorite";
import GeminiPanel from "../../shared/components/GeminiPanel";
import { quizDisplayMode, setQuizDisplayMode } from "../utils/quizDisplayMode";
import AdminEditPanel from "./AdminEditPanel";
import SuggestSection from "./SuggestSection";
import { useUser } from "../../shared/context/user";
import ContentCredit from "../../shared/components/ContentCredit";
import type { Question } from "../services/local/indexeddb";
import type { QuizAnswerRecord } from "../utils/quizStore";

export type QuizFooterProps = {
  currentQuestion: Question;
  userAnswer?: QuizAnswerRecord;
  passage?: string;
  subjectId: string;
  onQuestionChanged?: () => void;
  /** آخر سؤال انجاب → يظهر زر "إظهار النتيجة" */
  canFinish?: boolean;
  onFinish?: () => void;
};

export default function QuizFooter(props: QuizFooterProps) {
  const [geminiOpen, setGeminiOpen] = createSignal(false);
  const [editOpen, setEditOpen] = createSignal(false);

  const { can } = useUser();
  // The in-quiz edit panel edits others' questions → needs "publish" in this subject.
  const canEditHere = createMemo(
    () => Boolean(props.subjectId) && can("quiz", props.subjectId, "publish"),
  );

  const isVertical = () => quizDisplayMode() === "vertical";
  const toggleDisplayMode = () =>
    setQuizDisplayMode(isVertical() ? "horizontal" : "vertical");

  return (
    <footer class="bg-main-light dark:bg-inherit shrink-0 px-4 pt-1 pb-2">
      {/* زر النتيجة — يظهر بعد الإجابة على آخر سؤال */}
      <Show when={props.canFinish}>
        <button
          type="button"
          onClick={() => props.onFinish?.()}
          class="bg-main mx-auto mb-2 flex w-full max-w-sm animate-[fadeIn_.25s_ease-out] items-center justify-center rounded-full px-6 py-3 text-sm font-bold text-white shadow-lg transition-transform active:scale-[0.99]"
        >
          إظهار النتيجة
        </button>
      </Show>

      {/* من أضاف السؤال + آخر تعديل.
          keyed: كل سؤال جديد = نسخة جديدة من ContentCredit، عشان ما يبقى
          اسم كاتب السؤال السابق ظاهر لحد ما يوصل الجديد. */}
      <Show when={props.currentQuestion} keyed>
        {(q) => (
          <ContentCredit
            class="justify-center pb-1"
            createdBy={(q as any).created_by ?? q.user_id}
            updatedBy={(q as any).updated_by}
            updatedAt={q.updated_at}
          />
        )}
      </Show>

      <div class="flex items-center justify-center gap-4">
        <div class="bg-darker-light-1 dark:bg-lighter-dark-2 flex w-fit items-center justify-between gap-0.5 rounded-full px-3 py-1">
          <FavoriteButton
            question={props.currentQuestion}
            userAnswer={props.userAnswer?.answerContent}
          />

          {/* زر تبديل وضع العرض: عمودي / أفقي */}
          <button
            type="button"
            onClick={toggleDisplayMode}
            aria-label={
              isVertical()
                ? "التبديل إلى العرض الأفقي"
                : "التبديل إلى العرض العمودي"
            }
            title={
              isVertical()
                ? "التبديل إلى العرض الأفقي"
                : "التبديل إلى العرض العمودي"
            }
            class="flex items-center justify-center rounded-full p-2 transition-colors hover:bg-black/5 active:scale-95 dark:hover:bg-white/10"
          >
            <Show
              when={isVertical()}
              fallback={<Rows3 class="h-4.5 w-4.5" />}
            >
              <Columns3 class="h-4.5 w-4.5" />
            </Show>
          </button>

          {/* زر AI */}
          <button
            type="button"
            onClick={() => setGeminiOpen(true)}
            aria-label="مساعد AI"
            title="مساعد AI"
            class="flex items-center justify-center rounded-full p-2 transition-colors hover:bg-black/5 active:scale-95 dark:hover:bg-white/10"
          >
            <Sparkles class="h-4.5 w-4.5" />
          </button>

          <GeminiPanel
            open={geminiOpen()}
            onClose={() => setGeminiOpen(false)}
            question={props.currentQuestion}
            passage={props.passage}
          />

          {/* زر تعديل السؤال — يظهر فقط للأدمن */}
          <Loading>
            <Show when={canEditHere()}>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                aria-label="تعديل السؤال"
                title="تعديل السؤال (أدمن)"
                class="flex items-center justify-center rounded-full p-2 transition-colors hover:bg-black/5 active:scale-95 dark:hover:bg-white/10"
              >
                <Pencil class="h-4.5 w-4.5" />
              </button>

              <Show when={editOpen()}>
                <AdminEditPanel
                  open={editOpen()}
                  onClose={() => setEditOpen(false)}
                  subjectId={props.subjectId}
                  question={props.currentQuestion}
                  onQuestionChanged={() => props.onQuestionChanged?.()}
                />
              </Show>
            </Show>
          </Loading>

          <SuggestSection
            questionId={props.currentQuestion.$id}
            subject={props.subjectId}
            currentSeasonId={props.currentQuestion.season_id}
            questionText={props.currentQuestion.question}
          />
        </div>
      </div>
    </footer>
  );
}
