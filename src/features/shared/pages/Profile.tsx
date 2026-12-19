import ProfileInfo, {
  CalendarSvg,
  Li,
} from "../components/Profile/ProfileInfo";
import { useUser } from "../context/user";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import Login from "./Login";
import { toast } from "solid-sonner";
import years from "../services/local/years";
import {
  clearDBAfterChangeYear,
  getSubjectsOfflineFirst,
} from "../../quizzes/services/local/indexeddb";

export default function Profile() {
  const { user } = useUser();
  const profileName = createMemo(() => user()?.name ?? "");
  const profileEmail = createMemo(() => user()?.email ?? "");

  onSettled(() => {
    document.documentElement.classList.add(
      localStorage.getItem("theme") || "light",
    );
  });

  const [editingYear, setEditingYear] = createSignal(false);
  const [yearValue, setYearValue] = createSignal(
    localStorage.getItem("year") ?? "",
  );
  const [saving, setSaving] = createSignal(false);

  const saveYear = async () => {
    const previousYear = localStorage.getItem("year");
    const newYear = yearValue();

    setSaving(true);
    localStorage.setItem("year", newYear);
    setSaving(false);

    if (previousYear && previousYear !== newYear) {
      clearDBAfterChangeYear();
      getSubjectsOfflineFirst(newYear); // prefetch subjects for the selected year
      toast.success("تم حذف بيانات السنة القديمة و تحديث السنة");
    } else {
      toast.success("تم تحديث السنة ✓");
    }
    setEditingYear(false);
  };

  return (
    <div class="dark:bg-main-dark bg-darker-light-1 flex h-dvh  flex-col overflow-hidden px-5 pt-14">
      <div class="flex w-full items-center justify-center dark:text-ink-dark">
        <h1 class="flex-1 py-5 text-right text-2xl font-bold tracking-wide dark:text-ink-dark">
          الملف الشخصي
        </h1>
      </div>
      <div class="mb-16 flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto">
        <Show
          when={user()}
          fallback={
            <div class="flex w-full flex-col items-center justify-center gap-5 pt-5 dark:text-ink-dark">
              <Li
                Icon={CalendarSvg()}
                type="السنة"
                value={
                  <Show
                    when={editingYear()}
                    fallback={
                      <div class="flex items-center gap-2">
                        <button
                          onClick={() => setEditingYear(true)}
                          class="text-main text-xs underline"
                        >
                          تعديل
                        </button>
                        <p>{years[yearValue()]?.name ?? "غير محددة"}</p>
                      </div>
                    }
                  >
                    <div class="flex flex-row-reverse items-center gap-2">
                      <select
                        value={yearValue()}
                        onChange={(e) => setYearValue(e.currentTarget.value)}
                        aria-placeholder="اختر السنة"
                        class="text-ink-light focus:ring-main w-auto rounded-xl bg-chip-light px-3 py-1 text-sm outline-none focus:ring-2 dark:bg-chip-dark"
                        dir="rtl"
                      >
                        <For each={Object.entries(years)}>
                          {([key, data]) => (
                            <option value={key} selected={yearValue() === key}>
                              {data.name}
                            </option>
                          )}
                        </For>
                      </select>
                      <button
                        onClick={saveYear}
                        disabled={saving()}
                        class="bg-main rounded-full px-3 py-1 text-xs text-white disabled:opacity-50"
                      >
                        {saving() ? "..." : "حفظ"}
                      </button>
                      <button
                        onClick={() => setEditingYear(false)}
                        class="text-xs text-ink-muted-light"
                      >
                        إلغاء
                      </button>
                    </div>
                  </Show>
                }
              />
              <Login />
            </div>
          }
        >
          <ProfileInfo name={profileName()} email={profileEmail()} />
        </Show>
      </div>
    </div>
  );
}
