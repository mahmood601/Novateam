import {
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  Show,
} from "solid-js";
import { useParams } from "@solidjs/router";
import {
  ArrowRight,
  ChevronLeft,
  ClipboardList,
  Lock,
  PenLine,
  Printer,
} from "@lucide/solid";
import { useUser } from "../../shared/context/user";
import { getSubject } from "../services/manage";

function SubjectIcon(props: { id: string; name: string }) {
  const [brokenFor, setBrokenFor] = createSignal<string | null>(null);
  const broken = () => brokenFor() === props.id;

  return (
    <span class="bg-main flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-sm font-black text-white shadow-sm">
      <Show
        when={!broken()}
        fallback={<span>{props.name.trim().charAt(0) || "؟"}</span>}
      >
        <img
          src={`/subjectsIcons/${props.id}.webp`}
          alt=""
          class="size-full object-cover"
          onError={() => setBrokenFor(props.id)}
        />
      </Show>
    </span>
  );
}

export default function SubjectHub() {
  const params = useParams();
  const { can } = useUser();
  const subjectId = () => params.subject ?? "";

  // Solid 2.0 async memo (falls back gracefully to subjectId if offline/loading)
  const subject = createMemo(() => getSubject(subjectId()));

  // Show only what this admin may do in THIS subject (Postgres enforces it too)
  const canQuiz = createMemo(() => can("quiz", subjectId(), "contribute"));
  const canLecture = createMemo(() =>
    can("lecture", subjectId(), "contribute"),
  );
  const hasAccess = createMemo(() => canQuiz() || canLecture());

  const actions = createMemo(() =>
    [
      canQuiz()
        ? {
            href: `/dashboard/${subjectId()}/edit-quiz`,
            title: "إدارة الأسئلة",
            description: "الأسئلة، المقالات، والمقترحات",
            icon: ClipboardList,
            iconClass: "bg-main/10 text-main",
            hoverClass: "hover:border-main/50 hover:bg-main/5 dark:hover:bg-main/10",
          }
        : null,
      canLecture()
        ? {
            href: `/dashboard/${subjectId()}/edit-lecture`,
            title: "محرر المحاضرات",
            description: "تنسيق المحتوى النظري للمادة",
            icon: PenLine,
            iconClass:
              "bg-fuchsia-500/10 text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300",
            hoverClass:
              "hover:border-fuchsia-300/70 hover:bg-fuchsia-500/5 dark:hover:border-fuchsia-700/70 dark:hover:bg-fuchsia-400/10",
          }
        : null,
      {
        href: `/dashboard/${subjectId()}/print`,
        title: "مركز الطباعة",
        description: "طباعة المحاضرات والأسئلة (PDF)",
        icon: Printer,
        iconClass:
          "bg-teal-500/10 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300",
        hoverClass:
          "hover:border-teal-300/70 hover:bg-teal-500/5 dark:hover:border-teal-700/70 dark:hover:bg-teal-400/10",
      },
    ].filter((a): a is NonNullable<typeof a> => a !== null),
  );

  return (
    <div class="bg-base-light dark:bg-base-dark h-dvh px-4" dir="rtl">
      <div class="mx-auto flex h-full max-w-lg flex-col gap-3 overflow-hidden pt-20 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        {/* البطاقة الرئيسية الموحدة */}
        <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex min-h-0 flex-col overflow-hidden rounded-3xl border p-4 shadow-sm">
          {/* رأس البطاقة: زر الرجوع + أيقونة المادة + الاسم + شارات الصلاحيات */}
          <div class="border-line-light dark:border-line-dark mb-4 flex shrink-0 items-center gap-3 border-b pb-4">
            <a
              href="/dashboard"
              aria-label="العودة إلى لوحة التحكم"
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark flex size-9 shrink-0 items-center justify-center rounded-xl transition-opacity hover:opacity-80 active:scale-95"
            >
              <ArrowRight class="size-4" />
            </a>

            <SubjectIcon id={subjectId()} name={subject()?.name ?? subjectId()} />

            <div class="min-w-0 flex-1">
              <p class="text-ink-muted-light dark:text-ink-muted-dark text-[10px] font-bold">
                المادة
              </p>
              <h1 class="text-ink-light dark:text-ink-dark truncate text-base font-black">
                <Errored fallback={subjectId()}>
                  <Loading fallback={subjectId()}>
                    {subject()?.name ?? subjectId()}
                  </Loading>
                </Errored>
              </h1>
              <Show when={hasAccess()}>
                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <Show when={canQuiz()}>
                    <span class="bg-main/10 text-main rounded-md px-1.5 py-0.5 text-[10px] font-bold">
                      أسئلة
                    </span>
                  </Show>
                  <Show when={canLecture()}>
                    <span class="rounded-md bg-fuchsia-500/10 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300">
                      محاضرات
                    </span>
                  </Show>
                </div>
              </Show>
            </div>
          </div>

          {/* قائمة الأدوات أو رسالة عدم وجود صلاحية */}
          <Show
            when={hasAccess()}
            fallback={
              <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-3 py-10 text-center">
                <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                  <Lock class="size-5 opacity-70" />
                </div>
                <p class="text-sm font-medium">
                  لم تُمنح صلاحية على هذه المادة
                </p>
                <a
                  href="/dashboard"
                  class="bg-main/10 text-main hover:bg-main/20 rounded-full px-4 py-1.5 text-xs font-bold transition-colors"
                >
                  العودة إلى المواد
                </a>
              </div>
            }
          >
            <nav aria-label="أدوات المادة" class="flex flex-col gap-2.5">
              <For each={actions()}>
                {(action) => {
                  const Icon = action.icon;
                  return (
                    <a
                      href={action.href}
                      class={[
                        "group border-line-light bg-base-light dark:border-line-dark dark:bg-base-dark flex items-center gap-3.5 rounded-2xl border p-4 text-right transition-all hover:shadow-sm active:scale-[0.99]",
                        action.hoverClass,
                      ]}
                    >
                      <span
                        class={[
                          "flex size-11 shrink-0 items-center justify-center rounded-2xl transition-transform group-hover:scale-105",
                          action.iconClass,
                        ]}
                      >
                        <Icon class="size-5" />
                      </span>
                      <div class="min-w-0 flex-1">
                        <p class="text-ink-light dark:text-ink-dark text-sm font-black">
                          {action.title}
                        </p>
                        <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-xs">
                          {action.description}
                        </p>
                      </div>
                      <ChevronLeft class="group-hover:text-main size-4 shrink-0 text-slate-300 transition-transform group-hover:-translate-x-0.5 dark:text-slate-600" />
                    </a>
                  );
                }}
              </For>
            </nav>
          </Show>
        </section>
      </div>
    </div>
  );
}