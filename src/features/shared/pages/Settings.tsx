import { createSignal, For, onSettled, Show } from "solid-js";
import {
  ChevronLeft,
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
  ShieldCheck,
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

type SettingsTab = "all" | "ai" | "appearance" | "other";

function SectionLabel(props: { icon: any; title: string }) {
  const Icon = props.icon;
  return (
    <div class="text-ink-muted-light dark:text-ink-muted-dark mb-2 flex items-center gap-1.5 px-1 text-xs font-bold">
      <Icon class="text-main size-3.5" />
      <h2>{props.title}</h2>
    </div>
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
          props.checked ? "right-0.5" : "right-5.5"
        }`}
      />
    </button>
  );
}

export default function Settings() {
  const { shapeTheme, setShapeTheme, shapeThemes } = useShapeTheme();
  const [tab, setTab] = createSignal<SettingsTab>("all");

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
    input.value = ""; // يسمح برفع نفس الملف مرة أخرى إن احتاج المستخدم
  };

  const showSection = (name: Exclude<SettingsTab, "all">) =>
    tab() === "all" || tab() === name;

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* رأس الصفحة + شريط الأقسام */}
        <header class="flex shrink-0 items-center justify-between px-1">
          <div class="flex items-center gap-2">
            <SettingsIcon class="text-main size-5 shrink-0" />
            <h1 class="text-ink-light dark:text-ink-dark text-lg font-black">
              الإعدادات
            </h1>
          </div>
        </header>
        <header class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex shrink-0 flex-col gap-2.5 rounded-3xl border p-3.5 shadow-sm">
          <div
            role="tablist"
            aria-label="أقسام الإعدادات"
            class="bg-chip-light dark:bg-chip-dark grid grid-cols-4 gap-1 rounded-2xl p-1"
          >
            <For
              each={
                [
                  { id: "all", label: "الكل" },
                  { id: "ai", label: "الذكاء" },
                  { id: "appearance", label: "المظهر" },
                  { id: "other", label: "أخرى" },
                ] as const
              }
            >
              {(item) => {
                const active = () => tab() === item.id;
                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active()}
                    onClick={() => setTab(item.id)}
                    class={`rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                      active()
                        ? "bg-main text-white shadow-sm"
                        : "text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 dark:hover:bg-white/5"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              }}
            </For>
          </div>
        </header>

        {/* محتوى الأقسام */}
        <div class="min-h-0 flex-1 overflow-y-auto pb-2">
          {/* 1. الذكاء الاصطناعي */}
          <Show when={showSection("ai")}>
            <section class="mb-2">
              <SectionLabel icon={Sparkles} title="الذكاء الاصطناعي" />
              <AiSettingsCard />
            </section>
          </Show>

          {/* 2. المظهر والتخصيص */}
          <Show when={showSection("appearance")}>
            <section class="mb-2">
              <SectionLabel icon={Palette} title="المظهر والتخصيص" />
              <ColorSettings />

              {/* نمط عناصر المحاضرات */}
              <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark mb-6 w-full rounded-2xl border p-5 shadow-sm">
                <div class="mb-2 flex items-center gap-2">
                  <LayoutGrid class="text-main size-4" />
                  <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                    نمط عناصر المحاضرات
                  </h3>
                </div>
                <p class="text-ink-muted-light dark:text-ink-muted-dark mb-3 text-xs leading-relaxed">
                  يغيّر مظهر البطاقات والخطوات داخل المحاضرات دون المساس
                  بالمحتوى.
                </p>
                <div class="bg-chip-light dark:bg-chip-dark flex flex-wrap gap-1.5 rounded-2xl p-1.5">
                  <For each={shapeThemes}>
                    {(t) => {
                      const active = () => shapeTheme() === t.id;
                      return (
                        <button
                          type="button"
                          onClick={() => setShapeTheme(t.id)}
                          class={`flex-1 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition-all ${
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

              {/* خط التطبيق */}
              <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark mb-6 w-full rounded-2xl border p-5 shadow-sm">
                <div class="mb-2 flex items-center gap-2">
                  <Type class="text-main size-4" />
                  <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                    خط التطبيق
                  </h3>
                </div>
                <p class="text-ink-muted-light dark:text-ink-muted-dark mb-3 text-xs leading-relaxed">
                  ارفع ملف خط من جهازك (ttf, otf, woff, woff2) ليُطبَّق على
                  واجهة التطبيق بالكامل، ويُحفظ محلياً على جهازك فقط.
                </p>

                <Show when={fontName()}>
                  <div class="bg-chip-light dark:bg-chip-dark mb-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold">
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
                    class="bg-main flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all disabled:opacity-50"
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
                      class="flex items-center justify-center gap-1.5 rounded-xl bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-600 transition-colors hover:bg-red-500/20 disabled:opacity-50 dark:bg-red-500/15 dark:text-red-400"
                    >
                      <RotateCcw class="size-3.5" />
                      <span>الخط الافتراضي</span>
                    </button>
                  </Show>
                </div>
              </div>

              {/* المؤثرات الموسمية */}
              <Show when={SEASONAL_EVENTS.length > 0}>
                <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark mb-6 w-full rounded-2xl border p-5 shadow-sm">
                  <div class="mb-3 flex items-center gap-2">
                    <PartyPopper class="text-main size-4" />
                    <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                      المؤثرات الموسمية
                    </h3>
                  </div>
                  <div class="divide-line-light dark:divide-line-dark divide-y">
                    <For each={SEASONAL_EVENTS}>
                      {(event) => {
                        const enabled = () => isSeasonalEventEnabled(event.id);
                        return (
                          <div class="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                            <div class="min-w-0">
                              <h4 class="text-ink-light dark:text-ink-dark text-xs font-bold">
                                {event.label}
                              </h4>
                              <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-[11px]">
                                إظهار أو إخفاء المؤثرات الخاصة بهذه المناسبة
                              </p>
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
                </div>
              </Show>
            </section>
          </Show>

          {/* 3. المساهمة والخصوصية + الدعم والتشخيص */}
          <Show when={showSection("other")}>
            <Show when={isContributor() && showNameReady()}>
              <section class="mb-2">
                <SectionLabel icon={ShieldCheck} title="المساهمة والخصوصية" />
                <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark mb-6 w-full rounded-2xl border p-5 shadow-sm">
                  <div class="flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="mb-1 flex items-center gap-2">
                        <Show
                          when={showName()}
                          fallback={
                            <EyeOff class="text-ink-muted-light dark:text-ink-muted-dark size-4 shrink-0" />
                          }
                        >
                          <Eye class="text-main size-4 shrink-0" />
                        </Show>
                        <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                          إظهار اسمي للطلاب
                        </h3>
                      </div>
                      <p class="text-ink-muted-light dark:text-ink-muted-dark text-xs leading-relaxed">
                        عند التفعيل يظهر اسمك على الأسئلة والمحاضرات التي
                        تضيفها. عند الإيقاف يظهر تاريخ آخر تعديل فقط.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={showName()}
                      disabled={showNameSaving()}
                      label="إظهار اسمي للطلاب"
                      onToggle={toggleShowName}
                    />
                  </div>
                </div>
              </section>
            </Show>

            <section class="flex flex-col gap-3">
              <SectionLabel icon={LifeBuoy} title="الدعم والتشخيص" />
              <CopyDiagnosticsButton />

              <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark divide-line-light dark:divide-line-dark w-full divide-y overflow-hidden rounded-2xl border shadow-sm">
                <a
                  href="/status"
                  class="hover:bg-base-light dark:hover:bg-base-dark flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors"
                >
                  <div class="flex min-w-0 items-center gap-3">
                    <span
                      class="flex size-9 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        color: "var(--color-main)",
                        background:
                          "color-mix(in srgb, var(--color-main) 12%, transparent)",
                      }}
                    >
                      <Database class="size-4" />
                    </span>
                    <div class="min-w-0">
                      <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                        تصنيف الأقسام
                      </h3>
                      <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-xs">
                        استعراض الدورات والفصول المسجّلة حسب سنتك
                      </p>
                    </div>
                  </div>
                  <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark size-4 shrink-0" />
                </a>

                <a
                  href="/privacy"
                  class="hover:bg-base-light dark:hover:bg-base-dark flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors"
                >
                  <div class="flex min-w-0 items-center gap-3">
                    <span
                      class="flex size-9 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        color: "var(--color-true)",
                        background:
                          "color-mix(in srgb, var(--color-true) 12%, transparent)",
                      }}
                    >
                      <FileLock2 class="size-4" />
                    </span>
                    <div class="min-w-0">
                      <h3 class="text-ink-light dark:text-ink-dark text-sm font-bold">
                        سياسة الخصوصية
                      </h3>
                      <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-xs">
                        تفاصيل حماية البيانات وخصوصية الاستخدام
                      </p>
                    </div>
                  </div>
                  <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark size-4 shrink-0" />
                </a>
              </div>
            </section>
          </Show>
        </div>
      </div>
    </div>
  );
}
