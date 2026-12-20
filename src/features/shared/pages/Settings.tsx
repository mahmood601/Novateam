import { createSignal, For, onSettled, Show } from "solid-js";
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

export default function Settings() {
  const { shapeTheme, setShapeTheme, shapeThemes } = useShapeTheme();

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

  return (
    <div
      class="h-dvh dark:bg-main-dark bg-darker-light-1 flex flex-col overflow-hidden px-5 pt-14"
      dir="rtl"
    >
      {/* Header */}
      <h1 class="py-5 text-2xl font-bold dark:text-ink-dark">الاعدادات</h1>
      <div class="flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto mb-18">
        <ColorSettings />

        <Show when={SEASONAL_EVENTS.length > 0}>
          <div
            class="mb-6 w-full rounded-2xl bg-surface-light p-5 shadow-sm dark:bg-surface-dark"
            dir="rtl"
          >
            <div class="mb-4 flex items-center gap-2">
              <span class="text-xl">✨</span>
              <h3 class="font-bold">المؤثرات الموسمية</h3>
            </div>
            <div class="space-y-4">
              <For each={SEASONAL_EVENTS}>
                {(event) => {
                  const enabled = () => isSeasonalEventEnabled(event.id);
                  return (
                    <div class="flex items-center justify-between gap-3">
                      <div>
                        <h4 class="mb-1 font-semibold">{event.label}</h4>
                        <p class="text-xs text-ink-muted-light">
                          إظهار أو إخفاء المؤثرات الخاصة بهذه المناسبة
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label={`مؤثرات ${event.label}`}
                        aria-checked={enabled() ? "true" : "false"}
                        onClick={() =>
                          setSeasonalEventEnabled(event.id, !enabled())
                        }
                        class={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                          enabled()
                            ? "bg-main"
                            : "bg-slate-300 dark:bg-slate-600"
                        }`}
                      >
                        <span
                          class={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
                            enabled() ? "right-0.5" : "right-5.5"
                          }`}
                        />
                      </button>
                    </div>
                  );
                }}
              </For>
            </div>
          </div>
        </Show>

        {/* ─── شكل أشكال المحاضرات (بطاقات، خطوات، ...) ─── */}
        <div
          class="mb-6 w-full rounded-2xl bg-surface-light p-5 shadow-sm dark:bg-surface-dark"
          dir="rtl"
        >
          <div class="mb-3 flex items-center gap-2">
            <span class="text-xl">🧩</span>
            <h3 class="font-bold">شكل أشكال المحاضرات</h3>
          </div>
          <p class="mb-3 text-xs text-ink-muted-light">
            يغيّر مظهر البطاقات والخطوات وغيرها في كل المحاضرات دون تعديلها
          </p>
          <div class="dark:bg-lighter-dark-2 flex flex-wrap gap-2 rounded-lg p-2">
            <For each={shapeThemes}>
              {(t) => (
                <button
                  onClick={() => setShapeTheme(t.id)}
                  class={`rounded-lg border-2 px-4 py-2 text-sm font-bold transition-all duration-200 ${
                    shapeTheme() === t.id
                      ? "border-main text-main"
                      : "border-transparent"
                  }`}
                >
                  {t.label}
                </button>
              )}
            </For>
          </div>
        </div>

        {/* ─── خط التطبيق ─── */}
        <div
          class="mb-6 w-full rounded-2xl bg-surface-light p-5 shadow-sm dark:bg-surface-dark"
          dir="rtl"
        >
          <div class="mb-3 flex items-center gap-2">
            <span class="text-xl">🔤</span>
            <h3 class="font-bold">خط التطبيق</h3>
          </div>
          <p class="mb-3 text-xs text-ink-muted-light">
            ارفع ملف خط من جهازك (ttf, otf, woff, woff2) ليُطبَّق على واجهة
            التطبيق بالكامل، ويُحفظ محلياً على جهازك فقط.
          </p>

          <Show when={fontName()}>
            <div class="mb-3 flex items-center justify-between rounded-xl bg-chip-light px-3 py-2 text-sm dark:bg-chip-dark">
              <span class="truncate">الخط الحالي: {fontName()}</span>
              <span class="text-main">مفعّل ✓</span>
            </div>
          </Show>

          <Show when={fontError()}>
            <p class="mb-3 text-xs text-red-500">{fontError()}</p>
          </Show>

          <input
            ref={fontInputRef}
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            class="hidden"
            onChange={onFontFileChange}
          />

          <div class="flex gap-2">
            <button
              disabled={isSaving()}
              onClick={() => fontInputRef?.click()}
              class="bg-main rounded-full px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              {isSaving()
                ? "جاري الحفظ..."
                : fontName()
                  ? "تغيير الخط"
                  : "رفع خط مخصص"}
            </button>
            <Show when={fontName()}>
              <button
                disabled={isSaving()}
                onClick={resetFont}
                class="rounded-full bg-red-50 px-4 py-2 text-sm text-red-500 disabled:opacity-50 dark:bg-red-900/20"
              >
                الرجوع للخط الافتراضي
              </button>
            </Show>
          </div>
        </div>

        {/* ─── الذكاء الاصطناعي (Gemini / Groq) ─── */}
        <AiSettingsCard />

        {/* ─── إظهار اسمي على ما أضفته ─── */}
        <Show when={isContributor() && showNameReady()}>
          <div
            class="mb-6 w-full rounded-2xl bg-surface-light p-5 shadow-sm dark:bg-surface-dark"
            dir="rtl"
          >
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="mb-1 flex items-center gap-2">
                  <span class="text-xl">🪪</span>
                  <h3 class="font-bold">إظهار اسمي للطلاب</h3>
                </div>
                <p class="text-xs text-ink-muted-light">
                  عند التفعيل يظهر اسمك كمن أضاف الأسئلة والمحاضرات. عند الإيقاف
                  يظهر تاريخ آخر تعديل فقط بدون اسمك.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showName()}
                disabled={showNameSaving()}
                onClick={toggleShowName}
                class={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  showName() ? "bg-main" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <span
                  class={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
                    showName() ? "right-0.5" : "right-5.5"
                  }`}
                />
              </button>
            </div>
          </div>
        </Show>

        {/* ─── تشخيص الجهاز ─── */}
        <CopyDiagnosticsButton />
      </div>
    </div>
  );
}
