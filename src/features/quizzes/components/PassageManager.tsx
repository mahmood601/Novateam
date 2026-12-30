import { createMemo, createSignal, For, refresh, Show } from "solid-js";
import {
  FileText,
  Inbox,
  LoaderCircle,
  Pencil,
  Save,
  Trash2,
  X,
} from "@lucide/solid";
import { deletePassage, getPassages, updatePassage } from "../services/passages";
import type { PassageUI } from "../services/types";
import { useUser } from "../../shared/context/user";
import { ConfirmDialog } from "./ConfirmDialog";

export function PassageManager(props: { subjectId: string }) {
  const { can } = useUser();
  // passages have no draft/pending state: editing needs "publish", deleting "manage"
  const canEditPassage = () => can("quiz", props.subjectId, "publish");
  const canDeletePassage = () => can("quiz", props.subjectId, "manage");
  const passages = createMemo(() => getPassages(props.subjectId));
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [editText, setEditText] = createSignal("");
  const [savingId, setSavingId] = createSignal<string | null>(null);
  const [deleteTarget, setDeleteTarget] = createSignal<PassageUI | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const startEdit = (p: PassageUI) => {
    setEditingId(p.$id);
    setEditText(p.content);
  };

  const saveEdit = async () => {
    const id = editingId();
    if (!id || savingId()) return;
    setSavingId(id);
    const ok = await updatePassage(id, editText());
    setSavingId(null);
    if (!ok) return; // keep the editor open so the text isn't lost
    setEditingId(null);
    refresh(passages);
  };

  const confirmDelete = async () => {
    const target = deleteTarget();
    if (!target || deleting()) return;
    setDeleting(true);
    const ok = await deletePassage(target.$id);
    setDeleting(false);
    setDeleteTarget(null);
    if (ok) refresh(passages);
  };

  return (
    <div class="space-y-3 pb-10" dir="rtl">
      <Show
        when={(passages() ?? []).length > 0}
        fallback={
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-3 rounded-3xl border py-16 text-center">
            <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
              <Inbox class="size-5 opacity-70" />
            </div>
            <p class="text-sm font-medium">لا توجد مقالات في هذه المادة بعد</p>
          </div>
        }
      >
        <div class="flex items-center justify-between px-1">
          <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs font-medium">
            إجمالي المقالات:{" "}
            <span class="text-ink-light dark:text-ink-dark font-black tabular-nums">
              {passages()?.length}
            </span>
          </p>
        </div>

        <For each={passages()}>
          {(p, i) => {
            const isEditing = () => editingId() === p.$id;
            const isSaving = () => savingId() === p.$id;
            return (
              <article
                class={`rounded-2xl border p-4 shadow-sm transition-all sm:p-5 ${
                  isEditing()
                    ? "border-main bg-surface-light ring-main/15 dark:bg-surface-dark shadow-md ring-2"
                    : "border-line-light bg-surface-light hover:border-main/40 dark:border-line-dark dark:bg-surface-dark hover:shadow-md"
                }`}
              >
                <div class="mb-3 flex items-center justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-1.5">
                    <span class="bg-main/10 text-main flex h-6 min-w-6 items-center justify-center rounded-lg px-1.5 text-[11px] font-black tabular-nums">
                      {i() + 1}
                    </span>
                    <span class="bg-chip-light text-ink-muted-light dark:bg-chip-dark dark:text-ink-muted-dark inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px]">
                      <FileText class="size-3" />
                      <span>#{p.$id.slice(0, 6)}</span>
                    </span>
                  </div>

                  <Show when={isEditing()}>
                    <div class="flex items-center gap-2">
                      <span class="text-main text-xs font-bold">
                        وضع التعديل
                      </span>
                      <button
                        type="button"
                        disabled={isSaving()}
                        onClick={() => setEditingId(null)}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-xl transition-opacity hover:opacity-80 disabled:opacity-50"
                        aria-label="إغلاق التعديل"
                      >
                        <X class="size-4" />
                      </button>
                    </div>
                  </Show>

                  <Show when={!isEditing()}>
                    <div class="flex shrink-0 items-center gap-1">
                      <Show when={canEditPassage()}>
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          title="تعديل المقالة"
                          aria-label="تعديل المقالة"
                          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-bold transition-colors hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300"
                        >
                          <Pencil class="size-3.5" />
                          <span class="hidden sm:inline">تعديل</span>
                        </button>
                      </Show>
                      <Show when={canDeletePassage()}>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          title="حذف المقالة"
                          aria-label="حذف المقالة"
                          class="flex size-8 items-center justify-center rounded-xl bg-red-500/10 text-red-600 transition-colors hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-400"
                        >
                          <Trash2 class="size-3.5" />
                        </button>
                      </Show>
                    </div>
                  </Show>
                </div>

                <Show
                  when={isEditing()}
                  fallback={
                    <p
                      dir="auto"
                      class="text-ink-light dark:text-ink-dark text-sm leading-relaxed whitespace-pre-wrap"
                    >
                      {p.content}
                    </p>
                  }
                >
                  <div class="space-y-3">
                    <textarea
                      value={editText()}
                      onInput={(e) => setEditText(e.currentTarget.value)}
                      rows={6}
                      dir="auto"
                      class="border-line-light bg-base-light text-ink-light placeholder:text-ink-muted-light focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:focus:border-main w-full rounded-xl border p-3 text-sm leading-relaxed transition-colors outline-none"
                    />
                    <div class="flex gap-2">
                      <button
                        type="button"
                        onClick={saveEdit}
                        disabled={isSaving()}
                        class="bg-main flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
                      >
                        <Show
                          when={isSaving()}
                          fallback={<Save class="size-4" />}
                        >
                          <LoaderCircle class="size-4 animate-spin" />
                        </Show>
                        <span>
                          {isSaving() ? "جاري الحفظ..." : "حفظ التعديلات"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isSaving()}
                        onClick={() => setEditingId(null)}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-5 py-2.5 text-sm font-bold transition-opacity hover:opacity-85 disabled:opacity-50"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                </Show>
              </article>
            );
          }}
        </For>
      </Show>

      <ConfirmDialog
        open={!!deleteTarget()}
        title={
          deleteTarget()
            ? `حذف المقالة #${deleteTarget()!.$id.slice(0, 6)}؟`
            : "حذف المقالة؟"
        }
        description="سيتم حذف هذه المقالة نهائياً وإلغاء ربطها بجميع الأسئلة المرتبطة بها."
        confirmLabel="تأكيد الحذف"
        tone="danger"
        busy={deleting()}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
