import { createStore } from "solid-js";

const [quizState, setQuizState] = createStore({
  index: 0,
  showResult: false,
  userAnswers: [] as any[],
  isOptionDisabled: false,
  selectedOption: 7,
  audioEnabled: true
});

export function resetQuizState() {
  setQuizState((draft) => {
    draft.index = 0;
    draft.showResult = false;
    draft.userAnswers.splice(0);
    draft.isOptionDisabled = false;
    draft.selectedOption = 7;
    // audioEnabled يبقى كما هو — إعداد المستخدم
  });
}

export { quizState, setQuizState };
