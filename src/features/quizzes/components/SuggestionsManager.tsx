import {
  createMemo,
  createSignal,
  For,
  isPending,
  refresh,
  Show,
} from "solid-js";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Inbox,
  LoaderCircle,
  MessageSquare,
  User,
  X,
  XCircle,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { supabase } from "../../shared/services/supabase";
import type { Section } from "../services/types";

export function SuggestionsManager(props: {
  subjectId: string;
  sections: Section[];
  onApplied: () => void;
}) {
  const [filter, setFilter] = createSignal<"pending" | "approved" | "rejected">(
    "pending",
  );
  const [busyId, setBusyId] = createSignal<string | null>(null);

  const suggestions = createMemo(async () => {
    const subjectId = props.subjectId;
    const status = filter();
    if (!subjectId || !status) return [];

    const { data, error } = await supabase
      .from("question_suggestions")
      .select(
        `
        *,
        question:questions(id, question, season_id),
        suggested_by_user:users(name)
      `,
      )
      .eq("subject_id", subjectId)
      .eq("status", status)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Supabase Query Error:", error.message);
      return [];
    }

    return data ?? [];
  });

  const seasons = () => props.sections.filter((s) => s.type === "season");
  const getSeasonName = (id: number | null) =>
    seasons().find((s) => s.id === id)?.name ?? "غير محدد";

  const handleApprove = async (suggestion: any) => {
    if (busyId()) return;
    setBusyId(suggestion.id);

    const { data: rows, error } = await supabase
      .from("questions")
      .update({ season_id: suggestion.suggested_season_id })
      .eq("id", suggestion.question_id)
      .select("id");

    if (error || !rows || rows.length === 0) {
      setBusyId(null);
      toast.error(error ? "فشل التطبيق" : "لا تملك صلاحية تعديل هذا السؤال");
      return;
    }

    await supabase
      .from("question_suggestions")
      .update({ status: "approved", reviewed_at: new Date().toISOString() })
      .eq("id", suggestion.id);

    setBusyId(null);
    toast.success("تم تطبيق الاقتراح بنجاح");
    refresh(suggestions);
    props.onApplied();
  };

  const handleReject = async (id: string) => {
    if (busyId()) return;
    setBusyId(id);

    const { error } = await supabase
      .from("question_suggestions")
      .update({ status: "rejected", reviewed_at: new Date().toISOString() })
      .eq("id", id);

    setBusyId(null);
    if (error) {
      toast.error("فشل رفض الاقتراح");
      return;
    }

    toast.success("تم رفض الاقتراح");
    refresh(suggestions);
  };

  const filterTabs = [
    { key: "pending" as const, label: "قيد المراجعة", icon: Clock },
    { key: "approved" as const, label: "مقبولة", icon: CheckCircle2 },
    { key: "rejected" as const, label: "مرفوضة", icon: XCircle },
  ];

  const emptyLabel = () => {
    if (filter() === "pending") return "لا توجد مقترحات قيد المراجعة حالياً";
    if (filter() === "approved") return "لا توجد مقترحات مقبولة بعد";
    return "لا توجد مقترحات مرفوضة";
  };

  return (
    <div class="space-y-3 pb-10" dir="rtl">
      <div
        role="tablist"
        aria-label="حالة المقترحات"
        class="bg-chip-light dark:bg-chip-dark grid grid-cols-3 gap-1 rounded-2xl p-1"
      >
        <For each={filterTabs}>
          {(item) => {
            const Icon = item.icon;
            const active = () => filter() === item.key;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={active()}
                onClick={() => setFilter(item.key)}
                class={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                  active()
                    ? "bg-main text-white shadow-sm"
                    : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
                }`}
              >
                <Icon class="size-3.5 shrink-0" />
                <span class="truncate">{item.label}</span>
              </button>
            );
          }}
        </For>
      </div>

      <Show when={isPending(() => suggestions())}>
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-2.5 rounded-3xl border py-14 text-sm">
          <LoaderCircle class="text-main size-6 animate-spin" />
          <span>جاري تحميل المقترحات...</span>
        </div>
      </Show>

      <Show
        when={
          !isPending(() => suggestions()) &&
          (suggestions()?.length ?? 0) === 0
        }
      >
        <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-3 rounded-3xl border py-16 text-center">
          <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
            <Inbox class="size-5 opacity-70" />
          </div>
          <p class="text-sm font-medium">{emptyLabel()}</p>
        </div>
      </Show>

      <For each={suggestions()}>
        {(s) => {
          const isBusy = () => busyId() === s.id;
          return (
            <article class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark hover:border-main/40 space-y-3 rounded-2xl border p-4 shadow-sm transition-all hover:shadow-md sm:p-5">
              <p
                dir="auto"
                class="text-ink-light dark:text-ink-dark line-clamp-2 text-sm leading-relaxed font-bold"
              >
                {s.question?.question}
              </p>

              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span class="rounded-lg bg-red-500/10 px-2.5 py-1 font-medium text-red-600 line-through dark:bg-red-500/15 dark:text-red-400">
                  {getSeasonName(s.current_season_id)}
                </span>
                <ArrowLeft class="text-ink-muted-light size-3.5 shrink-0" />
                <span class="rounded-lg bg-emerald-500/10 px-2.5 py-1 font-bold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                  {getSeasonName(s.suggested_season_id)}
                </span>
              </div>

              <Show when={s.note}>
                <p
                  dir="auto"
                  class="bg-base-light dark:bg-base-dark text-ink-soft-light dark:text-ink-soft-dark flex items-start gap-2 rounded-xl px-3 py-2 text-xs leading-relaxed"
                >
                  <MessageSquare class="mt-0.5 size-3.5 shrink-0 opacity-70" />
                  <span class="min-w-0 flex-1">{s.note}</span>
                </p>
              </Show>

              <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span class="inline-flex items-center gap-1 font-medium">
                  <User class="size-3" />
                  <span>{s.suggested_by_user?.name ?? "مجهول"}</span>
                </span>
                <span class="inline-flex items-center gap-1 tabular-nums">
                  <CalendarDays class="size-3" />
                  <span>
                    {new Date(s.created_at).toLocaleDateString("ar-SA")}
                  </span>
                </span>
              </div>

              <Show when={filter() === "pending"}>
                <div class="border-line-light dark:border-line-dark flex gap-2 border-t pt-3">
                  <button
                    type="button"
                    disabled={isBusy()}
                    onClick={() => handleApprove(s)}
                    class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-600 disabled:opacity-50"
                  >
                    <Show when={isBusy()} fallback={<Check class="size-3.5" />}>
                      <LoaderCircle class="size-3.5 animate-spin" />
                    </Show>
                    <span>قبول وتطبيق</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy()}
                    onClick={() => handleReject(s.id)}
                    class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500/10 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-500/20 disabled:opacity-50 dark:bg-red-500/15 dark:text-red-400"
                  >
                    <X class="size-3.5" />
                    <span>رفض</span>
                  </button>
                </div>
              </Show>
            </article>
          );
        }}
      </For>
    </div>
  );
}
