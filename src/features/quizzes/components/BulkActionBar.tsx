import { createMemo, createSignal, For, Show } from "solid-js";
import {
  Eye,
  EyeOff,
  FolderInput,
  LoaderCircle,
  Trash2,
  X,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { supabase } from "../../shared/services/supabase";
import type { Section } from "../services/types";
import { setQuestionsStatus } from "../services/questions";
import { useUser } from "../../shared/context/user";
import { ConfirmDialog } from "./ConfirmDialog";

export function BulkActionBar(props: {
  selectedIds: Set<string>;
  sections: Section[];
  subjectId: string;
  onClear: () => void;
  onComplete: () => void;
}) {
  const { can } = useUser();
  const canMove = () => can("quiz", props.subjectId, "publish");
  // Publishing needs the same level as moving; Postgres re-checks it anyway.
  const canPublish = () => can("quiz", props.subjectId, "publish");
  const canDelete = () => can("quiz", props.subjectId, "manage");

  const [busy, setBusy] = createSignal(false);
  const [targetSeasonId, setTargetSeasonId] = createSignal<number | null>(null);
  const [targetYearId, setTargetYearId] = createSignal<number | null>(null);
  const [showMovePanel, setShowMovePanel] = createSignal(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = createSignal(false);
  const [confirmUnpublishOpen, setConfirmUnpublishOpen] = createSignal(false);

  const count = () => props.selectedIds.size;

  const sortedSeasons = createMemo(() =>
    props.sections
      .filter((s) => s.type === "season")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return a.value.localeCompare(b.value, "ar", { numeric: true });
      }),
  );

  const sortedYears = createMemo(() =>
    props.sections
      .filter((s) => s.type === "year")
      .sort((a, b) => {
        const na = Number(a.value);
        const nb = Number(b.value);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
        return b.value.localeCompare(a.value, "ar", { numeric: true });
      }),
  );

  const handleMove = async () => {
    if (!targetSeasonId() && !targetYearId()) {
      toast.error("اختر فصلاً أو سنة للنقل إليها");
      return;
    }

    setBusy(true);
    const ids = [...props.selectedIds];
    const updates: Record<string, number> = {};
    if (targetSeasonId()) updates.season_id = targetSeasonId()!;
    if (targetYearId()) updates.year_id = targetYearId()!;

    // .select("id") returns the rows that REALLY changed. RLS silently skips
    // rows you may not touch (no error!), so we compare against what we asked.
    const { data: rows, error } = await supabase
      .from("questions")
      .update(updates)
      .in("id", ids)
      .eq("subject_id", props.subjectId)
      .select("id");

    setBusy(false);

    if (error) {
      toast.error("فشل النقل: " + error.message);
      return;
    }

    const done = rows?.length ?? 0;
    if (done === 0) {
      toast.error("لا تملك صلاحية نقل هذه الأسئلة");
      return;
    }
    if (done < ids.length) {
      toast.error(`نُقل ${done} من ${ids.length} فقط — لا تملك صلاحية الباقي`);
    } else {
      toast.success(`تم نقل ${done} سؤال`);
    }
    setShowMovePanel(false);
    setTargetSeasonId(null);
    setTargetYearId(null);
    props.onClear();
    props.onComplete();
  };

  // Bulk publish / unpublish for every selected question (any page, any filter).
  const handleStatus = async (next: "published" | "pending") => {
    const ids = [...props.selectedIds];
    setBusy(true);
    const { count: done, error } = await setQuestionsStatus(
      ids,
      props.subjectId,
      next,
    );
    setBusy(false);
    setConfirmUnpublishOpen(false);

    if (error) {
      toast.error("فشل التحديث: " + error);
      return;
    }
    if (done === 0) {
      toast.error("لا تملك صلاحية على هذه الأسئلة");
      return;
    }
    const verb = next === "published" ? "نُشر" : "أُلغي نشر";
    if (done < ids.length) {
      toast.error(`${verb} ${done} من ${ids.length} فقط — لا تملك صلاحية الباقي`);
    } else {
      toast.success(`${verb} ${done} سؤال`);
    }
    props.onClear();
    props.onComplete();
  };

  const handleDelete = async () => {
    setBusy(true);
    const ids = [...props.selectedIds];
    const { data: rows, error } = await supabase
      .from("questions")
      .delete()
      .in("id", ids)
      .eq("subject_id", props.subjectId)
      .select("id");

    setBusy(false);
    setConfirmDeleteOpen(false);

    if (error) {
      toast.error("فشل الحذف: " + error.message);
      return;
    }

    const done = rows?.length ?? 0;
    if (done === 0) {
      toast.error("لا تملك صلاحية حذف هذه الأسئلة");
      return;
    }
    if (done < ids.length) {
      toast.error(`حُذف ${done} من ${ids.length} فقط — لا تملك صلاحية الباقي`);
    } else {
      toast.success(`تم حذف ${done} سؤال`);
    }
    props.onClear();
    props.onComplete();
  };

  return (
    <>
      <div
        class="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-40 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2"
        dir="rtl"
      >
        {/* لوحة النقل الجماعي تظهر أعلى الشريط */}
        <Show when={showMovePanel()}>
          <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark mb-2.5 rounded-3xl border p-4 shadow-2xl">
            <div class="mb-3 flex items-center justify-between">
              <p class="text-ink-light dark:text-ink-dark flex items-center gap-1.5 text-sm font-black">
                <FolderInput class="text-main size-4" />
                <span>نقل {count()} سؤال إلى</span>
              </p>
              <button
                type="button"
                onClick={() => setShowMovePanel(false)}
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-7 items-center justify-center rounded-full"
                aria-label="إغلاق لوحة النقل"
              >
                <X class="size-3.5" />
              </button>
            </div>
            <div class="mb-3 grid grid-cols-2 gap-2.5">
              <label class="flex flex-col gap-1">
                <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                  الفصل / المحاضرة
                </span>
                <select
                  class="border-line-light bg-base-light text-ink-light focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark rounded-xl border px-3 py-2 text-xs outline-none"
                  onChange={(e) =>
                    setTargetSeasonId(
                      e.currentTarget.value
                        ? Number(e.currentTarget.value)
                        : null,
                    )
                  }
                >
                  <option value="" selected={!targetSeasonId()}>
                    بدون تغيير
                  </option>
                  <For each={sortedSeasons()}>
                    {(s) => (
                      <option
                        value={s.id}
                        selected={targetSeasonId() === s.id}
                      >
                        {s.name}
                      </option>
                    )}
                  </For>
                </select>
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                  السنة الامتحانية
                </span>
                <select
                  class="border-line-light bg-base-light text-ink-light focus:border-main dark:border-line-dark dark:bg-base-dark dark:text-ink-dark rounded-xl border px-3 py-2 text-xs outline-none"
                  onChange={(e) =>
                    setTargetYearId(
                      e.currentTarget.value
                        ? Number(e.currentTarget.value)
                        : null,
                    )
                  }
                >
                  <option value="" selected={!targetYearId()}>
                    بدون تغيير
                  </option>
                  <For each={sortedYears()}>
                    {(y) => (
                      <option value={y.id} selected={targetYearId() === y.id}>
                        {y.name}
                      </option>
                    )}
                  </For>
                </select>
              </label>
            </div>
            <button
              type="button"
              onClick={handleMove}
              disabled={busy() || (!targetSeasonId() && !targetYearId())}
              class="bg-main flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <Show when={busy()}>
                <LoaderCircle class="size-4 animate-spin" />
              </Show>
              <span>{busy() ? "جاري النقل..." : `نقل ${count()} سؤال`}</span>
            </button>
          </div>
        </Show>

        {/* شريط الإجراءات العائم */}
        <div class="bg-surface-light/95 dark:bg-surface-dark/95 border-line-light dark:border-line-dark flex flex-wrap items-center gap-2 rounded-3xl border p-3 shadow-2xl backdrop-blur-md">
          <div class="flex min-w-0 flex-1 items-center gap-2">
            <span class="bg-main flex h-7 min-w-7 shrink-0 items-center justify-center rounded-xl px-1.5 text-xs font-black text-white tabular-nums">
              {count()}
            </span>
            <span class="text-ink-light dark:text-ink-dark truncate text-xs font-bold sm:text-sm">
              محدد
            </span>
          </div>

          <Show when={canPublish()}>
            <button
              type="button"
              onClick={() => handleStatus("published")}
              disabled={busy()}
              class="flex items-center gap-1 rounded-xl bg-emerald-500/10 px-2.5 py-2 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 dark:bg-emerald-400/15 dark:text-emerald-300"
              title="نشر الأسئلة المحددة"
            >
              <Eye class="size-3.5" />
              <span>نشر</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmUnpublishOpen(true)}
              disabled={busy()}
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
              title="إلغاء نشر الأسئلة المحددة"
            >
              <EyeOff class="size-3.5" />
              <span class="hidden sm:inline">إلغاء النشر</span>
            </button>
          </Show>

          <Show when={canMove()}>
            <button
              type="button"
              onClick={() => setShowMovePanel(!showMovePanel())}
              class={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                showMovePanel()
                  ? "bg-main text-white"
                  : "bg-main/10 text-main hover:bg-main/20"
              }`}
            >
              <FolderInput class="size-3.5" />
              <span>نقل</span>
            </button>
          </Show>

          <Show when={canDelete()}>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={busy()}
              class="flex items-center gap-1 rounded-xl bg-red-500/10 px-3 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-500/20 disabled:opacity-50 dark:bg-red-500/15 dark:text-red-400"
            >
              <Trash2 class="size-3.5" />
              <span>حذف</span>
            </button>
          </Show>

          <button
            type="button"
            onClick={() => {
              setShowMovePanel(false);
              props.onClear();
            }}
            class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-xl transition-opacity hover:opacity-80"
            title="إلغاء التحديد"
            aria-label="إلغاء التحديد"
          >
            <X class="size-4" />
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen()}
        title={`حذف ${count()} سؤال محدد؟`}
        description="سيتم حذف جميع الأسئلة المحددة نهائياً ولا يمكن التراجع عن هذا الإجراء."
        confirmLabel={`حذف ${count()} سؤال`}
        tone="danger"
        busy={busy()}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ConfirmDialog
        open={confirmUnpublishOpen()}
        title={`إلغاء نشر ${count()} سؤال محدد؟`}
        description="ستنتقل الأسئلة المحددة إلى حالة «بانتظار المراجعة» وستختفي عن الطلاب."
        confirmLabel="إلغاء النشر"
        tone="warning"
        busy={busy()}
        onConfirm={() => handleStatus("pending")}
        onCancel={() => setConfirmUnpublishOpen(false)}
      />
    </>
  );
}
