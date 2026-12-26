import { Match, Switch } from "solid-js";
import {
  ArrowRight,
  CloudCheck,
  CloudOff,
  CloudSync,
  FileText,
  Redo2,
  Save,
  Undo2,
} from "@lucide/solid";
import Menu from "./DropdownMenu";

export default function EditorHeader(props: {
  seasonId: string;
  seasonName: string;
  status: () => "typing" | "saving" | "saved" | "error";
  dirty: () => boolean;
  localSavedAt: () => number | null;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onBack: () => void;
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  a4Active: boolean;
  onToggleA4: () => void;
  subjectId: string;
  handleFileUpload: (event: Event) => void;
  handleEditDoctorName: () => void;
}) {
  const iconBtn =
    "text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark flex size-9 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 disabled:opacity-30 sm:size-10";
  const statusLabel = () =>
    ({
      typing: "حفظ في قاعدة البيانات",
      saving: "جارٍ الحفظ...",
      saved: "تم الحفظ",
      error: "فشل الحفظ — اضغط للمحاولة",
    })[props.status()];

  return (
    <div
      dir="rtl"
      class="border-line-light dark:border-line-dark bg-surface-light/95 dark:bg-surface-dark/95 relative z-50 w-full shrink-0 border-b shadow-sm backdrop-blur-sm"
    >
      <div class="mx-auto flex max-w-6xl items-center gap-1 px-2 py-1.5">
        <button
          type="button"
          class={iconBtn}
          title="رجوع"
          aria-label="رجوع"
          onClick={props.onBack}
        >
          <ArrowRight size={20} />
        </button>

        <div class="min-w-0 flex-1 px-1">
          <div class="text-ink-light dark:text-ink-dark truncate text-sm font-black">
            {props.seasonName}
          </div>
          <div class="truncate text-[10px] font-bold">
            <Switch
              fallback={
                <span class="text-ink-muted-light dark:text-ink-muted-dark">
                  جاهز للتحرير
                </span>
              }
            >
              <Match when={props.status() === "error"}>
                <span class="text-red-600 dark:text-red-400">
                  فشل الحفظ — اضغط زر الحفظ لإعادة المحاولة
                </span>
              </Match>
              <Match when={props.status() === "saving"}>
                <span class="text-main">جارٍ الحفظ السحابي…</span>
              </Match>
              <Match when={props.dirty()}>
                <span class="text-amber-600 dark:text-amber-400">
                  {props.localSavedAt()
                    ? "محفوظ محلياً · غير مرفوع"
                    : "تغييرات غير محفوظة"}
                </span>
              </Match>
              <Match when={props.status() === "saved"}>
                <span class="text-green-600 dark:text-green-400">
                  تم الحفظ السحابي
                </span>
              </Match>
            </Switch>
          </div>
        </div>

        <button
          type="button"
          title={statusLabel()}
          aria-label={statusLabel()}
          onClick={props.onSave}
          class={`flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-bold transition-all active:scale-95 ${
            props.status() === "error"
              ? "bg-red-500/15 text-red-600 dark:text-red-400"
              : props.dirty() || props.status() === "typing"
                ? "bg-main text-white shadow-sm"
                : props.status() === "saved"
                  ? "bg-green-500/10 text-green-700 dark:text-green-400"
                  : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark"
          }`}
        >
          <Switch>
            <Match when={props.status() == "typing"}>
              <Save size={16} />
              <span class="hidden sm:inline">حفظ</span>
            </Match>
            <Match when={props.status() == "saving"}>
              <CloudSync class="animate-pulse" size={16} />
            </Match>
            <Match when={props.status() == "saved"}>
              <CloudCheck size={16} />
            </Match>
            <Match when={props.status() == "error"}>
              <CloudOff size={16} />
              <span class="hidden sm:inline">إعادة</span>
            </Match>
          </Switch>
        </button>

        <button
          type="button"
          class={iconBtn}
          title="تراجع"
          aria-label="تراجع"
          disabled={!props.canUndo()}
          onClick={props.onUndo}
        >
          <Undo2 size={18} />
        </button>
        <button
          type="button"
          class={iconBtn}
          title="إعادة"
          aria-label="إعادة"
          disabled={!props.canRedo()}
          onClick={props.onRedo}
        >
          <Redo2 size={18} />
        </button>

        <button
          type="button"
          class={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold transition-all active:scale-95 ${
            props.a4Active
              ? "bg-main text-white shadow-sm"
              : "bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:opacity-80"
          }`}
          title="عرض A4"
          aria-label="عرض A4"
          onClick={props.onToggleA4}
        >
          <FileText size={16} />
          <span class="hidden sm:inline">A4</span>
        </button>

        <Menu
          subjectId={props.subjectId}
          seasonId={props.seasonId}
          handleFileUpload={props.handleFileUpload}
          handleEditDoctorName={props.handleEditDoctorName}
          onExportJson={props.onExportJson}
          onExportMarkdown={props.onExportMarkdown}
        />
      </div>
    </div>
  );
}
