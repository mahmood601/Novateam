import { For } from "solid-js";

export function QuestionsListSkeleton() {
  return (
    <div class="mb-10 grid gap-4" aria-busy="true" aria-live="polite">
      {/* عداد الإجمالي */}
      <div class="bg-chip-light dark:bg-chip-dark h-4 w-24 animate-pulse rounded" />

      <For each={[0, 1, 2, 3, 4]}>
        {() => (
          <div class="bg-surface-light dark:bg-surface-dark rounded-[2rem] p-5 shadow-sm">
            {/* الشارات العلوية (الفصل / السنة / الحالة) */}
            <div class="mb-3 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <div class="bg-chip-light dark:bg-chip-dark h-5 w-16 animate-pulse rounded-full" />
                <div class="bg-chip-light dark:bg-chip-dark h-5 w-12 animate-pulse rounded-full" />
              </div>
              <div class="bg-chip-light dark:bg-chip-dark h-6 w-16 animate-pulse rounded-full" />
            </div>

            {/* نص السؤال */}
            <div class="space-y-2">
              <div class="bg-chip-light dark:bg-chip-dark h-4 w-11/12 animate-pulse rounded" />
              <div class="bg-chip-light dark:bg-chip-dark h-4 w-3/4 animate-pulse rounded" />
            </div>

            {/* الخيارات */}
            <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <For each={[0, 1, 2, 3]}>
                {() => (
                  <div class="bg-base-light dark:bg-base-dark h-10 animate-pulse rounded-xl" />
                )}
              </For>
            </div>
          </div>
        )}
      </For>
    </div>
  );
}

export function QuizEditorSkeleton() {
  return (
    <div
      class="bg-base-light dark:bg-base-dark min-h-screen px-5 pt-22 pb-10"
      dir="rtl"
      aria-busy="true"
    >
      {/* الهيدر */}
      <div class="bg-surface-light/80 dark:bg-surface-dark/80 mx-auto mb-8 flex max-w-4xl items-center justify-between rounded-[2.5rem] p-6 shadow-sm">
        <div class="space-y-3">
          <div class="bg-chip-light dark:bg-chip-dark h-7 w-40 animate-pulse rounded-lg" />
          <div class="bg-chip-light dark:bg-chip-dark h-4 w-28 animate-pulse rounded" />
        </div>
        <div class="flex items-center gap-2">
          <div class="bg-chip-light dark:bg-chip-dark h-7 w-7 animate-pulse rounded-full" />
          <div class="bg-chip-light dark:bg-chip-dark h-14 w-14 animate-pulse rounded-full" />
        </div>
      </div>

      {/* صندوق الفلترة */}
      <div class="bg-surface-light dark:bg-surface-dark mx-auto mb-6 max-w-4xl rounded-[2rem] p-4 shadow-sm">
        <div class="bg-chip-light dark:bg-chip-dark mb-3 h-3 w-20 animate-pulse rounded" />
        <div class="grid grid-cols-2 gap-3">
          <div class="bg-base-light dark:bg-base-dark h-11 animate-pulse rounded-2xl" />
          <div class="bg-base-light dark:bg-base-dark h-11 animate-pulse rounded-2xl" />
        </div>
        <div class="bg-base-light dark:bg-base-dark mt-3 h-11 animate-pulse rounded-2xl" />
      </div>

      {/* التبويبات */}
      <div class="bg-chip-light dark:bg-base-dark mx-auto mb-6 flex w-fit gap-2 rounded-full p-1">
        <div class="bg-surface-light dark:bg-chip-dark h-9 w-24 animate-pulse rounded-full" />
        <div class="bg-surface-light/60 dark:bg-chip-dark/60 h-9 w-24 animate-pulse rounded-full" />
      </div>

      {/* قائمة الأسئلة */}
      <div class="mx-auto max-w-4xl pb-12">
        <QuestionsListSkeleton />
      </div>
    </div>
  );
}
