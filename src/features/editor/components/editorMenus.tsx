import { For, Show } from "solid-js";
import type { Editor } from "@tiptap/core";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Bold,
  Box,
  ChartNoAxesCombined,
  Columns3,
  Copy,
  Eraser,
  Image,
  ImageUp,
  Images,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListOrdered,
  Plus,
  Rows3,
  SeparatorHorizontal,
  Shapes,
  Sigma,
  StickyNote,
  Strikethrough,
  Table2,
  TableCellsMerge,
  TableProperties,
  Trash2,
  Underline,
} from "@lucide/solid";
import type { MenuSheetItem } from "./MenuSheet";
import {
  EDIT_SHAPE_TITLE_EVENT,
  NOTE_TYPE_LABELS,
  SHAPE_MENU,
  SUPPORTED_ADMONITION_TYPES,
  addShapeItem,
  currentShapeInfo,
  deleteShapeItem,
  exitShape,
  insertNote,
  insertShape,
  removeShape,
  setNoteType,
} from "../tiptap/extensions/NovaShapes";
import {
  clearSelectedCellsContent,
  duplicateCurrentColumn,
  duplicateCurrentRow,
} from "../tiptap/extensions/table/tableTransforms";
import type {
  CellTextAlign,
  CellVerticalAlign,
} from "../tiptap/extensions/table/TableCellAttributes";
import { TablePickerPanel } from "../tiptap/extensions/table/TableGridPicker";

// MS Word–style "insert table" grid picker
const TABLE_PICKER_MAX_ROWS = 8;
const TABLE_PICKER_MAX_COLS = 10;

export type ToolbarButton = {
  icon: any;
  title: string;
  activeKey: string;
  onClick: () => void;
};

export const textAlignCommands: {
  icon: any;
  label: string;
  align: "right" | "center" | "left" | "justify";
}[] = [
  { icon: AlignRight, label: "محاذاة يمين", align: "right" },
  { icon: AlignCenter, label: "محاذاة وسط", align: "center" },
  { icon: AlignLeft, label: "محاذاة يسار", align: "left" },
  { icon: AlignJustify, label: "ضبط", align: "justify" },
];

export const cellAlignCommands: {
  icon: any;
  title: string;
  align: CellTextAlign;
}[] = [
  { icon: AlignLeft, title: "محاذاة لليسار", align: "left" },
  { icon: AlignCenter, title: "توسيط", align: "center" },
  { icon: AlignRight, title: "محاذاة لليمين", align: "right" },
  { icon: AlignJustify, title: "ضبط", align: "justify" },
];

export const cellVerticalAlignCommands: {
  icon: any;
  title: string;
  align: CellVerticalAlign;
}[] = [
  { icon: AlignVerticalJustifyStart, title: "محاذاة للأعلى", align: "top" },
  {
    icon: AlignVerticalJustifyCenter,
    title: "محاذاة للمنتصف",
    align: "middle",
  },
  { icon: AlignVerticalJustifyEnd, title: "محاذاة للأسفل", align: "bottom" },
];

export function createToolbarGroups(
  getEditor: () => Editor | undefined,
  onEditLink: () => void,
): ToolbarButton[][] {
  return [
    [
      {
        icon: Bold,
        title: "غامق",
        activeKey: "bold",
        onClick: () => getEditor()?.chain().focus().toggleBold().run(),
      },
      {
        icon: Italic,
        title: "مائل",
        activeKey: "italic",
        onClick: () => getEditor()?.chain().focus().toggleItalic().run(),
      },
      {
        icon: Underline,
        title: "تسطير",
        activeKey: "underline",
        onClick: () => getEditor()?.chain().focus().toggleUnderline().run(),
      },
      {
        icon: Strikethrough,
        title: "يتوسطه خط",
        activeKey: "strike",
        onClick: () => getEditor()?.chain().focus().toggleStrike().run(),
      },
    ],
    [
      {
        icon: List,
        title: "قائمة نقطية",
        activeKey: "bulletList",
        onClick: () => getEditor()?.chain().focus().toggleBulletList().run(),
      },
      {
        icon: ListOrdered,
        title: "قائمة مرقمة",
        activeKey: "orderedList",
        onClick: () => getEditor()?.chain().focus().toggleOrderedList().run(),
      },
      {
        icon: IndentDecrease,
        title: "تقليل المسافة البادئة",
        activeKey: "outdent",
        onClick: () =>
          getEditor()?.chain().focus().liftListItem("listItem").run(),
      },
      {
        icon: IndentIncrease,
        title: "زيادة المسافة البادئة",
        activeKey: "indent",
        onClick: () =>
          getEditor()?.chain().focus().sinkListItem("listItem").run(),
      },
    ],
    [
      {
        icon: Link,
        title: "رابط",
        activeKey: "link",
        onClick: onEditLink,
      },
    ],
  ];
}

export function createTableCommands(
  getEditor: () => Editor | undefined,
): MenuSheetItem[] {
  return [
    {
      id: "add-row-before",
      icon: Plus,
      label: "+ صف أعلى",
      onClick: () => getEditor()?.chain().focus().addRowBefore().run(),
    },
    {
      id: "add-row-after",
      icon: Plus,
      label: "+ صف أسفل",
      onClick: () => getEditor()?.chain().focus().addRowAfter().run(),
    },
    {
      id: "delete-row",
      icon: Trash2,
      label: "− حذف الصف",
      onClick: () => getEditor()?.chain().focus().deleteRow().run(),
    },
    {
      id: "add-col-before",
      icon: Plus,
      label: "+ عمود قبل",
      onClick: () => getEditor()?.chain().focus().addColumnBefore().run(),
    },
    {
      id: "add-col-after",
      icon: Plus,
      label: "+ عمود بعد",
      onClick: () => getEditor()?.chain().focus().addColumnAfter().run(),
    },
    {
      id: "delete-col",
      icon: Trash2,
      label: "− حذف العمود",
      onClick: () => getEditor()?.chain().focus().deleteColumn().run(),
    },
    {
      id: "merge-split",
      icon: TableCellsMerge,
      label: "دمج / فصل",
      onClick: () => getEditor()?.chain().focus().mergeOrSplit().run(),
    },
    {
      id: "duplicate-row",
      icon: Copy,
      label: "تكرار الصف",
      onClick: () => {
        const editor = getEditor();
        if (editor) duplicateCurrentRow(editor);
      },
    },
    {
      id: "duplicate-col",
      icon: Copy,
      label: "تكرار العمود",
      onClick: () => {
        const editor = getEditor();
        if (editor) duplicateCurrentColumn(editor);
      },
    },
    {
      id: "clear-content",
      icon: Eraser,
      label: "مسح المحتوى",
      onClick: () => {
        const editor = getEditor();
        if (editor) clearSelectedCellsContent(editor);
      },
    },
    {
      id: "header-row",
      icon: Rows3,
      label: "صف العنوان",
      onClick: () => getEditor()?.chain().focus().toggleHeaderRow().run(),
    },
    {
      id: "header-col",
      icon: Columns3,
      label: "عمود العنوان",
      onClick: () => getEditor()?.chain().focus().toggleHeaderColumn().run(),
    },
    {
      id: "header-cell",
      icon: TableProperties,
      label: "خلية عنوان",
      onClick: () => getEditor()?.chain().focus().toggleHeaderCell().run(),
    },
    {
      id: "delete-table",
      icon: Trash2,
      label: "حذف الجدول",
      onClick: () => getEditor()?.chain().focus().deleteTable().run(),
    },
  ];
}

export function createInsertItems(options: {
  getEditor: () => Editor | undefined;
  onPickAndUploadImages: () => void;
  onAddFigure: () => void;
  onEditMath: (kind: "inline" | "block") => void;
  onCloseInsert: () => void;
}): MenuSheetItem[] {
  /** Buttons that manage the shape/note the cursor is in (shown only inside one). */
  const manageCurrentShape = (panelProps: { onDone: () => void }) => (
    <Show
      when={(() => {
        const editor = options.getEditor();
        return editor && currentShapeInfo(editor);
      })()}
    >
      <div class="border-t-darker-light-1 dark:border-t-lighter-dark-2 col-span-2 mt-1 border-t-2 pt-2 text-sm opacity-70">
        الشكل أو الملاحظة الحالية
      </div>
      <For
        each={[
          {
            label: "إضافة عنصر بعد الحالي",
            run: () => {
              const editor = options.getEditor();
              if (editor) addShapeItem(editor);
            },
          },
          {
            label: "حذف العنصر الحالي",
            run: () => {
              const editor = options.getEditor();
              if (editor) deleteShapeItem(editor);
            },
          },
          {
            label: "تعديل العنوان",
            run: () => {
              const editor = options.getEditor();
              if (!editor) return;
              const info = currentShapeInfo(editor);
              if (info) {
                editor.view.dom.dispatchEvent(
                  new CustomEvent(EDIT_SHAPE_TITLE_EVENT, { detail: info }),
                );
              }
            },
          },
          {
            label: "الخروج من الشكل",
            run: () => {
              const editor = options.getEditor();
              if (editor) exitShape(editor);
            },
          },
          {
            label: "فك الشكل (إبقاء المحتوى)",
            run: () => {
              const editor = options.getEditor();
              if (editor) removeShape(editor, true);
            },
          },
        ]}
      >
        {(action) => (
          <button
            type="button"
            class="bg-darker-light-1 dark:bg-lighter-dark-2 min-h-11 rounded-lg px-3"
            onClick={() => {
              panelProps.onDone();
              action.run();
            }}
          >
            {action.label}
          </button>
        )}
      </For>
      <button
        type="button"
        class="col-span-2 min-h-11 rounded-lg px-3 text-red-600"
        onClick={() => {
          panelProps.onDone();
          const editor = options.getEditor();
          if (editor) removeShape(editor, false);
        }}
      >
        حذف الشكل كاملاً
      </button>
    </Show>
  );

  return [
    {
      id: "image-upload",
      label: "رفع صورة",
      icon: ImageUp,
      onClick: options.onPickAndUploadImages,
    },
    {
      id: "image",
      label: "صورة (رابط)",
      icon: Image,
      onClick: options.onAddFigure,
    },
    {
      id: "gallery",
      label: "مجموعة صور",
      icon: Images,
      onClick: () => {
        options.getEditor()?.commands.setImageGallery();
      },
    },
    {
      id: "diagram",
      label: "مخطط",
      icon: ChartNoAxesCombined,
      onClick: () => {
        options.getEditor()?.commands.setDiagram();
      },
    },
    {
      id: "math-inline",
      label: "معادلة داخل السطر",
      icon: Sigma,
      onClick: () => options.onEditMath("inline"),
    },
    {
      id: "math-block",
      label: "معادلة مستقلة",
      icon: Sigma,
      onClick: () => options.onEditMath("block"),
    },
    {
      id: "note",
      label: "ملاحظة",
      icon: StickyNote,
      panel: (panelProps) => (
        <div class="grid grid-cols-2 gap-2 p-2" dir="rtl">
          <For each={[...SUPPORTED_ADMONITION_TYPES]}>
            {(type) => (
              <button
                type="button"
                class="bg-darker-light-1 dark:bg-lighter-dark-2 min-h-11 rounded-lg px-3"
                onClick={() => {
                  const editor = options.getEditor();
                  if (!editor) return;
                  insertNote(editor, type);
                  panelProps.onDone();
                }}
              >
                {NOTE_TYPE_LABELS[type]}
              </button>
            )}
          </For>
          <Show
            when={(() => {
              const editor = options.getEditor();
              return editor && currentShapeInfo(editor)?.node === "novaNote";
            })()}
          >
            <div class="border-t-darker-light-1 dark:border-t-lighter-dark-2 col-span-2 mt-1 border-t-2 pt-2 text-sm opacity-70">
              تغيير نوع الملاحظة الحالية
            </div>
            <For each={[...SUPPORTED_ADMONITION_TYPES]}>
              {(type) => (
                <button
                  type="button"
                  class="border-darker-light-1 dark:border-lighter-dark-2 min-h-11 rounded-lg border-2 px-3"
                  onClick={() => {
                    panelProps.onDone();
                    const editor = options.getEditor();
                    if (editor) setNoteType(editor, type);
                  }}
                >
                  {NOTE_TYPE_LABELS[type]}
                </button>
              )}
            </For>
          </Show>
          {manageCurrentShape(panelProps)}
        </div>
      ),
    },
    {
      id: "shapes",
      label: "شكل",
      icon: Shapes,
      panel: (panelProps) => (
        <div class="grid grid-cols-2 gap-2 p-2" dir="rtl">
          <For each={SHAPE_MENU}>
            {(shape) => (
              <button
                type="button"
                class="bg-darker-light-1 dark:bg-lighter-dark-2 min-h-11 rounded-lg px-3"
                onClick={() => {
                  const editor = options.getEditor();
                  if (!editor) return;
                  insertShape(editor, shape.key);
                  panelProps.onDone();
                  const info = currentShapeInfo(editor);
                  if (info) {
                    editor.view.dom.dispatchEvent(
                      new CustomEvent(EDIT_SHAPE_TITLE_EVENT, { detail: info }),
                    );
                  }
                }}
              >
                {shape.label}
              </button>
            )}
          </For>
          {manageCurrentShape(panelProps)}
        </div>
      ),
    },
    {
      id: "table",
      label: "جدول",
      icon: Table2,
      panel: (panelProps) => (
        <TablePickerPanel
          maxRows={TABLE_PICKER_MAX_ROWS}
          maxCols={TABLE_PICKER_MAX_COLS}
          onSelect={(rows, cols) => {
            options
              .getEditor()
              ?.chain()
              .focus()
              .insertTable({ rows, cols, withHeaderRow: false })
              .run();
            panelProps.onDone();
          }}
        />
      ),
    },
    {
      id: "box",
      label: "صندوق",
      icon: Box,
      onClick: () => {
        options.getEditor()?.chain().focus().setBox().run();
      },
    },
    {
      id: "page-break",
      label: "فاصل صفحة",
      icon: SeparatorHorizontal,
      onClick: () => {
        options.getEditor()?.chain().focus().setPageBreak().run();
        options.onCloseInsert();
      },
    },
  ];
}
