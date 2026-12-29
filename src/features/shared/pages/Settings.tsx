import { createSignal, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  ChevronLeft,
  ChevronRight,
  Database,
  Eye,
  EyeOff,
  FileLock2,
  LayoutGrid,
  LifeBuoy,
  Palette,
  PartyPopper,
  RotateCcw,
  Settings as SettingsIcon,
  Sparkles,
  Type,
  Upload,
} from "@lucide/solid";
import { toast } from "solid-sonner";
import { useUser } from "../context/user";
import { supabase } from "../services/supabase";
import { isAdminRole } from "../lib/roles";
import { clearAuthorNameCache } from "../services/authors";
import { useCustomFont } from "../hooks/useCustomFont";
import CopyDiagnosticsButton from "../components/CopyDiagnosticsButton";
import ColorSettings from "../components/ColorSettings";
import { useShapeTheme } from "../hooks/useShapeTheme";
import AiSettingsCard from "../components/AiSettingsCard";
import {
  isSeasonalEventEnabled,
  SEASONAL_EVENTS,
  setSeasonalEventEnabled,
} from "../lib/seasonalEvents";

type SettingsView =
  | "main"
  | "colors"
  | "shapes"
  | "font"
  | "ai"
  | "diagnostics";

function GroupTitle(props: { title: string }) {
  return (
    <h2 class="text-ink-muted-light dark:text-ink-muted-dark mb-1.5 px-3 text-[11px] font-bold">
      {props.title}
    </h2>
  );
}

function IconBadge(props: { icon: JSX.Element; color: string }) {
  return (
    <span
      class="flex size-9 shrink-0 items-center justify-center rounded-xl"
      style={{
        color: props.color,
        background: `color-mix(in srgb, ${props.color} 13%, transparent)`,
      }}
    >
      {props.icon}
    </span>
  );
}

function SettingsRowButton(props: {
  icon: JSX.Element;
  color: string;
  title: string;
  subtitle: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => props.onClick()}
      class="hover:bg-base-light dark:hover:bg-base-dark active:bg-base-light/80 dark:active:bg-base-dark/80 flex min-h-14 w-full items-center justify-between gap-3 px-3.5 py-3 text-right transition-colors"
    >
      <div class="flex min-w-0 items-center gap-3">
        <IconBadge icon={props.icon} color={props.color} />
        <div class="min-w-0">
          <h3 class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
            {props.title}
          </h3>
          <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px]">
            {props.subtitle}
          </p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <Show when={props.value}>
          <span class="text-ink-muted-light dark:text-ink-muted-dark max-w-[92px] truncate text-[11px] font-semibold">
            {props.value}
          </span>
        </Show>
        <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark size-4 shrink-0" />
      </div>
    </button>
  );
}

function SettingsRowLink(props: {
  href: string;
  icon: JSX.Element;
  color: string;
  title: string;
  subtitle: string;
}) {
  return (
    <a
      href={props.href}
      class="hover:bg-base-light dark:hover:bg-base-dark active:bg-base-light/80 dark:active:bg-base-dark/80 flex min-h-14 w-full items-center justify-between gap-3 px-3.5 py-3 transition-colors"
    >
      <div class="flex min-w-0 items-center gap-3">
        <IconBadge icon={props.icon} color={props.color} />
        <div class="min-w-0">
          <h3 class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
            {props.title}
          </h3>
          <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px]">
            {props.subtitle}
          </p>
        </div>
      </div>
      <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark size-4 shrink-0" />
    </a>
  );
}

function ToggleSwitch(props: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={props.label}
      aria-checked={props.checked}
      disabled={props.disabled}
      onClick={props.onToggle}
      class={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
        props.checked ? "bg-main" : "bg-slate-300 dark:bg-slate-600"
      }`}
    >
      <span
        class={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
          props.checked ? "right-5.5" : "right-0.5"
        }`}
      />
    </button>
  );
}

const VIEW_TITLES: Record<Exclude<SettingsView, "main">, string> = {
  colors: "الألوان والسمات",
  shapes: "نمط عناصر المحاضرات",
  font: "خط التطبيق",
  ai: "الذكاء الاصطناعي",
  diagnostics: "الدعم والتشخيص",
};

export default function Settings() {
  const { shapeTheme, setShapeTheme, shapeThemes } = useShapeTheme();
  const [view, setView] = createSignal<SettingsView>("main");

  // ─── إظهار اسمي كمضيف للأسئلة/المحاضرات (للأدمن والمساهمين فقط) ───
  const { user, canAny } = useUser();
  const isContributor = () =>
    isAdminRole(user()?.role) || canAny("quiz") || canAny("lecture");
  const [showName, setShowName] = createSignal(true);
  const [showNameReady, setShowNameReady] = createSignal(false);
  const [showNameSaving, setShowNameSaving] = createSignal(false);

  onSettled(() => {
    const id = user()?.id;
    if (!id || !navigator.onLine) return;

    let cancelled = false;
    const loadShowName = async () => {
      const { data } = await supabase
        .from("users")
        .select("show_author_name")
        .eq("id", id)
        .maybeSingle();
      if (!cancelled && data) {
        setShowName(data.show_author_name !== false);
        setShowNameReady(true);
      }
    };

    void loadShowName();

    return () => {
      cancelled = true;
    };
  });

  const toggleShowName = async () => {
    const id = user()?.id;
    if (!id || showNameSaving()) return;
    const next = !showName();
    setShowName(next);
    setShowNameSaving(true);
    const { error } = await supabase
      .from("users")
      .update({ show_author_name: next })
      .eq("id", id);
    setShowNameSaving(false);
    if (error) {
      setShowName(!next);
      toast.error("تعذّر حفظ الخيار، تحقق من الاتصال");
      return;
    }
    clearAuthorNameCache();
    toast.success(next ? "سيظهر اسمك للطلاب" : "تم إخفاء اسمك عن الطلاب");
  };

  // ─── خط التطبيق المخصص ───────────────────────────────────────────
  const {
    fontName,
    isSaving,
    error: fontError,
    uploadFont,
    resetFont,
  } = useCustomFont();
  let fontInputRef: HTMLInputElement | undefined;

  const onFontFileChange = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await uploadFont(file);
    input.value = "";
  };

  const activeShapeLabel = () =>
    shapeThemes.find((t) => t.id === shapeTheme())?.label ?? "";

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-3 sm:px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* رأس الصفحة — بدون تابات (أسلوب إعدادات تلجرام) */}
        <header class="flex shrink-0 items-center justify-between gap-2 px-1">
          <Show
            when={view() !== "main"}
            fallback={
              <div class="flex items-center gap-2">
                <SettingsIcon class="text-main size-5 shrink-0" />
                <h1 class="text-ink-light dark:text-ink-dark text-lg font-black">
                  الإعدادات
                </h1>
              </div>
            }
          >
            <button
              type="button"
              onClick={() => setView("main")}
              class="hover:bg-chip-light dark:hover:bg-chip-dark flex min-h-10 items-center gap-2 rounded-2xl px-2 py-1.5 transition-colors active:scale-[0.98]"
            >
              <ChevronRight class="text-main size-5 shrink-0" />
              <h1 class="text-ink-light dark:text-ink-dark text-base font-black">
                {VIEW_TITLES[view() as Exclude<SettingsView, "main">]}
              </h1>
            </button>
          </Show>
        </header>

        {/* المحتوى القابل للتمرير */}
        <div class="min-h-0 flex-1 overflow-y-auto pb-2">
          {/* ─── القائمة الرئيسية (أسلوب تلجرام) ─── */}
          <Show when={view() === "main"}>
            <div class="flex flex-col gap-5">
              {/* 1. التخصيص والمظهر */}
              <section>
                <GroupTitle title="المظهر والتخصيص" />
                <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark overflow-hidden rounded-2xl border divide-y shadow-sm">
                  <SettingsRowButton
                    icon={<Palette class="size-4" />}
                    color="var(--color-main)"
                    title="الألوان والسمات"
                    subtitle="تخصيص لون التطبيق والوضع الداكن"
                    onClick={() => setView("colors")}
                  />
                  <SettingsRowButton
                    icon={<LayoutGrid class="size-4" />}
                    color="var(--color-secondary)"
                    title="نمط عناصر المحاضرات"
                    subtitle="مظهر البطاقات والخطوات داخل المحاضرات"
                    value={activeShapeLabel()}
                    onClick={() => setView("shapes")}
                  />
                  <SettingsRowButton
                    icon={<Type class="size-4" />}
                    color="var(--color-true)"
                    title="خط التطبيق"
                    subtitle="استخدام خط مخصص من جهازك"
                    value={fontName() ?? "الافتراضي"}
                    onClick={() => setView("font")}
                  />
                </div>
              </section>

              {/* المؤثرات الموسمية (مفاتيح مباشرة مثل تلجرام) */}
              <Show when={SEASONAL_EVENTS.length > 0}>
                <section>
                  <GroupTitle title="المؤثرات الموسمية" />
                  <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark overflow-hidden rounded-2xl border divide-y shadow-sm">
                    <For each={SEASONAL_EVENTS}>
                      {(event) => {
                        const enabled = () => isSeasonalEventEnabled(event.id);
                        return (
                          <div class="flex min-h-14 items-center justify-between gap-3 px-3.5 py-3">
                            <div class="flex min-w-0 items-center gap-3">
                              <IconBadge
                                icon={<PartyPopper class="size-4" />}
                                color="#ec4899"
                              />
                              <div class="min-w-0">
                                <h3 class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                                  {event.label}
                                </h3>
                                <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px]">
                                  إظهار أو إخفاء المؤثرات الموسمية
                                </p>
                              </div>
                            </div>
                            <ToggleSwitch
                              checked={enabled()}
                              label={`مؤثرات ${event.label}`}
                              onToggle={() =>
                                setSeasonalEventEnabled(event.id, !enabled())
                              }
                            />
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </section>
              </Show>

              {/* 2. الذكاء الاصطناعي والخصوصية */}
              <section>
                <GroupTitle title="الذكاء الاصطناعي والخصوصية" />
                <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark overflow-hidden rounded-2xl border divide-y shadow-sm">
                  <SettingsRowButton
                    icon={<Sparkles class="size-4" />}
                    color="#8b5cf6"
                    title="الذكاء الاصطناعي"
                    subtitle="إعدادات النموذج والمفتاح والتوليد"
                    onClick={() => setView("ai")}
                  />

                  <Show when={isContributor() && showNameReady()}>
                    <div class="flex min-h-14 items-center justify-between gap-3 px-3.5 py-3">
                      <div class="flex min-w-0 items-center gap-3">
                        <IconBadge
                          icon={
                            <Show
                              when={showName()}
                              fallback={<EyeOff class="size-4" />}
                            >
                              <Eye class="size-4" />
                            </Show>
                          }
                          color={
                            showName() ? "var(--color-true)" : "#64748b"
                          }
                        />
                        <div class="min-w-0">
                          <h3 class="text-ink-light dark:text-ink-dark truncate text-sm font-bold">
                            إظهار اسمي للطلاب
                          </h3>
                          <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px]">
                            على الأسئلة والمحاضرات التي تضيفها
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={showName()}
                        disabled={showNameSaving()}
                        label="إظهار اسمي للطلاب"
                        onToggle={toggleShowName}
                      />
                    </div>
                  </Show>
                </div>
              </section>

              {/* 3. البيانات والدعم */}
              <section>
                <GroupTitle title="البيانات والدعم" />
                <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark overflow-hidden rounded-2xl border divide-y shadow-sm">
                  <SettingsRowLink
                    href="/status"
                    icon={<Database class="size-4" />}
                    color="var(--color-main)"
                    title="تصنيف الأقسام"
                    subtitle="استعراض الدورات والفصول المسجّلة حسب سنتك"
                  />
                  <SettingsRowLink
                    href="/privacy"
                    icon={<FileLock2 class="size-4" />}
                    color="var(--color-true)"
                    title="سياسة الخصوصية"
                    subtitle="تفاصيل حماية البيانات وخصوصية الاستخدام"
                  />
                  <SettingsRowButton
                    icon={<LifeBuoy class="size-4" />}
                    color="var(--color-secondary)"
                    title="الدعم والتشخيص"
                    subtitle="نسخ معلومات التطبيق للمساعدة التقنية"
                    onClick={() => setView("diagnostics")}
                  />
                </div>
              </section>
            </div>
          </Show>

          {/* ─── الصفحات الفرعية ─── */}
          <Show when={view() === "colors"}>
            <ColorSettings />
          </Show>

          <Show when={view() === "shapes"}>
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark w-full rounded-2xl border p-5 shadow-sm">
              <div class="mb-3 flex items-center gap-3">
                <IconBadge
                  icon={<LayoutGrid class="size-4" />}
                  color="var(--color-secondary)"
                />
                <div class="min-w-0">
                  <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                    نمط عناصر المحاضرات
                  </h3>
                  <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs">
                    يغيّر مظهر البطاقات والخطوات دون المساس بالمحتوى
                  </p>
                </div>
              </div>
              <div class="bg-chip-light dark:bg-chip-dark flex flex-wrap gap-1.5 rounded-2xl p-1.5">
                <For each={shapeThemes}>
                  {(t) => {
                    const active = () => shapeTheme() === t.id;
                    return (
                      <button
                        type="button"
                        onClick={() => setShapeTheme(t.id)}
                        class={`flex-1 rounded-xl px-3 py-2.5 text-xs font-bold whitespace-nowrap transition-all ${
                          active()
                            ? "bg-main text-white shadow-sm"
                            : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>

          <Show when={view() === "font"}>
            <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark w-full rounded-2xl border p-5 shadow-sm">
              <div class="mb-3 flex items-center gap-3">
                <IconBadge
                  icon={<Type class="size-4" />}
                  color="var(--color-true)"
                />
                <div class="min-w-0">
                  <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                    خط التطبيق
                  </h3>
                  <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs">
                    ttf, otf, woff, woff2 — يُحفظ محلياً على جهازك فقط
                  </p>
                </div>
              </div>

              <Show when={fontName()}>
                <div class="bg-chip-light dark:bg-chip-dark mb-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-bold">
                  <span class="text-ink-light dark:text-ink-dark truncate">
                    {fontName()}
                  </span>
                  <span class="bg-main/10 text-main shrink-0 rounded-full px-2 py-0.5 text-[10px]">
                    مفعّل
                  </span>
                </div>
              </Show>

              <Show when={fontError()}>
                <p class="mb-3 text-xs font-medium text-red-500">
                  {fontError()}
                </p>
              </Show>

              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                class="hidden"
                onChange={onFontFileChange}
              />

              <div class="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSaving()}
                  onClick={() => fontInputRef?.click()}
                  class="bg-main flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all disabled:opacity-50"
                >
                  <Upload class="size-3.5" />
                  <span>
                    {isSaving()
                      ? "جاري الحفظ..."
                      : fontName()
                        ? "تغيير الخط"
                        : "رفع خط مخصص"}
                  </span>
                </button>
                <Show when={fontName()}>
                  <button
                    type="button"
                    disabled={isSaving()}
                    onClick={resetFont}
                    class="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-600 transition-colors hover:bg-red-500/20 disabled:opacity-50 dark:bg-red-500/15 dark:text-red-400"
                  >
                    <RotateCcw class="size-3.5" />
                    <span>الخط الافتراضي</span>
                  </button>
                </Show>
              </div>
            </div>
          </Show>

          <Show when={view() === "ai"}>
            <AiSettingsCard />
          </Show>

          <Show when={view() === "diagnostics"}>
            <CopyDiagnosticsButton />
          </Show>
        </div>
      </div>
    </div>
  );
}
