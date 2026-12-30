import { For } from "solid-js";

export function QuestionsListSkeleton() {
  return (
    <div class="grid gap-3" aria-busy="true" aria-live="polite">
      {/* عداد الإجمالي */}
      <div class="bg-chip-light dark:bg-chip-dark h-4 w-28 animate-pulse rounded-md" />

      <For each={[0, 1, 2, 3, 4]}>
        {() => (
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark rounded-2xl border p-4 shadow-sm sm:p-5">
            {/* الشارات العلوية والأزرار السريعة */}
            <div class="mb-3 flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <div class="bg-chip-light dark:bg-chip-dark h-6 w-6 animate-pulse rounded-lg" />
                <div class="bg-chip-light dark:bg-chip-dark h-5 w-14 animate-pulse rounded-md" />
                <div class="bg-chip-light dark:bg-chip-dark h-5 w-20 animate-pulse rounded-md" />
              </div>
              <div class="flex items-center gap-1">
                <div class="bg-chip-light dark:bg-chip-dark size-8 animate-pulse rounded-xl" />
                <div class="bg-chip-light dark:bg-chip-dark size-8 animate-pulse rounded-xl" />
                <div class="bg-chip-light dark:bg-chip-dark size-8 animate-pulse rounded-xl" />
              </div>
            </div>

            {/* نص السؤال */}
            <div class="space-y-2">
              <div class="bg-chip-light dark:bg-chip-dark h-4 w-11/12 animate-pulse rounded" />
              <div class="bg-chip-light dark:bg-chip-dark h-4 w-3/4 animate-pulse rounded" />
            </div>

            {/* الخيارات */}
            <div class="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <For each={[0, 1, 2, 3]}>
                {() => (
                  <div class="bg-base-light dark:bg-base-dark h-9 animate-pulse rounded-xl" />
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
      class="bg-base-light dark:bg-base-dark min-h-screen px-4 pt-20 pb-28"
      dir="rtl"
      aria-busy="true"
    >
      <div class="mx-auto flex max-w-4xl flex-col gap-4">
        {/* الهيدر */}
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex items-center justify-between gap-3 rounded-3xl border p-4 shadow-sm">
          <div class="flex items-center gap-3">
            <div class="bg-chip-light dark:bg-chip-dark size-9 animate-pulse rounded-xl" />
            <div class="space-y-1.5">
              <div class="bg-chip-light dark:bg-chip-dark h-3 w-16 animate-pulse rounded" />
              <div class="bg-chip-light dark:bg-chip-dark h-4 w-32 animate-pulse rounded" />
            </div>
          </div>
          <div class="flex items-center gap-2">
            <div class="bg-chip-light dark:bg-chip-dark h-9 w-24 animate-pulse rounded-xl" />
            <div class="bg-chip-light dark:bg-chip-dark h-9 w-24 animate-pulse rounded-xl" />
          </div>
        </div>

        {/* التبويبات */}
        <div class="bg-chip-light dark:bg-chip-dark grid grid-cols-3 gap-1 rounded-2xl p-1">
          <div class="bg-surface-light dark:bg-surface-dark h-8 animate-pulse rounded-xl" />
          <div class="h-8" />
          <div class="h-8" />
        </div>

        {/* صندوق البحث والفلترة */}
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark space-y-3 rounded-3xl border p-4 shadow-sm">
          <div class="bg-chip-light dark:bg-chip-dark h-3 w-28 animate-pulse rounded" />
          <div class="bg-base-light dark:bg-base-dark h-9 animate-pulse rounded-xl" />
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div class="bg-base-light dark:bg-base-dark h-9 animate-pulse rounded-xl" />
            <div class="bg-base-light dark:bg-base-dark h-9 animate-pulse rounded-xl" />
            <div class="bg-base-light dark:bg-base-dark h-9 animate-pulse rounded-xl" />
          </div>
        </div>

        {/* قائمة الأسئلة */}
        <QuestionsListSkeleton />
      </div>
    </div>
  );
}
