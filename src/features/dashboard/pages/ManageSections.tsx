import {
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  refresh,
  Show,
} from "solid-js";
import { useParams } from "@solidjs/router";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Inbox,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
  X,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import {
  createSection,
  deleteSection,
  getSubject,
  listSections,
  updateSection,
  type SectionRow,
} from "../services/manage";

type SectionType = SectionRow["type"];

type FormState = {
  type: SectionType;
  value: string;
  name: string;
};

const TYPE_META: Record<
  SectionType,
  {
    label: string;
    short: string;
    addLabel: string;
    namePlaceholder: string;
    valuePlaceholder: string;
    icon: any;
  }
> = {
  season: {
    label: "الفصول / المحاضرات",
    short: "المحاضرات",
    addLabel: "إضافة محاضرة / فصل",
    namePlaceholder: "مثال: المحاضرة الأولى",
    valuePlaceholder: "1",
    icon: BookOpen,
  },
  year: {
    label: "السنوات الامتحانية",
    short: "السنوات",
    addLabel: "إضافة سنة امتحانية",
    namePlaceholder: "مثال: دورة 2025",
    valuePlaceholder: "2025",
    icon: CalendarDays,
  },
};

const inputCls =
  "mt-1.5 w-full rounded-xl border border-line-light bg-base-light px-3 py-2.5 text-sm text-ink-light placeholder:text-ink-muted-light focus:border-main focus:outline-none dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark dark:focus:border-main";

function sortByValue(list: SectionRow[]): SectionRow[] {
  return [...list].sort((a, b) => {
    const na = Number(a.value);
    const nb = Number(b.value);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.value.localeCompare(b.value, "ar", { numeric: true });
  });
}

function nextSuggestedValue(list: SectionRow[], type: SectionType): string {
  if (type === "year") return String(new Date().getFullYear());
  const nums = list
    .map((s) => Number(s.value))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (nums.length === 0) return "1";
  return String(Math.max(...nums) + 1);
}

export default function ManageSections() {
  const params = useParams();
  const subjectId = () => params.subject ?? "";

  // Solid 2.0 async memos
  const subject = createMemo(() => getSubject(subjectId()));
  const sections = createMemo(() => listSections(subjectId()));

  const [tab, setTab] = createSignal<SectionType>("season");

  const seasons = createMemo(() =>
    sortByValue((sections() ?? []).filter((s) => s.type === "season")),
  );
  const years = createMemo(() =>
    sortByValue((sections() ?? []).filter((s) => s.type === "year")),
  );
  const activeList = createMemo(() =>
    tab() === "season" ? seasons() : years(),
  );

  // Add / edit sheet state
  const [form, setForm] = createSignal<FormState | null>(null);
  const [editingId, setEditingId] = createSignal<number | null>(null);
  const [busy, setBusy] = createSignal(false);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = createSignal<SectionRow | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const patchForm = (patch: Partial<FormState>) =>
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));

  const openNew = (type: SectionType = tab()) => {
    const existing = type === "season" ? seasons() : years();
    setEditingId(null);
    setForm({
      type,
      value: nextSuggestedValue(existing, type),
      name: "",
    });
  };

  const openEdit = (s: SectionRow) => {
    setEditingId(s.id);
    setForm({ type: s.type, value: s.value, name: s.name });
  };

  const duplicateValueWarning = createMemo(() => {
    const f = form();
    if (!f) return false;
    const trimmed = f.value.trim();
    if (!trimmed) return false;
    const currentId = editingId();
    const list = f.type === "season" ? seasons() : years();
    return list.some((s) => s.id !== currentId && s.value.trim() === trimmed);
  });

  const canSave = createMemo(() => {
    const f = form();
    if (!f || busy()) return false;
    return f.value.trim().length > 0 && f.name.trim().length > 0;
  });

  const save = async () => {
    const f = form();
    if (!f || !canSave()) return;
    const id = editingId();
    const payload: FormState = {
      type: f.type,
      value: f.value.trim(),
      name: f.name.trim(),
    };

    setBusy(true);
    const res =
      id !== null
        ? await updateSection(id, payload)
        : await createSection({ ...payload, subject_id: subjectId() });
    setBusy(false);

    if (!res.ok) return void toast.error(res.error);
    toast.success(id !== null ? "تم تحديث القسم ✓" : "تمت إضافة القسم ✓");
    setTab(payload.type);
    setForm(null);
    void refresh(sections);
  };

  const confirmRemove = async () => {
    const target = deleteTarget();
    if (!target || deleting()) return;
    setDeleting(true);
    const res = await deleteSection(target);
    setDeleting(false);

    if (!res.ok) return void toast.error(res.error);
    toast.success("تم حذف القسم ✓");
    setDeleteTarget(null);
    void refresh(sections);
  };

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* البطاقة الرئيسية الموحدة */}
        <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border p-4 shadow-sm">
          {/* رأس البطاقة + زر الرجوع + زر الإضافة */}
          <div class="mb-3 flex shrink-0 items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2">
              <a
                href="/dashboard/manage"
                aria-label="العودة إلى إدارة المواد"
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 shrink-0 items-center justify-center rounded-xl transition-opacity hover:opacity-80 active:scale-95"
              >
                <ArrowRight class="size-4" />
              </a>
              <div class="min-w-0">
                <p class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                  أقسام المادة
                </p>
                <h1 class="text-ink-light dark:text-ink-dark truncate text-sm font-black">
                  {subject()?.name ?? subjectId()}
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openNew(tab())}
              class="bg-main flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:shadow-md active:scale-[0.97]"
            >
              <Plus class="size-3.5" />
              <span>إضافة قسم</span>
            </button>
          </div>

          {/* تبويب الفصول / السنوات الامتحانية */}
          <div
            role="tablist"
            aria-label="أنواع الأقسام"
            class="bg-chip-light dark:bg-chip-dark mb-3 grid shrink-0 grid-cols-2 gap-1 rounded-2xl p-1"
          >
            <For each={["season", "year"] as const}>
              {(t) => {
                const meta = TYPE_META[t];
                const Icon = meta.icon;
                const active = () => tab() === t;
                const count = () =>
                  t === "season" ? seasons().length : years().length;
                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active()}
                    onClick={() => setTab(t)}
                    class={[
                      "flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98]",
                      active()
                        ? "bg-main text-white shadow-sm"
                        : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5",
                    ]}
                  >
                    <Icon class="size-3.5 shrink-0" />
                    <span class="truncate">{meta.short}</span>
                    <Loading fallback={null}>
                      <span
                        class={[
                          "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                          active()
                            ? "bg-white/20 text-white"
                            : "bg-surface-light dark:bg-surface-dark text-ink-muted-light dark:text-ink-muted-dark",
                        ]}
                      >
                        {count()}
                      </span>
                    </Loading>
                  </button>
                );
              }}
            </For>
          </div>

          {/* القائمة تحت حدود <Errored> و <Loading> (نمط Solid 2.0) */}
          <Errored
            fallback={
              <div class="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center text-sm text-red-500">
                <p>تعذر تحميل أقسام المادة</p>
                <button
                  type="button"
                  onClick={() => void refresh(sections)}
                  class="rounded-full bg-red-500/10 px-3 py-1 text-xs font-bold text-red-600 dark:text-red-400"
                >
                  إعادة المحاولة
                </button>
              </div>
            }
          >
            <Loading
              fallback={
                <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-10 text-sm">
                  <LoaderCircle class="text-main size-6 animate-spin" />
                  <span>جاري التحميل...</span>
                </div>
              }
            >
              <Show
                when={activeList().length > 0}
                fallback={
                  <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
                    <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                      <Inbox class="size-5 opacity-70" />
                    </div>
                    <p class="text-sm font-medium">
                      لا توجد عناصر في {TYPE_META[tab()].label} بعد
                    </p>
                    <button
                      type="button"
                      onClick={() => openNew(tab())}
                      class="bg-main/10 text-main hover:bg-main/20 flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold"
                    >
                      <Plus class="size-3.5" />
                      <span>{TYPE_META[tab()].addLabel}</span>
                    </button>
                  </div>
                }
              >
                <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-1 pl-0.5">
                  <For each={activeList()}>
                    {(s) => (
                      <article class="border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark hover:border-main/40 flex items-center gap-3 rounded-2xl border p-3 transition-colors">
                        <span class="bg-main/10 text-main flex min-w-10 shrink-0 items-center justify-center rounded-xl px-2 py-2 text-xs font-black tabular-nums">
                          {s.value}
                        </span>

                        <p class="text-ink-light dark:text-ink-dark min-w-0 flex-1 truncate text-sm font-bold">
                          {s.name}
                        </p>

                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          aria-label={`تعديل ${s.name}`}
                          class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex h-8 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-bold transition-colors hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300"
                        >
                          <Pencil class="size-3.5" />
                          <span class="hidden sm:inline">تعديل</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          aria-label={`حذف ${s.name}`}
                          title="حذف القسم"
                          class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-600 transition-colors hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-400"
                        >
                          <Trash2 class="size-3.5" />
                        </button>
                      </article>
                    )}
                  </For>
                </div>
              </Show>
            </Loading>
          </Errored>
        </section>
      </div>

      {/* نافذة إضافة / تعديل قسم (Bottom sheet على الجوال، Modal على الحاسوب) */}
      <Show when={form()}>
        {(f) => (
          <div
            class="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label={editingId() !== null ? "تعديل القسم" : "قسم جديد"}
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy()) setForm(null);
            }}
          >
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-md flex-col gap-4 rounded-t-3xl border p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:pb-5">
              <div class="flex items-center justify-between">
                <h2 class="text-ink-light dark:text-ink-dark text-base font-black">
                  {editingId() !== null ? "تعديل القسم" : "قسم جديد"}
                </h2>
                <button
                  type="button"
                  disabled={busy()}
                  onClick={() => setForm(null)}
                  aria-label="إغلاق"
                  class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-8 items-center justify-center rounded-full disabled:opacity-50"
                >
                  <X class="size-4" />
                </button>
              </div>

              <div class="flex flex-col gap-3">
                {/* نوع القسم كأزرار واضحة */}
                <div class="flex flex-col gap-1.5">
                  <span class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                    نوع القسم
                  </span>
                  <div class="bg-chip-light dark:bg-chip-dark grid grid-cols-2 gap-1 rounded-2xl p-1">
                    <For each={["season", "year"] as const}>
                      {(t) => {
                        const meta = TYPE_META[t];
                        const Icon = meta.icon;
                        const active = () => f().type === t;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (editingId() === null && f().type !== t) {
                                const list =
                                  t === "season" ? seasons() : years();
                                patchForm({
                                  type: t,
                                  value: nextSuggestedValue(list, t),
                                });
                              } else {
                                patchForm({ type: t });
                              }
                            }}
                            class={[
                              "flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all",
                              active()
                                ? "bg-main text-white shadow-sm"
                                : "text-ink-soft-light dark:text-ink-soft-dark",
                            ]}
                          >
                            <Icon class="size-3.5" />
                            <span>{meta.short}</span>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </div>

                <div class="flex gap-2.5">
                  <label class="text-ink-soft-light dark:text-ink-soft-dark w-28 shrink-0 text-xs font-bold">
                    الرقم (للترتيب)
                    <input
                      class={[
                        inputCls,
                        "text-center font-mono tabular-nums",
                        {
                          "border-amber-400 focus:border-amber-500":
                            duplicateValueWarning(),
                        },
                      ]}
                      dir="ltr"
                      inputmode="numeric"
                      value={f().value}
                      placeholder={TYPE_META[f().type].valuePlaceholder}
                      onInput={(e) =>
                        patchForm({ value: e.currentTarget.value })
                      }
                    />
                  </label>

                  <label class="text-ink-soft-light dark:text-ink-soft-dark flex-1 text-xs font-bold">
                    الاسم
                    <input
                      class={inputCls}
                      autofocus
                      value={f().name}
                      placeholder={TYPE_META[f().type].namePlaceholder}
                      onInput={(e) =>
                        patchForm({ name: e.currentTarget.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && canSave()) void save();
                      }}
                    />
                  </label>
                </div>

                <Show when={duplicateValueWarning()}>
                  <p class="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                    يوجد قسم آخر بنفس الرقم في هذا التصنيف. يمكنك المتابعة أو
                    تعديل الرقم لضمان ترتيب واضح.
                  </p>
                </Show>
              </div>

              <div class="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={!canSave()}
                  onClick={() => void save()}
                  class="bg-main flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold text-white shadow-sm transition-all disabled:opacity-50"
                >
                  <Show when={busy()}>
                    <LoaderCircle class="size-4 animate-spin" />
                  </Show>
                  <span>
                    {editingId() !== null ? "حفظ التعديلات" : "إضافة القسم"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy()}
                  onClick={() => setForm(null)}
                  class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>

      {/* نافذة تأكيد الحذف */}
      <Show when={deleteTarget()}>
        {(target) => (
          <div
            class="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
            dir="rtl"
            role="alertdialog"
            aria-modal="true"
            aria-label="تأكيد حذف القسم"
            onClick={(e) => {
              if (e.target === e.currentTarget && !deleting()) {
                setDeleteTarget(null);
              }
            }}
          >
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-sm flex-col gap-4 rounded-3xl border p-5 shadow-xl">
              <div class="flex items-start gap-3">
                <span class="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/10 text-red-600 dark:bg-red-500/15 dark:text-red-400">
                  <Trash2 class="size-5" />
                </span>
                <div class="min-w-0 flex-1">
                  <h2 class="text-ink-light dark:text-ink-dark text-sm font-black">
                    حذف قسم «{target().name}»؟
                  </h2>
                  <p class="text-ink-muted-light dark:text-ink-muted-dark mt-1 text-xs leading-relaxed">
                    سيُمنع الحذف تلقائياً إذا كان القسم مرتبطاً بأسئلة أو نصوص
                    أو محاضرات.
                  </p>
                </div>
              </div>

              <div class="flex gap-2">
                <button
                  type="button"
                  disabled={deleting()}
                  onClick={() => void confirmRemove()}
                  class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500 py-2.5 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-50"
                >
                  <Show when={deleting()}>
                    <LoaderCircle class="size-4 animate-spin" />
                  </Show>
                  <span>تأكيد الحذف</span>
                </button>
                <button
                  type="button"
                  disabled={deleting()}
                  onClick={() => setDeleteTarget(null)}
                  class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}