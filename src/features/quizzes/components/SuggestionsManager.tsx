import { createMemo, createSignal, For, isPending, refresh, Show } from "solid-js";
import { toast } from "solid-sonner";
import { supabase } from "../../shared/services/supabase";
import type { Section } from "../services/types";

export function SuggestionsManager(props: {
  subjectId: string;
  sections: Section[];
  onApplied: () => void;
}) {
  const [filter, setFilter] = createSignal<"pending" | "approved" | "rejected">("pending");

  const suggestions = createMemo(
    async () => {
      const subjectId = props.subjectId;
      const status = filter();
      if (!subjectId || !status) return [];

      const { data, error } = await supabase
        .from("question_suggestions")
        .select(`
        *,
        question:questions(id, question, season_id),
        suggested_by_user:users(name) 
      `)
        .eq("subject_id", subjectId)
        .eq("status", status)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Supabase Query Error:", error.message);
        return [];
      }

      return data ?? [];
    },
  );

  const seasons = () => props.sections.filter((s) => s.type === "season");
  const getSeasonName = (id: number | null) => seasons().find((s) => s.id === id)?.name ?? "غير محدد";

  const handleApprove = async (suggestion: any) => {
    const { data: rows, error } = await supabase
      .from("questions")
      .update({ season_id: suggestion.suggested_season_id })
      .eq("id", suggestion.question_id)
      .select("id");

    if (error || !rows || rows.length === 0) {
      toast.error(error ? "فشل التطبيق" : "لا تملك صلاحية تعديل هذا السؤال");
      return;
    }

    await supabase
      .from("question_suggestions")
      .update({ status: "approved", reviewed_at: new Date().toISOString() })
      .eq("id", suggestion.id);

    toast.success("تم تطبيق الاقتراح ✓");
    refresh(suggestions);
    props.onApplied();
  };

  const handleReject = async (id: string) => {
    await supabase
      .from("question_suggestions")
      .update({ status: "rejected", reviewed_at: new Date().toISOString() })
      .eq("id", id);

    toast.success("تم رفض الاقتراح");
    refresh(suggestions);
  };

  return (
    <div class="space-y-4 pb-16" dir="rtl">
      <div class="flex gap-2 rounded-2xl bg-surface-light dark:bg-surface-dark p-3 shadow-sm">
        <For
          each={[
            { key: "pending", label: "⏳ قيد المراجعة", color: "text-amber-600" },
            { key: "approved", label: "✅ مقبولة", color: "text-green-600" },
            { key: "rejected", label: "❌ مرفوضة", color: "text-red-500" },
          ] as const}
        >
          {(item) => (
            <button
              onClick={() => setFilter(item.key)}
              class={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
                filter() === item.key
                  ? `bg-chip-light dark:bg-chip-dark ${item.color}`
                  : "text-ink-muted-light"
              }`}
            >
              {item.label}
            </button>
          )}
        </For>
      </div>

      <Show when={isPending(() => suggestions())}>
        <p class="text-center text-sm text-ink-muted-light py-10">جاري التحميل...</p>
      </Show>

      <Show when={!isPending(() => suggestions()) && (suggestions()?.length ?? 0) === 0}>
        <div class="rounded-2xl bg-surface-light dark:bg-surface-dark p-10 text-center shadow-sm">
          <p class="text-3xl mb-2">🎉</p>
          <p class="text-ink-muted-light text-sm">لا توجد مقترحات {filter() === "pending" ? "قيد المراجعة" : ""}</p>
        </div>
      </Show>

      <For each={suggestions()}>
        {(s) => (
          <div class="rounded-2xl bg-surface-light dark:bg-surface-dark p-5 shadow-sm space-y-3">
            <p class="text-sm font-bold leading-relaxed line-clamp-2">
              {s.question?.question}
            </p>

            <div class="flex items-center gap-2 text-xs">
              <span class="rounded-full bg-red-50 dark:bg-red-900/20 px-3 py-1 text-red-500 line-through">
                {getSeasonName(s.current_season_id)}
              </span>
              <span class="text-ink-muted-light">←</span>
              <span class="rounded-full bg-green-50 dark:bg-green-900/20 px-3 py-1 text-green-600 font-bold">
                {getSeasonName(s.suggested_season_id)}
              </span>
            </div>

            <Show when={s.note}>
              <p class="text-xs text-ink-muted-light bg-base-light dark:bg-chip-dark rounded-xl px-3 py-2">
                💬 {s.note}
              </p>
            </Show>

            <div class="flex items-center justify-between text-[10px] text-ink-muted-light">
              <span>👤 {s.suggested_by_user?.name ?? "مجهول"}</span>
              <span>{new Date(s.created_at).toLocaleDateString("ar-SA")}</span>
            </div>

            <Show when={filter() === "pending"}>
              <div class="flex gap-2 pt-1">
                <button
                  onClick={() => handleApprove(s)}
                  class="flex-1 rounded-full bg-green-500 py-2 text-xs font-bold text-white"
                >
                  ✓ قبول وتطبيق
                </button>
                <button
                  onClick={() => handleReject(s.id)}
                  class="flex-1 rounded-full border border-red-200 py-2 text-xs font-bold text-red-500"
                >
                  ✕ رفض
                </button>
              </div>
            </Show>
          </div>
        )}
      </For>
    </div>
  );
}
