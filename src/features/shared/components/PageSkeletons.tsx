import { For } from "solid-js";

/**
 * PageSkeletons.tsx
 * ─────────────────
 * هياكل تحميل (Skeletons) مطابقة لتصميم الصفحات الثلاث:
 * /status · /settings · /privacy
 */

function Bone(props: { class: string }) {
  return (
    <div
      aria-hidden="true"
      class={`bg-chip-light dark:bg-chip-dark animate-pulse rounded-lg ${props.class}`}
    />
  );
}

// ─── 1. /status ────────────────────────────────────────────────────────────

export function StatusYearSwitcherSkeleton() {
  return (
    <div class="flex gap-1.5 overflow-hidden pb-0.5">
      <For each={[68, 84, 80, 76]}>
        {(w) => (
          <div
            aria-hidden="true"
            class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark h-9 shrink-0 animate-pulse rounded-full border"
            style={{ width: `${w}px` }}
          />
        )}
      </For>
    </div>
  );
}

export function StatusOverviewSkeleton() {
  return (
    <div class="grid grid-cols-3 gap-2 sm:gap-2.5">
      <For each={[1, 2, 3]}>
        {() => (
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex h-[62px] flex-col justify-between rounded-2xl border p-2.5 shadow-sm sm:h-[68px] sm:p-3">
            <div class="flex items-center justify-between gap-1.5">
              <Bone class="h-2.5 w-10 rounded-full" />
              <Bone class="size-6 shrink-0 rounded-lg sm:size-7 sm:rounded-xl" />
            </div>
            <Bone class="h-4 w-8 rounded-full" />
          </div>
        )}
      </For>
    </div>
  );
}

export function StatusTabsSkeleton() {
  return (
    <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex gap-1.5 overflow-hidden rounded-2xl border p-1.5 shadow-sm">
      <For each={[88, 108, 96, 84]}>
        {(w) => (
          <div
            aria-hidden="true"
            class="bg-chip-light dark:bg-chip-dark h-10 shrink-0 animate-pulse rounded-xl"
            style={{ width: `${w}px` }}
          />
        )}
      </For>
    </div>
  );
}

export function StatusContentSkeleton() {
  return (
    <div class="flex flex-col gap-3">
      {/* بطاقة ملخص المادة */}
      <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col gap-2.5 rounded-2xl border px-3.5 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:rounded-3xl sm:px-4 sm:py-3.5">
        <div class="space-y-2">
          <Bone class="h-4 w-36 rounded-full" />
          <Bone class="h-3 w-48 rounded-full" />
        </div>
        <div class="flex items-center gap-1.5 sm:gap-2">
          <Bone class="h-6 w-16 rounded-full" />
          <Bone class="h-6 w-16 rounded-full" />
        </div>
      </div>

      {/* بطاقتا الدورات والفصول (مطويتان افتراضياً) */}
      <For each={[1, 2]}>
        {() => (
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-h-13 items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 shadow-sm sm:rounded-3xl sm:px-4">
            <div class="flex items-center gap-2.5">
              <Bone class="size-8 shrink-0 rounded-xl" />
              <Bone class="h-3.5 w-28 rounded-full" />
            </div>
            <div class="flex items-center gap-2">
              <Bone class="h-5 w-8 rounded-full" />
              <Bone class="size-4 rounded-md" />
            </div>
          </div>
        )}
      </For>
    </div>
  );
}

export function StatusPageSkeleton() {
  return (
    <div
      class="bg-base-light dark:bg-base-dark min-h-dvh"
      dir="rtl"
      aria-busy="true"
      aria-label="جاري تحميل تصنيف الأقسام"
    >
      <div class="mx-auto flex w-full max-w-2xl flex-col gap-3 px-3 pt-20 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:gap-4 sm:px-4">
        {/* Title row skeleton */}
        <div class="flex items-center justify-between gap-2 px-1">
          <div class="flex items-center gap-2">
            <Bone class="size-5 shrink-0 rounded-md" />
            <div class="space-y-1.5">
              <Bone class="h-4 w-28 rounded-full" />
              <Bone class="h-2.5 w-32 rounded-full" />
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <Bone class="size-9 rounded-xl" />
            <Bone class="size-9 rounded-xl" />
          </div>
        </div>

        <StatusYearSwitcherSkeleton />
        <StatusOverviewSkeleton />
        <StatusTabsSkeleton />
        <StatusContentSkeleton />
      </div>
    </div>
  );
}

// ─── 2. /settings (أسلوب تلجرام) ───────────────────────────────────────────

function SettingsRowSkeleton(props: { withValue?: boolean; isToggle?: boolean }) {
  return (
    <div class="flex min-h-14 items-center justify-between gap-3 px-3.5 py-3">
      <div class="flex min-w-0 items-center gap-3">
        <Bone class="size-9 shrink-0 rounded-xl" />
        <div class="space-y-1.5">
          <Bone class="h-3.5 w-28 rounded-full" />
          <Bone class="h-2.5 w-40 rounded-full" />
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        {props.isToggle ? (
          <Bone class="h-7 w-12 rounded-full" />
        ) : (
          <>
            {props.withValue ? <Bone class="h-3 w-12 rounded-full" /> : null}
            <Bone class="size-4 rounded-md" />
          </>
        )}
      </div>
    </div>
  );
}

export function SettingsPageSkeleton() {
  return (
    <div
      class="bg-base-light dark:bg-base-dark h-dvh px-3 sm:px-4"
      dir="rtl"
      aria-busy="true"
      aria-label="جاري تحميل الإعدادات"
    >
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* Header */}
        <div class="flex items-center gap-2 px-1">
          <Bone class="size-5 rounded-md" />
          <Bone class="h-5 w-20 rounded-full" />
        </div>

        {/* Grouped cards */}
        <div class="flex flex-col gap-5 overflow-hidden">
          <div class="space-y-1.5">
            <Bone class="mx-3 h-3 w-24 rounded-full" />
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark overflow-hidden rounded-2xl border divide-y shadow-sm">
              <SettingsRowSkeleton />
              <SettingsRowSkeleton withValue />
              <SettingsRowSkeleton withValue />
            </div>
          </div>

          <div class="space-y-1.5">
            <Bone class="mx-3 h-3 w-32 rounded-full" />
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark overflow-hidden rounded-2xl border divide-y shadow-sm">
              <SettingsRowSkeleton />
              <SettingsRowSkeleton isToggle />
            </div>
          </div>

          <div class="space-y-1.5">
            <Bone class="mx-3 h-3 w-24 rounded-full" />
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark overflow-hidden rounded-2xl border divide-y shadow-sm">
              <SettingsRowSkeleton />
              <SettingsRowSkeleton />
              <SettingsRowSkeleton />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── 3. /privacy ───────────────────────────────────────────────────────────

export function PrivacyPageSkeleton() {
  return (
    <div
      class="bg-base-light dark:bg-base-dark min-h-dvh"
      dir="rtl"
      aria-busy="true"
      aria-label="جاري تحميل سياسة الخصوصية"
    >
      <div class="mx-auto flex w-full max-w-2xl flex-col gap-3 px-3 pt-20 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:gap-4 sm:px-4">
        {/* Title row skeleton */}
        <div class="flex items-center justify-between gap-2 px-1">
          <div class="flex items-center gap-2">
            <Bone class="size-5 shrink-0 rounded-md" />
            <div class="space-y-1.5">
              <Bone class="h-4 w-28 rounded-full" />
              <Bone class="h-2.5 w-36 rounded-full" />
            </div>
          </div>
          <Bone class="size-9 rounded-xl" />
        </div>

        {/* Intro + 3 summary pills */}
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col gap-3.5 rounded-2xl border p-4 shadow-sm sm:rounded-3xl sm:p-5">
          <div class="flex items-start gap-3">
            <Bone class="size-9 shrink-0 rounded-xl" />
            <div class="flex-1 space-y-2">
              <Bone class="h-3 w-full rounded-full" />
              <Bone class="h-3 w-4/5 rounded-full" />
            </div>
          </div>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <For each={[1, 2, 3]}>
              {() => (
                <div class="bg-base-light dark:bg-base-dark border-line-light/70 dark:border-line-dark/70 flex items-center gap-2 rounded-xl border px-3 py-2">
                  <Bone class="size-7 shrink-0 rounded-lg" />
                  <Bone class="h-3 flex-1 rounded-full" />
                </div>
              )}
            </For>
          </div>
        </div>

        {/* Policy cards */}
        <For each={[1, 2, 3, 4]}>
          {() => (
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark rounded-2xl border p-4 shadow-sm sm:rounded-3xl sm:p-5">
              <div class="mb-3 flex items-center gap-3">
                <Bone class="size-9 shrink-0 rounded-xl" />
                <Bone class="h-4 w-40 rounded-full" />
              </div>
              <div class="space-y-2">
                <Bone class="h-3 w-full rounded-full" />
                <Bone class="h-3 w-11/12 rounded-full" />
                <Bone class="h-3 w-3/4 rounded-full" />
              </div>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}
