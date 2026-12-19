import { useParams } from "@solidjs/router";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  CirclePlay,
  ClipboardList,
  Flame,
  Heart,
  Inbox,
  Play,
} from "@lucide/solid";
import { Tabs } from "@kobalte/core/tabs";
import {
  getFavorites,
  syncAndGetSections,
} from "../../quizzes/services/local/indexeddb";
import { preloadLectureRenderer } from "../../lectures/lib/lectureContentHtml";

// Warms the lecture page chunk (small) as soon as the browser is idle.
const preloadLecturePage = () =>
  void import("../../lectures/pages/LectureViewPage");

export default function SelectMenu() {
  const params = useParams<{ subject: string }>();
  const subject = () => params.subject;

  const sections = createMemo(async () => syncAndGetSections(subject()));
  const favorites = createMemo(() => getFavorites(subject()));

  const seasons = () =>
    sections()
      ?.filter((s) => s.type === "season" && s.name !== "غير مصنف")
      .sort((a, b) => +a.value - +b.value) ?? [];

  const favoriteCount = () => favorites()?.length ?? 0;
  const [activeIndex, setActiveIndex] = createSignal<number | null>(null);

  onSettled(() => {
    const idle =
      (window as any).requestIdleCallback ??
      ((f: () => void) => setTimeout(f, 800));
    idle(preloadLecturePage);
  });

  return (
    <div
      dir="rtl"
      class="bg-main-light dark:bg-main-dark flex h-dvh w-full justify-center overflow-hidden px-4 pt-20"
    >
      <Tabs
        defaultValue="quizzes"
        class="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col"
      >
        {/* Segmented Tab Bar */}
        <Tabs.List class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark relative mb-5 grid w-full shrink-0 grid-cols-2 rounded-2xl border p-1.5 shadow-sm">
          <Tabs.Indicator class="bg-main absolute top-1.5 bottom-1.5 left-0 rounded-2xl shadow-sm transition-all duration-300 ease-out" />
          <Tabs.Trigger
            value="quizzes"
            class="text-ink-soft-light dark:text-ink-soft-dark relative z-10 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors data-[selected]:text-white"
          >
            <ClipboardList class="size-4 shrink-0" />
            <span>أسئلة الدورات</span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="lectures"
            class="text-ink-soft-light dark:text-ink-soft-dark relative z-10 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors data-[selected]:text-white"
          >
            <BookOpen class="size-4 shrink-0" />
            <span>المحاضرات</span>
          </Tabs.Trigger>
        </Tabs.List>

        {/* Quizzes Tab */}
        <Tabs.Content
          value="quizzes"
          class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pt-2 pb-[calc(6rem+env(safe-area-inset-bottom))]"
        >
          {/* Start Quiz */}
          <SectionBox
            text="ابدأ الاختبار"
            subtitle="كل الفصول والدورات مع إمكانية الفلترة داخل الاختبار"
            icon={<Play class="size-5" />}
            iconClass="bg-main/15 text-main"
            index={0}
            activeIndex={activeIndex}
            setActiveIndex={setActiveIndex}
            dropdown={false}
            link={`/${subject()}/quiz`}
          />

          {/* Favorites */}
          <SectionBox
            text="المفضلة"
            subtitle="الأسئلة التي حفظتها للمراجعة لاحقاً"
            badge={favoriteCount() > 0 ? `${favoriteCount()}` : undefined}
            icon={<Heart class="size-5" />}
            iconClass="bg-rose-500/15 text-rose-500"
            index={1}
            activeIndex={activeIndex}
            setActiveIndex={setActiveIndex}
            dropdown={true}
          >
            <Show
              when={favoriteCount() > 0}
              fallback={
                <div class="text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center gap-2 py-4 text-center text-sm">
                  <Inbox class="size-5 opacity-70" />
                  <p>لا توجد أسئلة مفضلة لهذه المادة بعد</p>
                </div>
              }
            >
              <a
                href={`/${subject()}/favorite`}
                class="bg-main inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-95"
              >
                <Heart class="size-4" />
                <span class="tabular-nums">
                  ابدأ مراجعة {favoriteCount()} سؤال بالمفضلة
                </span>
              </a>
            </Show>
          </SectionBox>

          {/* Weak / Hard Questions */}
          <SectionBox
            text="الأسئلة الصعبة"
            subtitle="ركّز على الأسئلة التي أخطأت فيها سابقاً"
            icon={<Flame class="size-5" />}
            iconClass="bg-amber-500/15 text-amber-500"
            index={2}
            activeIndex={activeIndex}
            setActiveIndex={setActiveIndex}
            dropdown={false}
            link={`/${subject()}/weak`}
          />
        </Tabs.Content>

        {/* Lectures Tab */}
        <Tabs.Content
          value="lectures"
          class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pt-2 pb-[calc(6rem+env(safe-area-inset-bottom))]"
        >
          <Show
            when={seasons().length > 0}
            fallback={
              <div class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark text-ink-muted-light dark:text-ink-muted-dark flex flex-col items-center justify-center gap-3 rounded-3xl border py-14 text-center">
                <div class="bg-chip-light dark:bg-chip-dark flex size-12 items-center justify-center rounded-2xl">
                  <Inbox class="size-5 opacity-70" />
                </div>
                <p class="text-sm font-medium">لا توجد محاضرات متاحة حالياً</p>
              </div>
            }
          >
            <For each={seasons()}>
              {(section, index) => (
                <a
                  href={`/${subject()}/lectures/${section.id}`}
                  onPointerEnter={preloadLectureRenderer}
                  onTouchStart={preloadLectureRenderer}
                  class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark hover:border-main/60 flex w-full items-center gap-3.5 rounded-2xl border p-4 text-right shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <span class="bg-main/10 text-main flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold tabular-nums">
                    {section.value || index() + 1}
                  </span>
                  <p class="text-ink-light dark:text-ink-dark min-w-0 flex-1 text-sm leading-6 font-bold">
                    {section.name}
                  </p>
                  <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark group-hover:text-main size-5 shrink-0 transition-transform duration-200 group-hover:-translate-x-0.5" />
                </a>
              )}
            </For>
          </Show>
        </Tabs.Content>
      </Tabs>
    </div>
  );
}

// ─── SectionBox ───────────────────────────────────────────────────────────────

function SectionBox(props: {
  text: string;
  subtitle?: string;
  badge?: string;
  icon: any;
  iconClass: string;
  index: number;
  activeIndex: () => number | null;
  setActiveIndex: (i: number | null) => void;
  dropdown: boolean;
  link?: string;
  children?: any;
}) {
  const isActive = () => props.activeIndex() === props.index;

  const content = (
    <div class="flex w-full items-center gap-3.5 text-right">
      <span
        class={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${props.iconClass}`}
      >
        {props.icon}
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <p class="text-ink-light dark:text-ink-dark truncate text-base font-bold">
            {props.text}
          </p>
          <Show when={props.badge}>
            <span class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark rounded-full px-2 py-0.5 text-xs font-bold tabular-nums">
              {props.badge}
            </span>
          </Show>
        </div>
        <Show when={props.subtitle}>
          <p class="text-ink-muted-light dark:text-ink-muted-dark mt-0.5 text-xs leading-5">
            {props.subtitle}
          </p>
        </Show>
      </div>
      <Show
        when={props.dropdown}
        fallback={
          <ChevronLeft class="text-ink-muted-light dark:text-ink-muted-dark group-hover:text-main size-5 shrink-0 transition-transform duration-200 group-hover:-translate-x-0.5" />
        }
      >
        <ChevronDown
          class={`text-ink-muted-light dark:text-ink-muted-dark size-5 shrink-0 transition-transform duration-200 ${
            isActive() ? "rotate-180" : ""
          }`}
        />
      </Show>
    </div>
  );

  return (
    <div class="group bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark hover:border-main/60 w-full overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <Show
        when={!props.dropdown}
        fallback={
          <>
            <button
              type="button"
              onClick={() =>
                props.setActiveIndex(isActive() ? null : props.index)
              }
              class="w-full p-4"
              aria-expanded={isActive()}
            >
              {content}
            </button>
            <div
              class="grid transition-all duration-200 ease-out"
              style={{
                "grid-template-rows": isActive() ? "1fr" : "0fr",
              }}
            >
              <div class="overflow-hidden">
                <div class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark m-3 mt-0 rounded-2xl border p-3">
                  <Show when={isActive()}>{props.children}</Show>
                </div>
              </div>
            </div>
          </>
        }
      >
        <a
          href={props.link!}
          onClick={() => props.setActiveIndex(isActive() ? null : props.index)}
          class="block w-full p-4"
        >
          {content}
        </a>
      </Show>
    </div>
  );
}
