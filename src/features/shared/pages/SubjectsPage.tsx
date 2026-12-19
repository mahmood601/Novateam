import { getSubjectsOfflineFirst } from "../../quizzes/services/local/indexeddb";
import Box from "../components/Box";
import "@/styles/index.css";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  Show,
} from "solid-js";
import { checkSubjectForUpdates } from "../../quizzes/services/questionUpdates";

const YEARS = [
  { id: "second", name: "الثانية" },
  { id: "third", name: "الثالثة" },
  { id: "fourth", name: "الرابعة" },
  { id: "fifth", name: "الخامسة" },
];

const readStoredYear = () => {
  try {
    return localStorage.getItem("year");
  } catch {
    return null;
  }
};

export default function SubjectsPage() {
  const [yearKey, setYearKey] = createSignal<string | null>(readStoredYear());

  // offline-first: IDB أولاً، Supabase في الخلفية
  const yearSubjects = createMemo(async () => {
    const year = yearKey();
    if (!year) return [];
    return getSubjectsOfflineFirst(year);
  });

  createEffect(
    () => yearSubjects(),
    (subjects) => {
      if ((subjects?.length ?? 0) > 0) {
        for (const sub of subjects!) {
          checkSubjectForUpdates(sub.id, sub.name);
        }
      }
    },
  );

  return (
    <Show
      when={yearKey()}
      fallback={
        <div class="bg-rainbow-graident fixed z-100 flex h-screen w-screen items-center justify-center">
          <div class="bg-main-light flex h-fit w-11/12 flex-col items-center rounded-md p-10 text-center">
            <div class="bg-darker-light-1 flex w-fit flex-row-reverse items-center justify-center gap-2 rounded-md p-2">
              <label dir="rtl" class="text-ink-light font-bold" for="year">
                اختر السنة:
              </label>
              <select
                dir="rtl"
                class="text-ink-light border-main-dark focus:ring-main rounded-md bg-transparent p-2 focus:ring-2 focus:outline-none"
                id="year"
                onInput={(e) => {
                  const val = e.currentTarget.value;
                  setYearKey(val);
                  try {
                    localStorage.setItem("year", val);
                  } catch {
                    /* storage blocked */
                  }
                }}
              >
                <option value="" disabled selected>
                  اختر...
                </option>
                <For each={YEARS}>
                  {(year) => (
                    <option
                      value={year.id}
                      class="text-ink-light bg-surface-light"
                    >
                      {year.name}
                    </option>
                  )}
                </For>
              </select>
            </div>
          </div>
        </div>
      }
    >
      <div class="dark:bg-main-dark bg-darker-light-1 relative flex h-dvh flex-col overflow-hidden px-5 pt-18">
        <div
          class="dark:bg-main-dark bg-darker-light-1 mb-24 flex flex-wrap items-center justify-center gap-x-4 gap-y-6 overflow-y-auto px-2 pt-4 pb-2"
          dir="rtl"
        >
          <Loading
            on={yearKey()}
            fallback={
              <div class="py-10 text-center text-ink-muted-light">
                جاري تحميل المواد...
              </div>
            }
          >
            <Show
              when={(yearSubjects()?.length ?? 0) > 0}
              fallback={
                <div class="py-10 text-center text-ink-muted-light">
                  لا توجد مواد مسجلة لهذه السنة في قاعدة البيانات المحلية.
                </div>
              }
            >
              <For each={yearSubjects()}>
                {(subject) => (
                  <Box
                    subject={subject.id}
                    info={subject.name}
                    link={`/${subject.id}`}
                  />
                )}
              </For>
            </Show>
          </Loading>
        </div>
      </div>
    </Show>
  );
}
