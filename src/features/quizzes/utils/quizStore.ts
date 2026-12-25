import { createStore } from "solid-js";
import type { Answer } from "../types/answer";

export type QuizAnswerEntry = {
  selectedIndex: number;
  isCorrect: boolean;
};

export type QuizAnswerRecord = Answer & {
  state: boolean;
  answerContent: string;
  selectedIndex: number;
};

export type QuizState = {
  index: number;
  showResult: boolean;
  userAnswers: QuizAnswerRecord[];
};

const [quizState, setQuizState] = createStore<QuizState>({
  index: 0,
  showResult: false,
  userAnswers: [],
});

export function resetQuizState() {
  setQuizState((draft) => {
    draft.index = 0;
    draft.showResult = false;
    draft.userAnswers.splice(0);
  });
}

export { quizState, setQuizState };
