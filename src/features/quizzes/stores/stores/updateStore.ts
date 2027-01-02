import { createStore } from "solid-js";

export type TextDiffToken = {
  text: string;
  kind: "same" | "added" | "removed";
};

export type OptionDiffChange = {
  index: number;
  from?: string;
  to?: string;
  tokens?: TextDiffToken[];
};

export type QuestionDiffField = {
  field:
    | "season"
    | "year"
    | "question"
    | "options"
    | "correctIndex"
    | "explanation"
    | "image"
    | "passage";
  label: string;
  from?: string;
  to?: string;
  tokens?: TextDiffToken[];
  optionChanges?: OptionDiffChange[];
};

export type QuestionChange = {
  id: string;
  type: "added" | "modified" | "deleted";
  question: string; // نص السؤال للعرض
  subject: string;
  /** شارات ملخصة لأنواع التعديلات (مثل: نقل فصل، تعديل النص، تغيير الإجابة) */
  summary?: string[];
  /** تفاصيل المقارنة بين النسخة المحلية والجديدة */
  diffs?: QuestionDiffField[];
};

export type SubjectUpdate = {
  subject: string;
  subjectName: string;
  remoteModified: string | number;
  changes: QuestionChange[];
};

type UpdateStore = {
  // هل نافذة التحديث مفتوحة
  panelOpen: boolean;
  // هل يتم تحميل التغييرات الآن
  loading: boolean;
  // هل يتم تطبيق التحديث
  applying: boolean;
  // قائمة المواد التي عندها تحديث
  pending: SubjectUpdate[];
};

const [updateStore, setUpdateStore] = createStore<UpdateStore>({
  panelOpen: false,
  loading: false,
  applying: false,
  pending: [],
});

export { updateStore, setUpdateStore };

// ─── helpers ──────────────────────────────────────────────────────────────────

export function hasPendingUpdates() {
  return updateStore.pending.length > 0;
}

export function totalChanges() {
  return updateStore.pending.reduce((sum, s) => sum + s.changes.length, 0);
}
