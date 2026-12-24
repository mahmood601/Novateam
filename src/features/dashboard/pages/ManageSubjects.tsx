import {
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  refresh,
  Show,
} from "solid-js";
import {
  Inbox,
  Layers,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { useUser } from "../../shared/context/user";
import {
  createSubject,
  deleteSubject,
  listSubjects,
  SUBJECT_ID_RE,
  updateSubject,
  type SubjectRow,
} from "../services/manage";

const YEARS = [
  { id: "second", name: "الثانية" },
  { id: "third", name: "الثالثة" },
  { id: "fourth", name: "الرابعة" },
  { id: "fifth", name: "الخامسة" },
] as const;

type SemesterFilter = "all" | "first" | "second";

const SEMESTER_FILTERS: { id: SemesterFilter; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "first", label: "الفصل الأول" },
  { id: "second", label: "الفصل الثاني" },
];

const DASHBOARD_YEAR_KEY = "dashboard_year";

function readInitialYear(userYear?: string | null): string {
  try {
    const saved = localStorage.getItem(DASHBOARD_YEAR_KEY);
    if (saved && YEARS.some((y) => y.id === saved)) return saved;
  } catch {
    /* storage blocked */
  }
  if (userYear && YEARS.some((y) => y.id === userYear)) return userYear;
  try {
    const fallback = localStorage.getItem("year");
    if (fallback && YEARS.some((y) => y.id === fallback)) return fallback;
  } catch {
    /* storage blocked */
  }
  return "second";
}

function semesterLabel(semester: SubjectRow["semester"]): string {
  if (semester === "first") return "فصل أول";
  if (semester === "second") return "فصل ثاني";
  return "بدون فصل";
}

const EMPTY: SubjectRow = {
  id: "",
  name: "",
  year_key: "second",
  semester: null,
};

const inputCls =
  "mt-1.5 w-full rounded-xl border border-line-light bg-base-light px-3 py-2.5 text-sm text-ink-light placeholder:text-ink-muted-light focus:border-main focus:outline-none disabled:opacity-60 dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark dark:focus:border-main";

function SubjectAvatar(props: { id: string; name: string }) {
  const [imgFailed, setImgFailed] = createSignal(false);

  return (
    <span class="bg-main flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-sm font-black text-white shadow-sm">
      <Show
        when={!imgFailed()}
        fallback={<span>{props.name.trim().charAt(0) || "؟"}</span>}
      >
        <img
          src={`/subjectsIcons/${props.id}.webp`}
          alt=""
          class="size-full object-cover"
          onError={() => setImgFailed(true)}
        />
      </Show>
    </span>
  );
}

export default function ManageSubjects() {
  const { user, can } = useUser();
  const [yearKey, setYearKey] = createSignal(readInitialYear(user()?.year));
  const [semesterFilter, setSemesterFilter] =
    createSignal<SemesterFilter>("all");
  const [query, setQuery] = createSignal("");

  // Solid 2.0 async memo — integrates with <Loading>, <Errored>, and refresh()
  const subjects = createMemo(() => listSubjects(yearKey()));

  // Creating / deleting a subject needs an ALL-subjects grant; editing a
  // subject or its sections works with a grant on just that subject.
  const canCreate = () => can("subjects", null, "manage");
  const accessible = createMemo(() =>
    (subjects() ?? []).filter((s) => can("subjects", s.id, "manage")),
  );
  const hasSemesters = createMemo(() =>
    accessible().some((s) => s.semester !== null),
  );
  const visible = createMemo(() => {
    const sem = semesterFilter();
    const q = query().trim().toLowerCase();
    return accessible().filter((s) => {
      if (sem !== "all" && s.semester !== sem) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
    });
  });

  // Add / edit sheet state
  const [form, setForm] = createSignal<SubjectRow | null>(null);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = createSignal<SubjectRow | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const selectYear = (id: string) => {
    setYearKey(id);
    setSemesterFilter("all");
    setQuery("");
    try {
      localStorage.setItem(DASHBOARD_YEAR_KEY, id);
    } catch {
      /* storage blocked */
    }
  };

  const openNew = () => {
    setEditingId(null);
    setForm({
      ...EMPTY,
      year_key: yearKey(),
      semester: semesterFilter() === "all" ? null : semesterFilter(),
    });
  };

  const openEdit = (s: SubjectRow) => {
    setEditingId(s.id);
    setForm({ ...s });
  };

  const patchForm = (patch: Partial<SubjectRow>) =>
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));

  const idError = createMemo(() => {
    const f = form();
    if (!f || editingId() !== null) return null;
    const raw = f.id.trim();
    if (!raw) return null;
    return SUBJECT_ID_RE.test(raw)
      ? null
      : "استخدم أحرفاً إنجليزية صغيرة وأرقاماً وشرطات فقط (مثل anatomy-2)";
  });

  const canSave = createMemo(() => {
    const f = form();
    if (!f || busy()) return false;
    if (!f.name.trim()) return false;
    if (editingId() === null) {
      const id = f.id.trim();
      if (!id || !SUBJECT_ID_RE.test(id)) return false;
    }
    return true;
  });

  const save = async () => {
    const f = form();
    if (!f || !canSave()) return;
    const isEdit = editingId() !== null;
    const cleaned: SubjectRow = {
      ...f,
      id: f.id.trim(),
      name: f.name.trim(),
    };

    setBusy(true);
    const res = isEdit
      ? await updateSubject(cleaned.id, cleaned)
      : await createSubject(cleaned);
    setBusy(false);

    if (!res.ok) return void toast.error(res.error);
    toast.success(isEdit ? "تم تحديث المادة ✓" : "تمت إضافة المادة ✓");
    setForm(null);
    void refresh(subjects);
  };

  const confirmRemove = async () => {
    const target = deleteTarget();
    if (!target || deleting()) return;
    setDeleting(true);
    const res = await deleteSubject(target.id);
    setDeleting(false);

    if (!res.ok) return void toast.error(res.error);
    toast.success("تم حذف المادة ✓");
    setDeleteTarget(null);
    void refresh(subjects);
  };

  const isFiltered = () =>
    query().trim().length > 0 || semesterFilter() !== "all";

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* البطاقة الرئيسية الموحدة */}
        <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border p-4 shadow-sm">
          {/* رأس البطاقة + زر الإضافة */}
          <div class="mb-3 flex shrink-0 items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2">
              <Wrench class="text-main size-4 shrink-0" />
              <h1 class="text-ink-light dark:text-ink-dark truncate text-sm font-black">
                إدارة المواد
              </h1>
              <Loading fallback={null}>
                <Show when={accessible().length > 0}>
                  <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
                    {visible().length}
                    <Show when={isFiltered()}>
                      <span> / {accessible().length}</span>
                    </Show>
                  </span>
                </Show>
              </Loading>
            </div>

            <Show when={canCreate()}>
              <button
                type="button"
                onClick={openNew}
                class="bg-main flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:shadow-md active:scale-[0.97]"
              >
                <Plus class="size-3.5" />
                <span>إضافة مادة</span>
              </button>
            </Show>
          </div>

          {/* مبدّل السنة المدمج */}
          <div
            role="tablist"
            aria-label="السنة الدراسية"
            class="bg-chip-light dark:bg-chip-dark mb-3 grid shrink-0 grid-cols-4 gap-1 rounded-2xl p-1"
          >
            <For each={YEARS}>
              {(y) => {
                const active = () => yearKey() === y.id;
                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active()}
                    onClick={() => selectYear(y.id)}
                    class={[
                      "rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98]",
                      active()
                        ? "bg-main text-white shadow-sm"
                        : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5",
                    ]}
                  >
                    {y.name}
                  </button>
                );
              }}
            </For>
          </div>

          {/* المحتوى Async تحت <Errored> و <Loading> (نمط Solid 2.0) */}
          <Errored
            fallback={
              <div class="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center text-sm text-red-500">
                <p>تعذر تحميل قائمة المواد</p>
                <button
                  type="button"
                  onClick={() => void refresh(subjects)}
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
              {/* شريط البحث + فلتر الفصل */}
              <Show
                when={
                  accessible().length > 4 ||
                  hasSemesters() ||
                  query().trim().length > 0
                }
              >
                <div class="mb-3 flex shrink-0 flex-col gap-2">
                  <Show
                    when={accessible().length > 4 || query().trim().length > 0}
                  >
                    <div class="relative">
                      <Search class="text-ink-muted-light dark:text-ink-muted-dark pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2" />
                      <input
                        type="search"
                        value={query()}
                        onInput={(e) => setQuery(e.currentTarget.value)}
                        placeholder="ابحث بالاسم أو المعرّف..."
                        aria-label="ابحث عن مادة"
                        class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark placeholder:text-ink-muted-light dark:placeholder:text-ink-muted-dark focus:border-main w-full rounded-xl border py-2 pr-9 pl-8 text-xs font-medium transition-colors focus:outline-none"
                      />
                      <Show when={query().length > 0}>
                        <button
                          type="button"
                          onClick={() => setQuery("")}
                          aria-label="مسح البحث"
                          class="text-ink-muted-light dark:text-ink-muted-dark hover:text-ink-light dark:hover:text-ink-dark absolute top-1/2 left-2.5 -translate-y-1/2 rounded-full p-0.5"
                        >
                          <X class="size-3.5" />
                        </button>
                      </Show>
                    </div>
                  </Show>

                  <Show when={hasSemesters()}>
                    <div class="flex items-center gap-1.5">
                      <For each={SEMESTER_FILTERS}>
                        {(item) => {
                          const active = () => semesterFilter() === item.id;
                          return (
                            <button
                              type="button"
                              onClick={() => setSemesterFilter(item.id)}
                              class={[
                                "rounded-full px-3 py-1 text-[11px] font-bold transition-all",
                                active()
                                  ? "bg-main/15 text-main ring-main/30 ring-1"
                                  : "bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark hover:opacity-80",
                              ]}
                            >
                              {item.label}
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </div>
              </Show>

              {/* قائمة المواد */}
              <Show
                when={accessible().length > 0}
                fallback={
                  <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
                    <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                      <Inbox class="size-5 opacity-70" />
                    </div>
                    <p class="text-sm font-medium">لا توجد مواد لهذه السنة</p>
                    <Show when={canCreate()}>
                      <button
                        type="button"
                        onClick={openNew}
                        class="bg-main/10 text-main hover:bg-main/20 flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold"
                      >
                        <Plus class="size-3.5" />
                        <span>أضف أول مادة</span>
                      </button>
                    </Show>
                  </div>
                }
              >
                <Show
                  when={visible().length > 0}
                  fallback={
                    <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-8 text-center">
                      <Search class="size-5 opacity-60" />
                      <p class="text-xs font-medium">
                        لا توجد مواد مطابقة للتصفية الحالية
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          setSemesterFilter("all");
                        }}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-full px-3 py-1 text-[11px] font-bold hover:opacity-80"
                      >
                        إعادة ضبط الفلاتر
                      </button>
                    </div>
                  }
                >
                  <div class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-1 pl-0.5">
                    <For each={visible()}>
                      {(s) => (
                        <article class="border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark hover:border-main/40 flex flex-col gap-2.5 rounded-2xl border p-3 transition-colors">
                          {/* معلومات المادة */}
                          <div class="flex items-center gap-3">
                            <SubjectAvatar id={s.id} name={s.name} />
                            <div class="min-w-0 flex-1">
                              <div class="flex items-center gap-2">
                                <p class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                                  {s.name}
                                </p>
                                <span
                                  class={[
                                    "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                                    s.semester === "first"
                                      ? "bg-main/10 text-main"
                                      : s.semester === "second"
                                        ? "bg-fuchsia-500/10 text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300"
                                        : "bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark",
                                  ]}
                                >
                                  {semesterLabel(s.semester)}
                                </span>
                              </div>
                              <p
                                class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 truncate font-mono text-[11px]"
                                dir="ltr"
                              >
                                {s.id}
                              </p>
                            </div>
                          </div>

                          {/* شريط الإجراءات */}
                          <div class="border-line-light dark:border-line-dark flex items-center gap-2 border-t pt-2.5">
                            <a
                              href={`/dashboard/manage/${s.id}`}
                              class="bg-main/10 text-main hover:bg-main/20 flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors"
                            >
                              <Layers class="size-3.5" />
                              <span>الأقسام</span>
                            </a>

                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300"
                            >
                              <Pencil class="size-3.5" />
                              <span>تعديل</span>
                            </button>

                            <Show when={canCreate()}>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(s)}
                                aria-label={`حذف ${s.name}`}
                                title="حذف المادة"
                                class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-600 transition-colors hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-400"
                              >
                                <Trash2 class="size-3.5" />
                              </button>
                            </Show>
                          </div>
                        </article>
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </Loading>
          </Errored>
        </section>
      </div>

      {/* نافذة إضافة / تعديل مادة (Bottom sheet على الجوال، Modal على الحاسوب) */}
      <Show when={form()}>
        {(f) => (
          <div
            class="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label={editingId() !== null ? "تعديل المادة" : "مادة جديدة"}
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy()) setForm(null);
            }}
          >
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-md flex-col gap-4 rounded-t-3xl border p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:pb-5">
              <div class="flex items-center justify-between">
                <h2 class="text-ink-light dark:text-ink-dark text-base font-black">
                  {editingId() !== null ? "تعديل المادة" : "مادة جديدة"}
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
                <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                  اسم المادة
                  <input
                    class={inputCls}
                    autofocus
                    value={f().name}
                    onInput={(e) => patchForm({ name: e.currentTarget.value })}
                    placeholder="مثال: علم التشريح 2"
                  />
                </label>

                <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                  المعرّف (إنجليزي، لا يمكن تغييره لاحقاً)
                  <input
                    class={[
                      inputCls,
                      "font-mono",
                      { "border-red-400 focus:border-red-500": !!idError() },
                    ]}
                    dir="ltr"
                    disabled={editingId() !== null}
                    value={f().id}
                    onInput={(e) =>
                      patchForm({ id: e.currentTarget.value.toLowerCase() })
                    }
                    placeholder="e.g. anatomy-2"
                  />
                  <Show when={idError()}>
                    {(err) => (
                      <p class="mt-1 text-[11px] font-medium text-red-500">
                        {err()}
                      </p>
                    )}
                  </Show>
                </label>

                <div class="grid grid-cols-2 gap-2.5">
                  <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                    السنة
                    <select
                      class={inputCls}
                      value={f().year_key}
                      onChange={(e) =>
                        patchForm({ year_key: e.currentTarget.value })
                      }
                    >
                      <For each={YEARS}>
                        {(y) => <option value={y.id}>{y.name}</option>}
                      </For>
                    </select>
                  </label>

                  <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                    الفصل
                    <select
                      class={inputCls}
                      value={f().semester ?? ""}
                      onChange={(e) =>
                        patchForm({
                          semester: (e.currentTarget.value ||
                            null) as SubjectRow["semester"],
                        })
                      }
                    >
                      <option value="">غير محدد</option>
                      <option value="first">الأول</option>
                      <option value="second">الثاني</option>
                    </select>
                  </label>
                </div>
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
                    {editingId() !== null ? "حفظ التعديلات" : "إضافة المادة"}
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
            aria-label="تأكيد حذف المادة"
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
                    حذف مادة «{target().name}»؟
                  </h2>
                  <p class="text-ink-muted-light dark:text-ink-muted-dark mt-1 text-xs leading-relaxed">
                    سيُمنع الحذف تلقائياً إذا كانت المادة تحتوي على أسئلة أو نصوص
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