import { createEffect, createSignal, Show } from "solid-js";
import { Clock, UserRound } from "@lucide/solid";
import { getAuthorName, peekAuthorName } from "../services/authors";

const dateFmt = new Intl.DateTimeFormat("ar-u-nu-latn", { dateStyle: "medium" });

export function formatArabicDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dateFmt.format(d);
}

interface Props {
  /** معرّف من أضاف المحتوى */
  createdBy?: string | null;
  /** معرّف آخر من عدّله (يظهر فقط لو يختلف عن المضيف) */
  updatedBy?: string | null;
  updatedAt?: string | null;
  /** صيغة التسمية: "أضافه" للسؤال، "أضافها" للمحاضرة */
  addedLabel?: string;
  class?: string;
}

// سطر صغير هادئ: 👤 أضافه: فلان · 🕒 آخر تعديل: 5 نوفمبر 2026
// يجلب الأسماء في الخلفية بدون حجب تحميل الصفحة أو <Loading>.
export default function ContentCredit(props: Props) {
  const [authorName, setAuthorName] = createSignal<string | null>(null);
  const [editorName, setEditorName] = createSignal<string | null>(null);

  createEffect(
    () => props.createdBy,
    (id) => {
      if (!id) {
        setAuthorName(null);
        return;
      }
      const cached = peekAuthorName(id);
      if (cached !== undefined) {
        setAuthorName(cached);
        return;
      }
      setAuthorName(null);
      let cancelled = false;
      getAuthorName(id)
        .then((name) => {
          if (!cancelled) setAuthorName(name);
        })
        .catch(() => {
          if (!cancelled) setAuthorName(null);
        });
      return () => {
        cancelled = true;
      };
    },
  );

  createEffect(
    () => (props.updatedBy && props.updatedBy !== props.createdBy ? props.updatedBy : null),
    (id) => {
      if (!id) {
        setEditorName(null);
        return;
      }
      const cached = peekAuthorName(id);
      if (cached !== undefined) {
        setEditorName(cached);
        return;
      }
      setEditorName(null);
      let cancelled = false;
      getAuthorName(id)
        .then((name) => {
          if (!cancelled) setEditorName(name);
        })
        .catch(() => {
          if (!cancelled) setEditorName(null);
        });
      return () => {
        cancelled = true;
      };
    },
  );

  const date = () => formatArabicDate(props.updatedAt);

  return (
    <Show when={authorName() || editorName() || date()}>
      <div
        dir="rtl"
        class={`flex min-h-4 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] opacity-60 ${props.class ?? ""}`}
      >
        <Show when={authorName()}>
          <span class="inline-flex items-center gap-1">
            <UserRound size={12} />
            {props.addedLabel ?? "أضافه"}: <b class="font-bold">{authorName()}</b>
          </span>
        </Show>
        <Show when={editorName()}>
          <span class="inline-flex items-center gap-1">
            عدّله: <b class="font-bold">{editorName()}</b>
          </span>
        </Show>
        <Show when={date()}>
          <span class="inline-flex items-center gap-1">
            <Clock size={12} />
            آخر تعديل: {date()}
          </span>
        </Show>
      </div>
    </Show>
  );
}
