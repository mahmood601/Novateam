/**
 * AiSettingsCard.tsx
 * ──────────────────
 * بطاقة إعدادات الذكاء الاصطناعي: اختيار المزود (Gemini / Groq)، ومفتاح
 * المستخدم، والنموذج. كل شيء يُحفظ على جهاز المستخدم فقط.
 *
 * اختيار التبويب = اختيار المزود المستخدم (مزود واحد نشط في كل مرة).
 */

import { Check, ChevronDown, RefreshCw } from "@lucide/solid";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { toast } from "solid-sonner";
import {
  PROVIDER_IDS,
  PROVIDERS,
  getActiveProviderId,
  getApiKey,
  getModel,
  setActiveProviderId,
  setApiKey,
  setModel,
  type AIProviderId,
} from "../services/ai";
import { getGeminiQuotaHint } from "../services/ai/providers/gemini";

// نتذكر القوائم المجلوبة حتى لا نعيد الطلب كلما بدّل المستخدم التبويب
const modelsCache = new Map<string, string[]>();

function ModelSelect(props: {
  value: string;
  models: string[];
  onChange: (model: string) => void;
  getHint?: (model: string) => string | null;
}) {
  const [open, setOpen] = createSignal(false);

  // نضمن ظهور النموذج المختار حالياً حتى لو لم يكن ضمن القائمة المجلوبة بعد
  const options = createMemo(() =>
    props.models.includes(props.value)
      ? props.models
      : [props.value, ...props.models],
  );

  const selectedHint = createMemo(() => props.getHint?.(props.value) ?? null);

  const pick = (m: string) => {
    props.onChange(m);
    setOpen(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open() && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (open() && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const list = options();
      if (!list.length) return;
      const idx = list.indexOf(props.value);
      const nextIdx =
        e.key === "ArrowDown"
          ? (idx + 1) % list.length
          : (idx - 1 + list.length) % list.length;
      props.onChange(list[nextIdx]);
    }
  };

  return (
    <div class="relative min-w-0 flex-1" dir="ltr" onKeyDown={handleKeyDown}>
      {/* زر الفتح وعرض النموذج المختار */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open()}
        class={`flex w-full items-center justify-between gap-2 rounded-xl border bg-chip-light px-3 py-2.5 text-left text-xs transition-all duration-150 outline-none dark:bg-chip-dark ${
          open()
            ? "border-main ring-2 ring-main/20"
            : "border-transparent hover:border-black/10 dark:hover:border-white/10"
        }`}
      >
        <div class="flex min-w-0 items-center gap-2">
          <span class="truncate font-medium">{props.value}</span>
          <Show when={selectedHint()}>
            {(hint) => (
              <span
                class="shrink-0 rounded-md bg-main/10 px-1.5 py-0.5 text-[10px] font-medium text-main"
                dir="rtl"
              >
                {hint()}
              </span>
            )}
          </Show>
        </div>

        <ChevronDown
          size={15}
          class={`shrink-0 text-ink-muted-light transition-transform duration-200 ${
            open() ? "rotate-180 text-main" : ""
          }`}
        />
      </button>

      {/* خلفية شفافة لإغلاق القائمة عند النقر خارجها */}
      <Show when={open()}>
        <div class="fixed inset-0 z-40" onClick={() => setOpen(false)} />

        <ul
          role="listbox"
          class="absolute top-full right-0 left-0 z-50 mt-2 max-h-64 overflow-y-auto rounded-xl border border-black/10 bg-surface-light p-1.5 shadow-xl dark:border-white/10 dark:bg-surface-dark"
        >
          <For each={options()}>
            {(m) => {
              const isSelected = () => m === props.value;
              const hint = props.getHint?.(m) ?? null;

              return (
                <li
                  role="option"
                  aria-selected={isSelected()}
                  onClick={() => pick(m)}
                  class={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                    isSelected()
                      ? "bg-main/10 font-semibold text-main"
                      : "hover:bg-chip-light dark:hover:bg-chip-dark"
                  }`}
                >
                  <div class="flex min-w-0 items-center gap-2">
                    <span class="truncate">{m}</span>
                    <Show when={hint}>
                      <span
                        class={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                          isSelected()
                            ? "bg-main/15 text-main"
                            : "bg-black/5 text-ink-muted-light dark:bg-white/10"
                        }`}
                        dir="rtl"
                      >
                        {hint}
                      </span>
                    </Show>
                  </div>

                  <Show when={isSelected()}>
                    <Check size={14} class="shrink-0 text-main" />
                  </Show>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </div>
  );
}

function ProviderPanel(props: { id: AIProviderId }) {
  // props.id ثابت طوال عمر هذه النسخة (الأب يعيد إنشاءها عند تغيّر المزود)
  const provider = PROVIDERS[props.id];

  const [input, setInput] = createSignal(getApiKey(props.id));
  const [saved, setSaved] = createSignal(getApiKey(props.id));
  const [showKey, setShowKey] = createSignal(false);
  const [justSaved, setJustSaved] = createSignal(false);

  const [model, setModelSignal] = createSignal(getModel(props.id));
  const [models, setModels] = createSignal<string[]>(
    modelsCache.get(`${props.id}:${getApiKey(props.id)}`) ?? [],
  );
  const [loading, setLoading] = createSignal(false);

  // جلب النماذج يتحقق من صحة المفتاح أيضاً: مفتاح خاطئ = خطأ هنا فوراً
  const fetchModels = async (force = false) => {
    const key = saved();
    if (!key || !navigator.onLine) return;
    const cacheKey = `${props.id}:${key}`;
    if (!force && modelsCache.has(cacheKey)) {
      setModels(modelsCache.get(cacheKey)!);
      return;
    }
    setLoading(true);
    try {
      const list = await provider.listModels(key);
      modelsCache.set(cacheKey, list);
      setModels(list);
    } catch (e: any) {
      toast.error(`تعذّر جلب النماذج: ${e.message}`);
    }
    setLoading(false);
  };

  onSettled(() => void fetchModels());

  const save = () => {
    const key = input().trim();
    setApiKey(props.id, key);
    setSaved(key);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2000);
    if (key) {
      // أول مفتاح يحفظه المستخدم لهذا المزود يصبح هو المستخدم
      setActiveProviderId(props.id);
      void fetchModels(true);
    } else {
      setModels([]);
    }
  };

  const remove = () => {
    setApiKey(props.id, "");
    setInput("");
    setSaved("");
    setModels([]);
  };

  const changeModel = (m: string) => {
    setModelSignal(m);
    setModel(props.id, m);
  };

  return (
    <>
      <p class="mb-3 text-xs text-ink-muted-light">
        احصل على مفتاحك المجاني من{" "}
        <a
          href={provider.keyUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="text-main underline"
        >
          {props.id === "gemini" ? "Google AI Studio" : "Groq Console"}
        </a>
        . يُحفظ على جهازك فقط ويُرسَل مباشرة إلى {provider.label} دون المرور
        بخوادم نوفا.
      </p>

      <div class="flex gap-2">
        <input
          type={showKey() ? "text" : "password"}
          value={input()}
          onInput={(e) => setInput(e.currentTarget.value)}
          placeholder={provider.keyPlaceholder}
          class="flex-1 rounded-xl bg-chip-light px-3 py-2 text-sm outline-none dark:bg-chip-dark"
          dir="ltr"
        />
        <button
          onClick={() => setShowKey((v) => !v)}
          class="rounded-xl bg-chip-light px-3 py-2 text-sm dark:bg-chip-dark"
        >
          {showKey() ? "🙈" : "👁️"}
        </button>
      </div>

      <div class="mt-3 flex gap-2">
        <button
          onClick={save}
          class="bg-main rounded-full px-4 py-2 text-sm text-white"
        >
          {justSaved() ? "تم الحفظ ✓" : "حفظ"}
        </button>
        <Show when={input() || saved()}>
          <button
            onClick={remove}
            class="rounded-full bg-red-50 px-4 py-2 text-sm text-red-500 dark:bg-red-900/20"
          >
            حذف
          </button>
        </Show>
      </div>

      {/* اختيار النموذج — يظهر فقط بعد حفظ مفتاح هذا المزود */}
      <Show when={saved()}>
        <div class="mt-4 border-t border-black/5 pt-4 dark:border-white/10">
          <label class="mb-2 block text-sm font-bold">النموذج</label>
          <div class="flex items-stretch gap-2">
            <ModelSelect
              value={model()}
              models={models()}
              onChange={changeModel}
              getHint={props.id === "gemini" ? getGeminiQuotaHint : undefined}
            />
            <button
              type="button"
              onClick={() => fetchModels(true)}
              disabled={loading()}
              class="flex shrink-0 items-center gap-1.5 rounded-xl bg-chip-light px-3 py-2 text-sm transition-colors hover:bg-black/5 disabled:opacity-50 dark:bg-chip-dark dark:hover:bg-white/5"
            >
              <RefreshCw
                size={14}
                class={loading() ? "animate-spin text-main" : ""}
              />
              <span>{loading() ? "..." : "تحديث"}</span>
            </button>
          </div>
          <p class="mt-2 text-xs text-ink-muted-light">
            حدود الاستخدام المجاني تختلف من نموذج لآخر (يفضّل{" "}
            <span dir="ltr">gemini-3.5-flash-lite</span> لحصة 500 طلب/يوم). عند
            نفاد الحصة ينتقل التطبيق تلقائياً إلى النموذج البديل التالي.
          </p>
        </div>
      </Show>
    </>
  );
}

export default function AiSettingsCard() {
  const [active, setActive] = createSignal<AIProviderId>(getActiveProviderId());

  const choose = (id: AIProviderId) => {
    setActive(id);
    setActiveProviderId(id);
  };

  return (
    <div
      class="mb-6 w-full rounded-2xl bg-surface-light p-5 shadow-sm dark:bg-surface-dark"
      dir="rtl"
    >
      <div class="mb-3 flex items-center gap-2">
        <span class="text-xl">✨</span>
        <h3 class="font-bold">الذكاء الاصطناعي</h3>
      </div>

      <div class="dark:bg-lighter-dark-2 mb-4 flex flex-wrap gap-2 rounded-lg p-2">
        <For each={PROVIDER_IDS}>
          {(id) => (
            <button
              onClick={() => choose(id)}
              class={`rounded-lg border-2 px-4 py-2 text-sm font-bold transition-all duration-200 ${
                active() === id
                  ? "border-main text-main"
                  : "border-transparent"
              }`}
            >
              {PROVIDERS[id].label}
            </button>
          )}
        </For>
      </div>

      {/* keyed: نعيد إنشاء اللوحة عند تغيّر المزود لتبدأ حالتها من جديد */}
      <Show when={active()} keyed>
        {(id) => <ProviderPanel id={id} />}
      </Show>
    </div>
  );
}