import { For, Show } from "solid-js";
import { Mic, Square } from "@lucide/solid";
import type { LiveTranscribeStatus } from "../../shared/services/ai/providers/geminiLiveTranscribe";

export function LiveDictationBanner(props: { status: LiveTranscribeStatus }) {
  return (
    <Show
      when={props.status === "connecting" || props.status === "listening"}
    >
      <div class="border-line-light dark:border-line-dark flex items-center justify-center gap-2 border-b px-3 py-1.5">
        <span
          class={`size-2 rounded-full ${
            props.status === "listening"
              ? "bg-main animate-ping"
              : "animate-pulse bg-amber-500"
          }`}
        />
        <span class="text-ink-light dark:text-ink-dark text-[11px] font-bold">
          {props.status === "listening"
            ? "جارٍ الاستماع… اضغط زر الإيقاف لإنهاء الإملاء"
            : "جارٍ الاتصال بالإملاء الصوتي…"}
        </span>
      </div>
    </Show>
  );
}

export default function LiveDictationPanel(props: {
  status: LiveTranscribeStatus;
  level: number;
  value: string;
  canInsert: boolean;
  onInput: (value: string) => void;
  onToggle: () => void;
  onStop: () => void;
  onInsert: () => void;
  onClose: () => void;
}) {
  return (
    <div
      class="border-main/30 bg-surface-light/95 dark:bg-surface-dark/95 order-first mx-auto mb-2 flex max-h-[45dvh] w-[min(94vw,38rem)] flex-col gap-2.5 overflow-y-auto rounded-2xl border p-3.5 shadow-xl backdrop-blur"
      dir="rtl"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          {/* موجات صوتية تتفاعل لحظياً مع ارتفاع الصوت */}
          <div class="flex h-6 items-center gap-0.5" aria-hidden="true">
            <For each={[0.55, 0.7, 0.9, 1.0, 0.85, 0.5]}>
              {(weight) => (
                <span
                  class="bg-main inline-block w-1 rounded-full transition-[height,opacity] duration-75"
                  style={{
                    height:
                      props.status === "listening"
                        ? `${Math.max(4, Math.round((0.18 + props.level * 0.82 * weight) * 22))}px`
                        : "4px",
                    opacity:
                      props.status === "listening"
                        ? `${0.45 + props.level * 0.55}`
                        : "0.3",
                  }}
                />
              )}
            </For>
          </div>

          <span class="text-main text-xs font-semibold">
            {props.status === "connecting"
              ? "جارٍ الاتصال..."
              : props.status === "listening"
                ? "جارٍ الإملاء المباشر"
                : "تم الإيقاف — عدّل النص قبل الإدراج"}
          </span>
        </div>

        <button
          type="button"
          class="rounded-full px-2.5 py-1 text-xs opacity-70 hover:opacity-100"
          onClick={props.onClose}
        >
          إغلاق
        </button>
      </div>

      <textarea
        class="bg-darker-light-1 dark:bg-lighter-dark-2 focus:ring-main min-h-20 w-full resize-y rounded-xl p-2.5 text-sm leading-6 outline-none focus:ring-2"
        placeholder="سيظهر النص هنا لحظياً ويمكنك تعديله قبل إدراجه في المحرر..."
        value={props.value}
        onInput={(e) => props.onInput(e.currentTarget.value)}
      />

      <div class="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          class={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform duration-75 ${
            props.status === "listening"
              ? "bg-main ring-main/35 text-white ring-2"
              : "bg-main/15 text-main"
          }`}
          style={
            props.status === "listening"
              ? { transform: `scale(${1 + props.level * 0.16})` }
              : undefined
          }
          onClick={props.onToggle}
          aria-label={
            props.status === "listening" ? "إيقاف التسجيل" : "بدء التسجيل"
          }
        >
          {props.status === "listening" ? (
            <Square size={14} />
          ) : (
            <Mic size={16} />
          )}
        </button>
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="bg-main rounded-full px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            disabled={!props.canInsert}
            onClick={props.onInsert}
          >
            إدراج في المحرر
          </button>
          <Show
            when={
              props.status === "listening" || props.status === "connecting"
            }
          >
            <button
              type="button"
              class="border-main/40 text-main rounded-full border px-3 py-1.5 text-xs font-semibold"
              onClick={props.onStop}
            >
              إيقاف
            </button>
          </Show>
        </div>
      </div>
    </div>
  );
}
