/**
 * AiSettingsCard.tsx
 * ──────────────────
 * بطاقة إعدادات الذكاء الاصطناعي: اختيار المزود (Gemini / Groq)، ومفتاح
 * المستخدم، والنموذج. كل شيء يُحفظ على جهاز المستخدم فقط.
 *
 * اختيار التبويب = اختيار المزود المستخدم (مزود واحد نشط في كل مرة).
 */

import { createSignal, For, onSettled, Show } from "solid-js";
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
          <div class="flex gap-2">
            <select
              value={model()}
              onChange={(e) => changeModel(e.currentTarget.value)}
              class="flex-1 rounded-xl bg-chip-light px-3 py-2 text-xs w-3/4 outline-none dark:bg-chip-dark"
              dir="ltr"
            >
              <Show when={!models().includes(model())}>
                <option value={model()}>
                  {props.id === "gemini" && getGeminiQuotaHint(model())
                    ? `${model()} · ${getGeminiQuotaHint(model())}`
                    : model()}
                </option>
              </Show>
              <For each={models()}>
                {(m) => {
                  const hint = props.id === "gemini" ? getGeminiQuotaHint(m) : null;
                  return (
                    <option value={m} selected={m === model()}>
                      {hint ? `${m} · ${hint}` : m}
                    </option>
                  );
                }}
              </For>
            </select>
            <button
              onClick={() => fetchModels(true)}
              disabled={loading()}
              class="rounded-xl bg-chip-light px-3 py-2 text-sm disabled:opacity-50 dark:bg-chip-dark"
            >
              {loading() ? "..." : "تحديث"}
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
