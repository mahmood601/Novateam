import {
  createEffect,
  createMemo,
  createSignal,
  createStore,
  For,
  latest,
  Loading,
  refresh,
  Show,
} from "solid-js";
import { toast } from "solid-sonner";
import { useParams } from "@solidjs/router";
import { getSeasonsFromRemote } from "../../shared/services/sections";
import {
  getLectureStatuses,
  updateLectureStatus,
  updateLecturesStatus,
} from "../../shared/services/lecturesUpdates";
import { useUser } from "../../shared/context/user";

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  published: { text: "منشورة", cls: "bg-green-50 text-green-600" },
  pending: { text: "بانتظار المراجعة", cls: "bg-amber-50 text-amber-600" },
  draft: { text: "مسودة", cls: "bg-chip-light text-ink-soft-light" },
};

export default function LectureEditor() {
  const params = useParams();
  const subjectId = () => params.subject!;
  const { user, can } = useUser();
  const seasons = createMemo(() => getSeasonsFromRemote(subjectId()));
  const statuses = createMemo(() => getLectureStatuses(subjectId()));

  // تعديلات محلية فورية على الحالة — تمنع إعادة تحميل القائمة عند النشر/إلغاء النشر
  const [statusOverrides, setStatusOverrides] = createStore<
    Record<number, string>
  >({});

  // تصفير التعديلات المحلية عند الانتقال لمادة أخرى
  createEffect(
    () => subjectId(),
    () => {
      setStatusOverrides((draft) => {
        for (const key of Object.keys(draft)) delete draft[Number(key)];
      });
    },
  );

  const getStatus = (id: number) =>
    statusOverrides[id] ?? latest(statuses)?.get(id);

  const canPublish = () => can("lecture", subjectId(), "publish");

  const changeStatus = async (
    seasonId: number,
    next: "published" | "draft",
  ) => {
    if (next === "draft" && !confirm("إلغاء نشر المحاضرة؟ ستختفي عن الطلاب.")) {
      return;
    }
    const { error } = await updateLectureStatus(
      subjectId(),
      seasonId,
      next,
      user()?.id,
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    // تحديث البطاقة وحدها دون refresh
    setStatusOverrides((draft) => {
      draft[seasonId] = next;
    });
    toast.success(next === "published" ? "تم نشر المحاضرة ✓" : "أُلغي النشر");
  };

  // ── Bulk selection ──────────────────────────────────────────────
  const [selected, setSelected] = createSignal<Set<number>>(new Set<number>());
  const [busy, setBusy] = createSignal(false);

  const visibleSeasons = () =>
    (seasons() ?? []).filter((season) => season.name != "غير مصنف");
  const selectableIds = createMemo(() =>
    visibleSeasons()
      .map((s) => s.id as number)
      .filter((id) => getStatus(id) !== undefined),
  );
  const allSelected = () =>
    selectableIds().length > 0 &&
    selectableIds().every((id) => selected().has(id));

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected(allSelected() ? new Set<number>() : new Set(selectableIds()));
  const clearSelection = () => setSelected(new Set<number>());

  const bulkChange = async (next: "published" | "draft") => {
    const ids = [...selected()].filter((id) =>
      next === "published"
        ? getStatus(id) !== "published"
        : getStatus(id) === "published",
    );
    if (ids.length === 0) {
      toast.error(
        next === "published"
          ? "كل المحاضرات المحددة منشورة بالفعل"
          : "لا توجد محاضرات منشورة بين المحددة",
      );
      return;
    }
    if (
      next === "draft" &&
      !confirm(`إلغاء نشر ${ids.length} محاضرة؟ ستختفي عن الطلاب.`)
    ) {
      return;
    }

    setBusy(true);
    const { count, error } = await updateLecturesStatus(
      subjectId(),
      ids,
      next,
      user()?.id,
    );
    setBusy(false);

    if (error) {
      toast.error(error.message);
      return;
    }
    if (count === 0) {
      toast.error("لا تملك صلاحية على هذه المحاضرات");
      return;
    }
    const verb = next === "published" ? "نُشرت" : "أُلغي نشر";
    if (count < ids.length) {
      toast.error(
        `${verb} ${count} من ${ids.length} فقط — لا تملك صلاحية الباقي`,
      );
      // الحالة النادرة: لا نعرف أي IDs نجحت فعلياً، فنزامن بدون وميض بفضل latest()
      refresh(statuses);
    } else {
      // تحديث كل المحاضرات المحددة محلياً دون refresh
      setStatusOverrides((draft) => {
        for (const id of ids) draft[id] = next;
      });
      toast.success(`${verb} ${count} محاضرة ✓`);
    }
    clearSelection();
  };

  return (
    <div class="flex h-dvh w-full flex-col items-center justify-center gap-5 overflow-hidden px-5 pt-22 pb-22">
      <Loading on={subjectId()} fallback={<LectureEditorSkeleton />}>
        <Show
          when={(seasons() ?? []).length > 0}
          fallback={
            <div class="text-muted-foreground dark:bg-surface-dark rounded-4xl border border-dashed px-4 py-10 text-center text-sm">
              لا توجد فصول متاحة الآن.
            </div>
          }
        >
          <div class="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-y-scroll py-2">
            <Show when={canPublish() && selectableIds().length > 0}>
              <button
                onClick={toggleAll}
                class="bg-chip-light text-ink-soft-light hover:bg-darker-light-2 dark:bg-chip-dark self-start rounded-xl px-3 py-1.5 text-xs font-bold"
              >
                {allSelected() ? "إلغاء تحديد الكل" : "تحديد الكل"}
              </button>
            </Show>
            <For each={visibleSeasons()}>
              {(season) => {
                const status = () => getStatus(season.id) as string | undefined;
                return (
                  <div class="flex flex-col gap-2">
                    <div class="flex items-center gap-3">
                      <Show when={canPublish() && status()}>
                        <input
                          type="checkbox"
                          checked={selected().has(season.id)}
                          onChange={() => toggle(season.id)}
                          class="accent-main h-5 w-5 shrink-0"
                          aria-label={`تحديد ${season.name}`}
                        />
                      </Show>
                      <a
                        href={`/dashboard/${subjectId()}/edit-lecture/${season.id}/editor`}
                        class="hover:border-main dark:border-lighter-dark-2 bg-main-light dark:bg-surface-dark relative flex min-w-0 flex-1 flex-row-reverse items-center justify-between gap-2 rounded-2xl border p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
                      >
                        <div class="flex flex-col items-end gap-1">
                          <p class="text-foreground text-right text-sm font-bold">
                            {season.name}
                          </p>
                          <Show when={status()}>
                            <span
                              class={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_LABEL[status()!]?.cls ?? ""}`}
                            >
                              {STATUS_LABEL[status()!]?.text ?? status()}
                            </span>
                          </Show>
                        </div>
                        <span class="bg-main text-main-light h-fit rounded-full px-3 py-1 text-xs font-bold transition">
                          فتح
                        </span>
                      </a>
                    </div>

                    <Show
                      when={
                        canPublish() && status() && status() !== "published"
                      }
                    >
                      <button
                        onClick={() => changeStatus(season.id, "published")}
                        class="rounded-xl bg-green-50 py-1.5 text-xs font-bold text-green-600 hover:bg-green-100 dark:bg-green-900/20"
                      >
                        نشر ✓
                      </button>
                    </Show>
                    <Show when={canPublish() && status() === "published"}>
                      <button
                        onClick={() => changeStatus(season.id, "draft")}
                        class="bg-chip-light text-ink-soft-light hover:bg-darker-light-2 dark:bg-chip-dark rounded-xl py-1.5 text-xs font-bold"
                      >
                        إلغاء النشر
                      </button>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </Loading>

      <Show when={canPublish() && selected().size > 0}>
        <div
          class="fixed bottom-24 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2"
          dir="rtl"
        >
          <div class="flex flex-wrap items-center gap-2 rounded-[2rem] bg-slate-900 p-4 text-white shadow-2xl">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-500 text-sm font-black">
              {selected().size}
            </span>
            <span class="flex-1 text-sm font-bold">محاضرة محددة</span>
            <button
              onClick={() => bulkChange("published")}
              disabled={busy()}
              class="rounded-xl bg-green-500 px-4 py-2 text-sm font-bold transition hover:bg-green-400 disabled:opacity-50"
            >
              نشر ✓
            </button>
            <button
              onClick={() => bulkChange("draft")}
              disabled={busy()}
              class="rounded-xl bg-slate-600 px-4 py-2 text-sm font-bold transition hover:bg-slate-500 disabled:opacity-50"
            >
              إلغاء النشر
            </button>
            <button
              onClick={clearSelection}
              class="rounded-xl bg-slate-700 px-3 py-2 text-sm font-bold transition hover:bg-slate-600"
            >
              ✕
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
}

function LectureEditorSkeleton() {
  return (
    <div
      class="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-hidden py-2"
      aria-busy="true"
      aria-live="polite"
    >
      {/* زر تحديد الكل */}
      <div class="bg-chip-light dark:bg-chip-dark h-7 w-24 animate-pulse self-start rounded-xl" />

      <For each={[0, 1, 2, 3, 4]}>
        {() => (
          <div class="flex flex-col gap-2">
            <div class="flex items-center gap-3">
              <div class="bg-chip-light dark:bg-chip-dark h-5 w-5 shrink-0 animate-pulse rounded" />
              <div class="dark:border-lighter-dark-2 bg-main-light dark:bg-surface-dark flex min-w-0 flex-1 flex-row-reverse items-center justify-between gap-2 rounded-2xl border p-5 shadow-sm">
                <div class="flex flex-col items-end gap-2">
                  <div class="bg-chip-light dark:bg-chip-dark h-4 w-36 animate-pulse rounded" />
                  <div class="bg-chip-light dark:bg-chip-dark h-4 w-16 animate-pulse rounded-full" />
                </div>
                <div class="bg-chip-light dark:bg-chip-dark h-6 w-12 animate-pulse rounded-full" />
              </div>
            </div>
            <div class="bg-chip-light dark:bg-chip-dark h-7 w-full animate-pulse rounded-xl" />
          </div>
        )}
      </For>
    </div>
  );
}
