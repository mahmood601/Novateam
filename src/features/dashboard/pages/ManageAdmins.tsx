import {
  createMemo,
  createSignal,
  Errored,
  For,
  isPending,
  refresh,
  Show,
} from "solid-js";
import {
  Clock,
  Inbox,
  LoaderCircle,
  Plus,
  Search,
  Shield,
  UserMinus,
  Users,
  X,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { useUser } from "../../shared/context/user";
import {
  demoteUser,
  grantPerm,
  listStaff,
  revokePerm,
  searchUsersByName,
  type StaffMember,
} from "../../shared/services/grants";
import {
  isGrantActive,
  LEVEL_LABEL,
  LEVEL_SHORT,
  SCOPE_LABEL,
  type Grant,
  type Level,
  type Scope,
} from "../../shared/lib/permissions";
import { listAllSubjects } from "../services/manage";

const inputCls =
  "mt-1.5 w-full rounded-xl border border-line-light bg-base-light px-3 py-2.5 text-sm text-ink-light placeholder:text-ink-muted-light focus:border-main focus:outline-none dark:border-line-dark dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-muted-dark";

type Form = {
  userId: string;
  userName: string;
  scope: Scope;
  subject: string; // "" = all subjects
  level: Level;
  expires: string; // yyyy-mm-dd or ""
};

type RoleFilter = "all" | "super" | "admin" | "empty";

type ConfirmState =
  | { kind: "revoke"; grant: Grant; label: string; memberName: string }
  | { kind: "demote"; member: StaffMember };

const EMPTY: Form = {
  userId: "",
  userName: "",
  scope: "quiz",
  subject: "",
  level: "contribute",
  expires: "",
};

const ALL_SCOPES: Scope[] = ["quiz", "lecture", "subjects", "admins"];
const ALL_LEVELS: Level[] = ["contribute", "publish", "manage"];

const SCOPE_CHIP_CLASS: Record<Scope, string> = {
  quiz: "bg-main/10 text-main",
  lecture:
    "bg-fuchsia-500/10 text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300",
  subjects:
    "bg-teal-500/10 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300",
  admins:
    "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
};

export default function ManageAdmins() {
  const { user, can, canAny } = useUser();
  const me = () => user()?.id ?? "";
  const isSuper = () => user()?.role === "super-admin";
  const canDelegate = () => isSuper() || can("admins", null, "manage");

  const staff = createMemo(listStaff);
  const subjects = createMemo(listAllSubjects);

  const subjectName = (id: string | null) =>
    id === null
      ? "كل المواد"
      : (subjects()?.find((s) => s.id === id)?.name ?? id);

  // List search & filter
  const [staffQuery, setStaffQuery] = createSignal("");
  const [roleFilter, setRoleFilter] = createSignal<RoleFilter>("all");

  const visibleStaff = () => {
    const q = staffQuery().trim().toLowerCase();
    const rf = roleFilter();
    return (staff() ?? []).filter((m) => {
      if (rf === "super" && m.role !== "super-admin") return false;
      if (rf === "admin" && m.role !== "admin") return false;
      if (rf === "empty" && !(m.role === "admin" && m.grants.length === 0)) {
        return false;
      }
      if (q) {
        const name = (m.name || "").toLowerCase();
        if (!name.includes(q)) return false;
      }
      return true;
    });
  };

  // Grant form sheet state
  const [form, setForm] = createSignal<Form | null>(null);
  const [busy, setBusy] = createSignal(false);

  // Confirm modal state (revoke grant or demote user)
  const [confirmState, setConfirmState] = createSignal<ConfirmState | null>(
    null,
  );
  const [confirmBusy, setConfirmBusy] = createSignal(false);

  // ── user search inside grant sheet (debounced) ─────────────────
  const [searchInput, setSearchInput] = createSignal("");
  const [query, setQuery] = createSignal("");
  let timer: number | undefined;
  const onSearch = (v: string) => {
    setSearchInput(v);
    window.clearTimeout(timer);
    timer = window.setTimeout(() => setQuery(v.trim()), 300);
  };
  const hits = createMemo(() =>
    query().length >= 2 ? searchUsersByName(query()) : Promise.resolve([]),
  );

  // ── what the form may offer (server re-checks everything) ──────
  const fixedLevel = (s: Scope): Level | null =>
    s === "subjects" || s === "admins" ? "manage" : null;

  const scopeOptions = () =>
    ALL_SCOPES.filter((s) =>
      s === "admins" ? isSuper() : isSuper() || canAny(s),
    );
  const levelOptions = (f: Form) =>
    ALL_LEVELS.filter((l) => isSuper() || can(f.scope, f.subject || null, l));

  const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));

  const openFor = (m?: StaffMember) => {
    setSearchInput("");
    setQuery("");
    setForm({
      ...EMPTY,
      userId: m?.id ?? "",
      userName: m?.name ?? "",
      scope: scopeOptions()[0] ?? "quiz",
    });
  };

  const submit = async () => {
    const f = form();
    if (!f || busy()) return;
    if (!f.userId) {
      toast.error("اختر المستخدم أولاً");
      return;
    }
    setBusy(true);
    const res = await grantPerm({
      userId: f.userId,
      scope: f.scope,
      subject: f.scope === "admins" ? null : f.subject || null,
      level: fixedLevel(f.scope) ?? f.level,
      expires: f.expires ? new Date(`${f.expires}T23:59:59`).toISOString() : null,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("تم منح الصلاحية ✓");
    setForm(null);
    refresh(staff);
  };

  const runConfirm = async () => {
    const c = confirmState();
    if (!c || confirmBusy()) return;
    setConfirmBusy(true);
    if (c.kind === "revoke") {
      const res = await revokePerm(c.grant.id);
      setConfirmBusy(false);
      if (!res.ok) return void toast.error(res.error);
      toast.success("تم سحب الصلاحية ✓");
    } else {
      const res = await demoteUser(c.member.id);
      setConfirmBusy(false);
      if (!res.ok) return void toast.error(res.error);
      toast.success("تم التخفيض إلى طالب ✓");
    }
    setConfirmState(null);
    refresh(staff);
  };

  // ── which buttons to show (the RPCs enforce the same rules) ────
  const canRevoke = (g: Grant, m: StaffMember) =>
    g.user_id === me() ||
    (m.role !== "super-admin" &&
      (isSuper() || (can("admins", null, "manage") && g.granted_by === me())));
  const canDemote = (m: StaffMember) =>
    m.role === "admin" &&
    m.id !== me() &&
    (isSuper() ||
      (can("admins", null, "manage") &&
        m.grants.length > 0 &&
        m.grants.every((g) => g.granted_by === me())));
  const canGrantTo = (m: StaffMember) =>
    m.id !== me() && m.role !== "super-admin" && canDelegate();

  const chipText = (g: Grant) =>
    [
      SCOPE_LABEL[g.scope],
      g.scope === "admins" ? null : subjectName(g.subject_id),
      g.scope === "quiz" || g.scope === "lecture" ? LEVEL_SHORT[g.level] : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* البطاقة الرئيسية الموحدة */}
        <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border p-4 shadow-sm">
          {/* رأس البطاقة + زر منح صلاحية */}
          <div class="mb-3 flex shrink-0 items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2">
              <Users class="text-main size-4 shrink-0" />
              <h1 class="text-ink-light dark:text-ink-dark truncate text-sm font-black">
                إدارة المشرفين
              </h1>
              <Show
                when={!isPending(() => staff()) && (staff()?.length ?? 0) > 0}
              >
                <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
                  {visibleStaff().length}
                  <Show
                    when={staffQuery().trim() || roleFilter() !== "all"}
                  >
                    <span> / {staff()?.length ?? 0}</span>
                  </Show>
                </span>
              </Show>
            </div>

            <Show when={canDelegate()}>
              <button
                type="button"
                onClick={() => openFor()}
                class="flex shrink-0 items-center gap-1 rounded-xl bg-main px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:shadow-md active:scale-[0.97]"
              >
                <Plus class="size-3.5" />
                <span>منح صلاحية</span>
              </button>
            </Show>
          </div>

          {/* شريط البحث + فلاتر الدور */}
          <Show
            when={!isPending(() => staff()) && (staff()?.length ?? 0) > 0}
          >
            <div class="mb-3 flex shrink-0 flex-col gap-2">
              <div class="relative">
                <Search class="text-ink-muted-light dark:text-ink-muted-dark pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2" />
                <input
                  type="search"
                  value={staffQuery()}
                  onInput={(e) => setStaffQuery(e.currentTarget.value)}
                  placeholder="ابحث عن مشرف بالاسم..."
                  aria-label="ابحث عن مشرف"
                  class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark text-ink-light dark:text-ink-dark placeholder:text-ink-muted-light dark:placeholder:text-ink-muted-dark w-full rounded-xl border py-2 pr-9 pl-8 text-xs font-medium transition-colors focus:border-main focus:outline-none"
                />
                <Show when={staffQuery().length > 0}>
                  <button
                    type="button"
                    onClick={() => setStaffQuery("")}
                    aria-label="مسح البحث"
                    class="text-ink-muted-light dark:text-ink-muted-dark hover:text-ink-light dark:hover:text-ink-dark absolute top-1/2 left-2.5 -translate-y-1/2 rounded-full p-0.5"
                  >
                    <X class="size-3.5" />
                  </button>
                </Show>
              </div>

              <div class="flex flex-wrap items-center gap-1.5">
                <For
                  each={[
                    { id: "all", label: "الكل" },
                    { id: "super", label: "سوبر أدمن" },
                    { id: "admin", label: "أدمن" },
                    { id: "empty", label: "بلا صلاحيات" },
                  ] as const}
                >
                  {(f) => {
                    const active = () => roleFilter() === f.id;
                    return (
                      <button
                        type="button"
                        onClick={() => setRoleFilter(f.id)}
                        class={`rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                          active()
                            ? "bg-main/15 text-main ring-1 ring-main/30"
                            : "bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark hover:opacity-80"
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>

          {/* قائمة المشرفين */}
          <Show
            when={!isPending(() => staff())}
            fallback={
              <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-10 text-sm">
                <LoaderCircle class="size-6 animate-spin text-main" />
                <span>جاري التحميل...</span>
              </div>
            }
          >
            <Errored
              fallback={
                <div class="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center text-sm text-red-500">
                  <p>تعذر تحميل قائمة المشرفين</p>
                  <button
                    type="button"
                    onClick={() => refresh(staff)}
                    class="rounded-full bg-red-500/10 px-3 py-1 text-xs font-bold text-red-600 dark:text-red-400"
                  >
                    إعادة المحاولة
                  </button>
                </div>
              }
            >
              <Show
                when={(staff()?.length ?? 0) > 0}
                fallback={
                  <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
                    <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                      <Inbox class="size-5 opacity-70" />
                    </div>
                    <p class="text-sm font-medium">لا يوجد مشرفون بعد</p>
                  </div>
                }
              >
                <Show
                  when={visibleStaff().length > 0}
                  fallback={
                    <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-1 flex-col items-center justify-center gap-2.5 py-8 text-center">
                      <Search class="size-5 opacity-60" />
                      <p class="text-xs font-medium">
                        لا يوجد مشرفون مطابقون للتصفية الحالية
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setStaffQuery("");
                          setRoleFilter("all");
                        }}
                        class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-full px-3 py-1 text-[11px] font-bold hover:opacity-80"
                      >
                        إعادة ضبط الفلاتر
                      </button>
                    </div>
                  }
                >
                  <div class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-1 pl-0.5">
                    <For each={visibleStaff()}>
                      {(m) => {
                        const showFooter = () => canGrantTo(m) || canDemote(m);
                        return (
                          <article class="border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark flex flex-col gap-2.5 rounded-2xl border p-3.5 transition-colors hover:border-main/40">
                            {/* رأس البطاقة: الصورة الرمزية + الاسم + الدور */}
                            <div class="flex items-center gap-3">
                              <span
                                class={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-sm font-black text-white shadow-sm ${
                                  m.role === "super-admin"
                                    ? "from-fuchsia-400 to-purple-500"
                                    : "bg-main"
                                }`}
                              >
                                {(m.name || "؟").trim().charAt(0)}
                              </span>
                              <div class="min-w-0 flex-1">
                                <p class="text-ink-light dark:text-ink-dark flex items-center gap-1.5 truncate text-sm font-bold">
                                  <span class="truncate">
                                    {m.name || "بدون اسم"}
                                  </span>
                                  <Show when={m.id === me()}>
                                    <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold">
                                      أنت
                                    </span>
                                  </Show>
                                </p>
                                <Show when={m.role === "super-admin"}>
                                  <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-[11px]">
                                    صلاحيات كاملة — تُدار من قاعدة البيانات
                                  </p>
                                </Show>
                              </div>
                              <span
                                class={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                                  m.role === "super-admin"
                                    ? "bg-fuchsia-500/10 text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300"
                                    : "bg-main/10 text-main"
                                }`}
                              >
                                <Shield class="size-3" />
                                <span>
                                  {m.role === "super-admin"
                                    ? "سوبر أدمن"
                                    : "أدمن"}
                                </span>
                              </span>
                            </div>

                            {/* شارات الصلاحيات */}
                            <Show when={m.role === "admin"}>
                              <div class="flex flex-wrap gap-1.5">
                                <Show
                                  when={m.grants.length > 0}
                                  fallback={
                                    <span class="rounded-lg bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                                      بلا صلاحيات — لا يستطيع تنفيذ أي إجراء
                                    </span>
                                  }
                                >
                                  <For each={m.grants}>
                                    {(g) => {
                                      const active = () => isGrantActive(g);
                                      return (
                                        <span
                                          class={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                                            active()
                                              ? SCOPE_CHIP_CLASS[g.scope]
                                              : "bg-red-500/10 text-red-500 line-through dark:bg-red-500/15 dark:text-red-400"
                                          }`}
                                        >
                                          <span>{chipText(g)}</span>
                                          <Show when={g.expires_at}>
                                            <span class="inline-flex items-center gap-0.5 font-normal opacity-80">
                                              <Clock class="size-2.5" />
                                              {new Date(
                                                g.expires_at!,
                                              ).toLocaleDateString("ar")}
                                            </span>
                                          </Show>
                                          <Show when={canRevoke(g, m)}>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setConfirmState({
                                                  kind: "revoke",
                                                  grant: g,
                                                  label: chipText(g),
                                                  memberName:
                                                    m.name || "بدون اسم",
                                                })
                                              }
                                              class="mr-0.5 rounded-full p-0.5 opacity-70 transition-opacity hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
                                              aria-label={`سحب صلاحية ${chipText(g)}`}
                                              title="سحب الصلاحية"
                                            >
                                              <X class="size-3" />
                                            </button>
                                          </Show>
                                        </span>
                                      );
                                    }}
                                  </For>
                                </Show>
                              </div>
                            </Show>

                            {/* شريط الإجراءات (يظهر فقط عند وجود صلاحية إجراء) */}
                            <Show when={showFooter()}>
                              <div class="border-line-light dark:border-line-dark flex items-center gap-2 border-t pt-2.5">
                                <Show when={canGrantTo(m)}>
                                  <button
                                    type="button"
                                    onClick={() => openFor(m)}
                                    class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-main/10 px-3 py-1.5 text-xs font-bold text-main transition-colors hover:bg-main/20"
                                  >
                                    <Plus class="size-3.5" />
                                    <span>منح صلاحية</span>
                                  </button>
                                </Show>
                                <Show when={canDemote(m)}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmState({
                                        kind: "demote",
                                        member: m,
                                      })
                                    }
                                    class="flex items-center justify-center gap-1.5 rounded-xl bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-600 transition-colors hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-400"
                                  >
                                    <UserMinus class="size-3.5" />
                                    <span>تخفيض لطالب</span>
                                  </button>
                                </Show>
                              </div>
                            </Show>
                          </article>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </Show>
            </Errored>
          </Show>
        </section>
      </div>

      {/* نافذة منح صلاحية (Bottom Sheet على الجوال / Modal على الحاسوب) */}
      <Show when={form()}>
        {(f) => (
          <div
            class="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label="منح صلاحية"
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy()) setForm(null);
            }}
          >
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex max-h-[85dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-3xl border p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:pb-5">
              <div class="flex items-center justify-between">
                <h2 class="text-ink-light dark:text-ink-dark text-base font-black">
                  منح صلاحية جديدة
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

              {/* اختيار المستخدم */}
              <Show
                when={f().userId}
                fallback={
                  <div class="flex flex-col gap-2">
                    <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                      المستخدم
                      <input
                        class={inputCls}
                        autofocus
                        value={searchInput()}
                        placeholder="ابحث بالاسم (حرفان على الأقل)"
                        onInput={(e) => onSearch(e.currentTarget.value)}
                      />
                    </label>
                    <Show
                      when={!isPending(() => hits())}
                      fallback={
                        <div class="text-ink-muted-light flex items-center justify-center gap-1.5 py-2 text-xs">
                          <LoaderCircle class="size-3.5 animate-spin text-main" />
                          <span>جاري البحث...</span>
                        </div>
                      }
                    >
                      <Show
                        when={(hits() ?? []).length > 0}
                        fallback={
                          <Show when={query().length >= 2}>
                            <p class="text-ink-muted-light dark:text-ink-muted-dark py-1 text-center text-xs">
                              لا يوجد مستخدم بهذا الاسم
                            </p>
                          </Show>
                        }
                      >
                        <div class="border-line-light dark:border-line-dark flex max-h-40 flex-col gap-1.5 overflow-y-auto rounded-2xl border p-1.5">
                          <For each={hits() ?? []}>
                            {(h) => (
                              <button
                                type="button"
                                onClick={() =>
                                  patch({ userId: h.id, userName: h.name })
                                }
                                class="bg-base-light dark:bg-base-dark flex items-center justify-between rounded-xl px-3 py-2 text-right text-sm transition-colors hover:bg-main/5 dark:hover:bg-main/10"
                              >
                                <span class="text-ink-light dark:text-ink-dark font-bold">
                                  {h.name}
                                </span>
                                <span class="bg-chip-light dark:bg-chip-dark text-ink-muted-light dark:text-ink-muted-dark rounded-full px-2 py-0.5 text-[10px] font-bold">
                                  {h.role === "student" ? "طالب" : "أدمن"}
                                </span>
                              </button>
                            )}
                          </For>
                        </div>
                      </Show>
                    </Show>
                  </div>
                }
              >
                <div class="flex items-center justify-between rounded-2xl border border-main/25 bg-main/10 px-3 py-2.5 text-sm">
                  <span class="font-bold text-main">
                    {f().userName || "مستخدم محدد"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      setQuery("");
                      patch({ userId: "", userName: "" });
                    }}
                    class="text-ink-muted-light dark:text-ink-muted-dark rounded-lg px-2 py-0.5 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    تغيير
                  </button>
                </div>
              </Show>

              {/* نوع الصلاحية والمادة */}
              <div class="grid grid-cols-2 gap-2.5">
                <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                  النوع
                  <select
                    class={inputCls}
                    value={f().scope}
                    onChange={(e) =>
                      patch({
                        scope: e.currentTarget.value as Scope,
                        level: "contribute",
                      })
                    }
                  >
                    <For each={scopeOptions()}>
                      {(s) => <option value={s}>{SCOPE_LABEL[s]}</option>}
                    </For>
                  </select>
                </label>

                <Show when={f().scope !== "admins"}>
                  <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                    المادة
                    <select
                      class={inputCls}
                      value={f().subject}
                      onChange={(e) =>
                        patch({ subject: e.currentTarget.value })
                      }
                    >
                      <Show
                        when={
                          isSuper() || can(f().scope, null, "contribute")
                        }
                      >
                        <option value="">كل المواد</option>
                      </Show>
                      <For each={subjects() ?? []}>
                        {(s) => <option value={s.id}>{s.name}</option>}
                      </For>
                    </select>
                  </label>
                </Show>
              </div>

              {/* المستوى */}
              <Show when={!fixedLevel(f().scope)}>
                <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                  المستوى
                  <select
                    class={inputCls}
                    value={f().level}
                    onChange={(e) =>
                      patch({ level: e.currentTarget.value as Level })
                    }
                  >
                    <For each={levelOptions(f())}>
                      {(l) => <option value={l}>{LEVEL_LABEL[l]}</option>}
                    </For>
                  </select>
                </label>
              </Show>

              {/* تاريخ الانتهاء */}
              <label class="text-ink-soft-light dark:text-ink-soft-dark text-xs font-bold">
                ينتهي في (اختياري — مفيد للمتطوعين الخارجيين)
                <input
                  type="date"
                  class={inputCls}
                  value={f().expires}
                  onInput={(e) => patch({ expires: e.currentTarget.value })}
                />
              </label>

              <div class="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={submit}
                  disabled={busy() || !f().userId}
                  class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-main py-2.5 text-sm font-bold text-white shadow-sm transition-all disabled:opacity-50"
                >
                  <Show when={busy()}>
                    <LoaderCircle class="size-4 animate-spin" />
                  </Show>
                  <span>منح الصلاحية</span>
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

      {/* نافذة تأكيد سحب الصلاحية أو تخفيض المستخدم */}
      <Show when={confirmState()}>
        {(c) => (
          <div
            class="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
            dir="rtl"
            role="alertdialog"
            aria-modal="true"
            aria-label="تأكيد الإجراء"
            onClick={(e) => {
              if (e.target === e.currentTarget && !confirmBusy()) {
                setConfirmState(null);
              }
            }}
          >
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex w-full max-w-sm flex-col gap-4 rounded-3xl border p-5 shadow-xl">
              <div class="flex items-start gap-3">
                <span class="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/10 text-red-600 dark:bg-red-500/15 dark:text-red-400">
                  <UserMinus class="size-5" />
                </span>
                <div class="min-w-0 flex-1">
                  <h2 class="text-ink-light dark:text-ink-dark text-sm font-black">
                    {c().kind === "revoke"
                      ? `سحب صلاحية من «${c().memberName}»؟`
                      : `تخفيض «${c().member.name || "بدون اسم"}» إلى طالب؟`}
                  </h2>
                  <p class="text-ink-muted-light dark:text-ink-muted-dark mt-1 text-xs leading-relaxed">
                    {c().kind === "revoke"
                      ? c().label
                      : "ستُسحب جميع صلاحيات هذا المشرف فوراً ويمكن إعادة منحه لاحقاً."}
                  </p>
                </div>
              </div>

              <div class="flex gap-2">
                <button
                  type="button"
                  disabled={confirmBusy()}
                  onClick={runConfirm}
                  class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500 py-2.5 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-50"
                >
                  <Show when={confirmBusy()}>
                    <LoaderCircle class="size-4 animate-spin" />
                  </Show>
                  <span>
                    {c().kind === "revoke" ? "تأكيد السحب" : "تأكيد التخفيض"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={confirmBusy()}
                  onClick={() => setConfirmState(null)}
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