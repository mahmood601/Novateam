import "./UpdatePanel.css";
/**
 * UpdatePanel.tsx
 * ───────────────
 * درج جانبي يعرض التغييرات المعلّقة مثل GitHub commits
 * مع مقارنة تفصيلية لكل سؤال معدّل (نقل فصل/سنة، تعديل كلمة، تغيير إجابة...)
 * وأزرار تطبيق لكل مادة أو تطبيق الكل
 */

import { For, Show, createSignal } from "solid-js";
import {
  updateStore,
  setUpdateStore,
  totalChanges,
  type SubjectUpdate,
  type QuestionChange,
  type QuestionDiffField,
  type TextDiffToken,
} from "../../../quizzes/stores/stores/updateStore";
import { applyUpdate, applyAllUpdates } from "../../../quizzes/services/questionUpdates";
import { toast } from "solid-sonner";

// ─── Badge (الزر الذي يفتح اللوحة) ───────────────────────────────────────────

export function UpdateBadge() {
  return (
    <Show when={updateStore.pending.length > 0}>
      <button
        onClick={() => setUpdateStore((draft) => { draft.panelOpen = true; })}
        class="update-badge"
        title="يوجد تحديثات للأسئلة"
        aria-label={`${totalChanges()} تغيير متاح`}
      >
        <span class="update-badge__icon">↑</span>
        <span class="update-badge__count">{totalChanges()}</span>
      </button>
    </Show>
  );
}

// ─── Panel ────────────────────────────────────────────────────────────────────

export default function UpdatePanel() {
  return (
    <>
      {/* Overlay */}
      <Show when={updateStore.panelOpen}>
        <div
          class="update-overlay"
          onClick={() => setUpdateStore((draft) => { draft.panelOpen = false; })}
        />
      </Show>

      {/* Drawer */}
      <div
        class={["update-drawer", { "update-drawer--open": updateStore.panelOpen }]}
        dir="rtl"
      >
        {/* Header */}
        <div class="update-drawer__header">
          <div class="update-drawer__title-row">
            <span class="update-drawer__dot" />
            <h2 class="update-drawer__title">تحديثات الأسئلة</h2>
            <span class="update-drawer__badge">{totalChanges()} تغيير</span>
          </div>

          <div class="update-drawer__actions">
            <Show when={updateStore.pending.length > 1}>
              <button
                class="update-btn update-btn--primary"
                disabled={updateStore.applying}
                onClick={async () => {
                  const allOk = await applyAllUpdates();
                  if (allOk) {
                    toast.success("تم تحديث جميع المواد ✓");
                    setUpdateStore((draft) => {
                      draft.panelOpen = false;
                    });
                  } else {
                    toast.error("فشل تحديث بعض المواد، حاول مجدداً");
                  }
                }}
              >
                {updateStore.applying ? (
                  <span class="update-spinner" />
                ) : (
                  "تحديث الكل"
                )}
              </button>
            </Show>

            <button
              class="update-btn update-btn--ghost"
              onClick={() => setUpdateStore((draft) => { draft.panelOpen = false; })}
              aria-label="إغلاق"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Subjects list */}
        <div class="update-drawer__body">
          <Show
            when={updateStore.pending.length > 0}
            fallback={
              <div class="update-empty">
                <span class="update-empty__icon">✓</span>
                <p>الأسئلة محدّثة</p>
              </div>
            }
          >
            <For each={updateStore.pending}>
              {(sub) => <SubjectCard sub={sub} />}
            </For>
          </Show>
        </div>
      </div>
    </>
  );
}

// ─── SubjectCard ──────────────────────────────────────────────────────────────

function SubjectCard(props: { sub: SubjectUpdate }) {
  const [applying, setApplying] = createSignal(false);
  const [expanded, setExpanded] = createSignal(false);

  const added = () => props.sub.changes.filter((c) => c.type === "added").length;
  const modified = () => props.sub.changes.filter((c) => c.type === "modified").length;
  const deleted = () => props.sub.changes.filter((c) => c.type === "deleted").length;

  const handleApply = async () => {
    setApplying(true);
    const ok = await applyUpdate(props.sub.subject);
    setApplying(false);
    if (ok) {
      toast.success(`تم تحديث ${props.sub.subjectName} ✓`);
    } else {
      toast.error("فشل التحديث، حاول مجدداً");
    }
  };

  return (
    <div class="update-card">
      {/* Card header */}
      <div class="update-card__header">
        <div class="update-card__meta">
          <h3 class="update-card__name">{props.sub.subjectName}</h3>
          <div class="update-card__pills">
            <Show when={added() > 0}>
              <span class="update-pill update-pill--added">+{added()} إضافة</span>
            </Show>
            <Show when={modified() > 0}>
              <span class="update-pill update-pill--modified">~{modified()} تعديل</span>
            </Show>
            <Show when={deleted() > 0}>
              <span class="update-pill update-pill--deleted">-{deleted()} حذف</span>
            </Show>
          </div>
        </div>

        <div class="update-card__btns">
          <button
            class="update-btn update-btn--ghost update-btn--sm"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded()}
          >
            {expanded() ? "إخفاء" : "التفاصيل"}
          </button>

          <button
            class="update-btn update-btn--primary update-btn--sm"
            disabled={applying()}
            onClick={handleApply}
          >
            {applying() ? <span class="update-spinner update-spinner--sm" /> : "تحديث"}
          </button>
        </div>
      </div>

      {/* Change list */}
      <Show when={expanded()}>
        <div class="update-card__changes">
          <For each={props.sub.changes}>
            {(change) => <ChangeRow change={change} />}
          </For>
        </div>
      </Show>
    </div>
  );
}

// ─── ChangeRow ────────────────────────────────────────────────────────────────

function ChangeRow(props: { change: QuestionChange }) {
  const [showDiff, setShowDiff] = createSignal(false);

  const label = () => {
    if (props.change.type === "added") return { text: "+", cls: "added" };
    if (props.change.type === "modified") return { text: "~", cls: "modified" };
    return { text: "-", cls: "deleted" };
  };

  const hasDiffs = () =>
    props.change.type === "modified" && Boolean(props.change.diffs?.length);

  return (
    <div class="rounded-lg transition-colors">
      <div class="update-change">
        <span class={`update-change__sym update-change__sym--${label().cls}`}>
          {label().text}
        </span>

        <div class="min-w-0 flex-1">
          <p class="update-change__text">{props.change.question}</p>

          {/* شارات ملخص التغيير (مثل: نقل فصل، تعديل النص...) */}
          <Show when={props.change.type === "modified" && props.change.summary?.length}>
            <div class="mt-1.5 flex flex-wrap items-center gap-1">
              <For each={props.change.summary}>
                {(tag) => (
                  <span class="rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                    {tag}
                  </span>
                )}
              </For>

              <Show when={hasDiffs()}>
                <button
                  type="button"
                  onClick={() => setShowDiff((v) => !v)}
                  aria-expanded={showDiff()}
                  class="text-main ms-auto text-[11px] font-bold underline-offset-2 hover:underline"
                >
                  {showDiff() ? "إخفاء المقارنة" : "عرض المقارنة"}
                </button>
              </Show>
            </div>
          </Show>
        </div>
      </div>

      {/* تفاصيل المقارنة بين النسخة المحلية والجديدة */}
      <Show when={showDiff() && hasDiffs()}>
        <div class="border-line-light bg-base-light/70 dark:border-line-dark dark:bg-surface-dark/60 mt-1.5 mb-2 space-y-2 rounded-xl border p-2.5 text-xs">
          <For each={props.change.diffs}>
            {(diff) => <DiffFieldView diff={diff} />}
          </For>
        </div>
      </Show>
    </div>
  );
}

// ─── DiffFieldView ────────────────────────────────────────────────────────────

function DiffFieldView(props: { diff: QuestionDiffField }) {
  return (
    <div class="space-y-1">
      <div class="text-ink-soft-light dark:text-ink-muted-dark text-[10px] font-bold">
        {props.diff.label}
      </div>

      <Show
        when={props.diff.field === "options" && props.diff.optionChanges?.length}
        fallback={
          <Show
            when={props.diff.tokens?.length}
            fallback={
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] leading-relaxed">
                <Show when={props.diff.from}>
                  <span class="rounded-md bg-red-500/12 px-1.5 py-0.5 text-red-700 line-through dark:bg-red-500/20 dark:text-red-300">
                    {props.diff.from}
                  </span>
                </Show>
                <Show when={props.diff.from && props.diff.to}>
                  <span class="text-ink-muted-light dark:text-ink-muted-dark">←</span>
                </Show>
                <Show when={props.diff.to}>
                  <span class="rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {props.diff.to}
                  </span>
                </Show>
              </div>
            }
          >
            <InlineWordDiff tokens={props.diff.tokens!} />
          </Show>
        }
      >
        <div class="space-y-1.5">
          <For each={props.diff.optionChanges}>
            {(opt) => (
              <div class="flex items-start gap-1.5 text-[11px] leading-relaxed">
                <span class="bg-chip-light dark:bg-chip-dark mt-0.5 flex h-4 min-w-4 shrink-0 items-center justify-center rounded text-[10px] font-bold tabular-nums">
                  {opt.index + 1}
                </span>
                <div class="min-w-0 flex-1">
                  <Show
                    when={opt.tokens?.length}
                    fallback={
                      <div class="flex flex-wrap items-center gap-1">
                        <Show when={opt.from}>
                          <span class="rounded bg-red-500/12 px-1 text-red-700 line-through dark:bg-red-500/20 dark:text-red-300">
                            {opt.from}
                          </span>
                        </Show>
                        <Show when={opt.from && opt.to}>
                          <span class="text-ink-muted-light dark:text-ink-muted-dark">←</span>
                        </Show>
                        <Show when={opt.to}>
                          <span class="rounded bg-emerald-500/12 px-1 font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            {opt.to}
                          </span>
                        </Show>
                      </div>
                    }
                  >
                    <InlineWordDiff tokens={opt.tokens!} />
                  </Show>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

function InlineWordDiff(props: { tokens: TextDiffToken[] }) {
  return (
    <p dir="auto" class="text-[11px] leading-relaxed whitespace-pre-wrap">
      <For each={props.tokens}>
        {(tok, idx) => (
          <>
            <Show when={idx() > 0}>{" "}</Show>
            <span
              class={
                tok.kind === "added"
                  ? "rounded bg-emerald-500/15 px-0.5 font-semibold text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200"
                  : tok.kind === "removed"
                    ? "rounded bg-red-500/15 px-0.5 text-red-700 line-through dark:bg-red-500/25 dark:text-red-300"
                    : "text-ink-light dark:text-ink-soft-dark"
              }
            >
              {tok.text}
            </span>
          </>
        )}
      </For>
    </p>
  );
}
