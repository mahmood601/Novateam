// The review editor itself: loads AI-generated content (already
// converted to Tiptap JSON via novaToTiptap) and lets the team edit it
// like a Word document — no markdown syntax knowledge required.

import {
  For,
  Loading,
  Show,
  createEffect,
  createMemo,
  createSignal,
  dynamicComponent,
  onCleanup,
  onSettled,
} from "solid-js";
import { Editor, JSONContent } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";
import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { useNavigate, useParams } from "@solidjs/router";
import { toast } from "solid-sonner";
import {
  AlignRight,
  CaseSensitive,
  Check,
  ClipboardPaste,
  Copy,
  FileText,
  Grid2x2Check,
  Mic,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Square,
  TableProperties,
} from "@lucide/solid";

import LoadingSpinner from "@/features/shared/components/Loading";
import { useUser } from "@/features/shared/context/user";
import {
  getLecture,
  updateDoctorName,
  upsertLecture,
} from "@/features/shared/services/lecturesUpdates";
import { getSubjectInfo } from "@/features/shared/services/subjects";
import { debounce } from "@/features/shared/utils/debounce";
import {
  getSeasons,
  syncAndGetSections,
} from "../../quizzes/services/local/indexeddb/sections";
import { uploadLectureImage } from "../../shared/services/r2Upload";
import { useA4Preview } from "../hooks/useA4Preview";
import { useKeyboardToolbar } from "../hooks/usekeyboardToolbar";
import { useLiveDictation } from "../hooks/useLiveDictation";
import { captureTarget as captureAiTarget } from "../lib/aiAssist";
import { clearDraft, loadDraft, saveDraft } from "../lib/draftStore";
import { exportEditorJson, exportEditorMarkdown } from "../lib/editorExport";
import {
  buildErrorMessageAr,
  extractJsonSyntaxLocation,
  extractSchemaErrorLocation,
  findPatternLine,
  formatJsonSyntaxErrorAr,
  formatSchemaErrorAr,
  getLineSnippet,
  getRawErrorMessage,
  type ErrorLocation,
} from "../lib/importErrors";
import { migrateLegacyDiagramNodes } from "../lib/migrateLegacyDiagramNodes";
import "../styles/a4-preview.css";
import "../styles/editor.css";
import "../../../../public/print/paged-print.css";
import { extensionsArr } from "../tiptap/extensions/extensionsArr";
import ImageGripOverlay from "../tiptap/extensions/ImageGripOverlay";
import {
  NOVA_SLICE_MIME,
  looksLikeMarkdown,
  novaCopy,
  novaCut,
  novaPaste,
  novaPasteMarkdown,
  pasteMarkdownText,
} from "../tiptap/extensions/NovaClipboard";
import {
  renderMathPreview,
  setMathEditHandler,
} from "../tiptap/extensions/NovaMath";
import {
  EDIT_SHAPE_TITLE_EVENT,
  setShapeTitle,
  type EditShapeTitleDetail,
} from "../tiptap/extensions/NovaShapes";
import { getCurrentTextDirection } from "../tiptap/extensions/NovaTextDirection";
import TableGripOverlay from "../tiptap/extensions/table/TableGripOverlay";
import {
  findEnclosingCellPos,
  selectCellRange,
  setSelectedCellsAttrs,
} from "../tiptap/extensions/table/tableTransforms";
import A4PreviewOverlay from "./A4PreviewOverlay";
import AiAssistSheet from "./AiAssistSheet";
import EditorHeader from "./EditorHeader";
import {
  cellAlignCommands,
  cellVerticalAlignCommands,
  createInsertItems,
  createTableCommands,
  createToolbarGroups,
  textAlignCommands,
} from "./editorMenus";
import FindReplaceSheet from "./FindReplaceSheet";
import FormatSheet from "./FormatSheet";
import InputSheet, { type InputField, type InputRequest } from "./InputSheet";
import LiveDictationPanel, {
  LiveDictationBanner,
} from "./LiveDictationPanel";
import MenuSheet from "./MenuSheet";

export default function TiptapReviewEditor(props: {
  subjectId: string;
  seasonId: string;
}) {
  let containerRef: any;
  let editor: Editor | undefined;
  let editorDom: HTMLElement | undefined;

  const { height: vvHeight, top: vvTop } = useKeyboardToolbar();
  const [tick, setTick] = createSignal(0); // forces toolbar re-render on selection/content change

  const [insertActive, setInsertActive] = createSignal(false);
  const [formatActive, setFormatActive] = createSignal(false);
  const [tableRowColActive, setTableRowColActive] = createSignal(false);
  const [findActive, setFindActive] = createSignal(false);
  const [aiActive, setAiActive] = createSignal(false);

  // "Select cells" mode: two-tap alternative to mouse drag-to-select on touch.
  const [cellSelectActive, setCellSelectActive] = createSignal(false);
  const [cellSelectAnchor, setCellSelectAnchor] = createSignal<number | null>(
    null,
  );

  const params = useParams();
  const subjectId = () => params.subject ?? "";
  const seasonId = () => params.season ?? "";
  const navigate = useNavigate();

  const seasons = createMemo(() =>
    syncAndGetSections(props.subjectId).then(() => getSeasons(props.subjectId)),
  );
  const seasonName = () =>
    seasons()?.find((s) => String(s.id) === String(seasonId()))?.name ??
    `الفصل ${seasonId()}`;
  const subjectInfo = createMemo(() => getSubjectInfo(props.subjectId));
  const [doctorName, setDoctorName] = createSignal("");
  const lectureNumber = () => {
    const i =
      seasons()?.findIndex((s) => String(s.id) === String(seasonId())) ?? -1;
    return i >= 0 ? i + 1 : undefined;
  };

  const { user, can } = useUser();
  const [raw, setRaw] = createSignal<JSONContent | null>(null);
  const [status, setStatus] = createSignal<
    "typing" | "saving" | "saved" | "error"
  >("typing");
  const [dirty, setDirty] = createSignal(false);
  const [localSavedAt, setLocalSavedAt] = createSignal<number | null>(null);

  const a4 = useA4Preview({
    getEditor: () => editor,
    subjectId: props.subjectId,
    seasonName,
    subjectInfo,
    doctorName,
    lectureNumber,
  });

  const live = useLiveDictation(() => editor);

  // In-app replacement for window.prompt (rendered by InputSheet in the dock).
  const [inputReq, setInputReq] = createSignal<InputRequest | null>(null);
  const askInput = (
    title: string,
    fields: InputField[],
    extra?: {
      dangerLabel?: string;
      onDanger?: () => void;
      submitLabel?: string;
      message?: string;
    },
  ) =>
    new Promise<Record<string, string> | null>((resolve) => {
      setInputReq({
        title,
        fields,
        ...extra,
        resolve: (v) => {
          setInputReq(null);
          resolve(v);
        },
        onDanger: extra?.onDanger
          ? () => {
              setInputReq(null);
              extra.onDanger!();
              resolve(null);
            }
          : undefined,
      });
    });

  const anySheetOpen = () =>
    insertActive() ||
    formatActive() ||
    tableRowColActive() ||
    findActive() ||
    aiActive() ||
    !!inputReq();

  // ── File import (.md / .json) ─────────────────────────────────
  const handleFileUpload = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const reader = new FileReader();

    reader.onerror = async () => {
      const rawError = getRawErrorMessage(reader.error);
      console.error(
        `[TiptapReviewEditor] Failed to read file "${file.name}": ${rawError}`,
        reader.error,
      );
      await askInput("تعذر قراءة الملف", [], {
        message: buildErrorMessageAr(
          file.name,
          "فشلت قراءة محتوى الملف. تأكد من أنه غير تالف وقابل للوصول ثم حاول مرة أخرى.",
        ),
        submitLabel: "حسناً",
      });
    };

    reader.onload = async (e) => {
      if (!editor) {
        console.error(
          `[TiptapReviewEditor] Editor instance is not ready for importing "${file.name}".`,
        );
        await askInput("المحرر غير جاهز", [], {
          message:
            "تعذر استيراد الملف لأن المحرر لم يكتمل تحميله بعد. حاول مرة أخرى بعد لحظات.",
          submitLabel: "حسناً",
        });
        return;
      }

      const rawText =
        typeof e.target?.result === "string" ? e.target.result : "";
      const text = rawText
        .replace(/[\uFEFF\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
        .replace(/\r\n?/g, "\n")
        .replace(/^(?!\s*:::)(.+?\S)[ \t]+:::[ \t]*$/gm, "$1\n:::");

      if (!file.name.toLowerCase().endsWith(".json")) {
        try {
          if (!text.trim()) throw new Error("File is empty");
          const imported = editor.commands.setContent(text, {
            contentType: "markdown",
            emitUpdate: true,
          });
          if (!imported) throw new Error("Markdown import returned false");
        } catch (error) {
          const rawError = getRawErrorMessage(error);
          const firstNonEmptyLine = findPatternLine(text, /\S/);
          const location: ErrorLocation = firstNonEmptyLine
            ? {
                line: firstNonEmptyLine,
                snippet: getLineSnippet(text, firstNonEmptyLine),
              }
            : {};
          console.error(
            `[TiptapReviewEditor] Markdown import failed for "${file.name}"` +
              (location.line ? ` (line ${location.line})` : "") +
              `: ${rawError}`,
            { location, error },
          );
          const reasonAr =
            rawError === "File is empty"
              ? "الملف فارغ ولا يحتوي على نص."
              : "تعذر تحليل محتوى Markdown داخل المحرر.";
          await askInput("تعذر استيراد Markdown", [], {
            message: buildErrorMessageAr(file.name, reasonAr, location),
            submitLabel: "حسناً",
          });
        }
        return;
      }

      let doc: JSONContent | null = null;
      let errorTitleAr = "ملف JSON غير صالح";
      let errorReasonAr = "تعذر التحقق من بنية ملف JSON.";
      let errorLocation: ErrorLocation = {};

      try {
        let parsed: any;
        try {
          parsed = JSON.parse(text);
        } catch (parseError) {
          errorTitleAr = "خطأ في صيغة JSON";
          errorLocation = extractJsonSyntaxLocation(parseError, text);
          errorReasonAr = formatJsonSyntaxErrorAr(
            getRawErrorMessage(parseError),
          );
          throw parseError;
        }

        const candidate =
          parsed?.type === "doc"
            ? parsed
            : (parsed?.content?.raw ?? parsed?.raw ?? parsed?.content);

        if (!candidate || typeof candidate !== "object") {
          errorTitleAr = "بنية JSON غير متوافقة";
          const foundType = candidate === null ? "null" : typeof candidate;
          const firstLine = findPatternLine(text, /\S/);
          errorLocation = firstLine
            ? { line: firstLine, snippet: getLineSnippet(text, firstLine) }
            : {};
          errorReasonAr = `لم يُعثر على كائن مستند في الجذر أو داخل (content.raw / raw / content). نوع القيمة الموجودة: ${foundType}.`;
          throw new Error(
            `Invalid document container. Expected an object in root, content.raw, raw, or content; received "${foundType}".`,
          );
        }

        const migrated = migrateLegacyDiagramNodes(candidate) as JSONContent;
        if (migrated?.type !== "doc") {
          errorTitleAr = "نوع المستند غير صالح";
          const line = findPatternLine(text, /"type"\s*:/);
          errorLocation = line
            ? { line, snippet: getLineSnippet(text, line) }
            : {};
          errorReasonAr = `المتوقع أن تكون قيمة "type" هي "doc"، لكن الموجود هو: ${String(migrated?.type ?? "غير محدد")}.`;
          throw new Error(
            `Invalid root node type. Expected "doc", got "${String(migrated?.type ?? "undefined")}".`,
          );
        }

        try {
          editor.schema.nodeFromJSON(migrated).check();
        } catch (schemaError) {
          errorTitleAr = "محتوى غير متوافق مع بنية المحرر";
          errorLocation = extractSchemaErrorLocation(schemaError, text);
          errorReasonAr = formatSchemaErrorAr(getRawErrorMessage(schemaError));
          throw schemaError;
        }

        doc = migrated;
      } catch (error) {
        const rawError = getRawErrorMessage(error);
        const locText = errorLocation.line
          ? ` (line ${errorLocation.line}${errorLocation.column ? `, column ${errorLocation.column}` : ""})`
          : "";
        console.error(
          `[TiptapReviewEditor] JSON import failed for "${file.name}"${locText}: ${rawError}`,
          { fileName: file.name, location: errorLocation, error },
        );
      }

      if (!doc) {
        await askInput(errorTitleAr, [], {
          message: buildErrorMessageAr(file.name, errorReasonAr, errorLocation),
          submitLabel: "حسناً",
        });
        return;
      }

      const res = await askInput("استيراد JSON", [], {
        message:
          "سيستبدل هذا الملف محتوى المحرر الحالي. لن يُحفظ في قاعدة البيانات حتى تضغط زر الحفظ.",
        submitLabel: "استيراد",
      });
      if (!res) return;

      try {
        const applied = editor.commands.setContent(doc, {
          contentType: "json",
          emitUpdate: true,
        });
        if (!applied) {
          throw new Error("editor.commands.setContent returned false for JSON");
        }
      } catch (error) {
        console.error(
          `[TiptapReviewEditor] Applying JSON document failed for "${file.name}": ${getRawErrorMessage(error)}`,
          error,
        );
        await askInput("تعذر تطبيق محتوى JSON", [], {
          message: buildErrorMessageAr(
            file.name,
            "فشل تطبيق المستند داخل المحرر رغم صحة بنيته.",
          ),
          submitLabel: "حسناً",
        });
      }
    };

    reader.readAsText(file);
  };

  // ── Draft & Supabase sync ─────────────────────────────────────
  const handleEditDoctorName = async () => {
    const res = await askInput("اسم الدكتور", [
      { key: "name", label: "الاسم", required: true },
    ]);
    const newName = res?.name?.trim();
    if (newName) {
      await updateDoctorName(
        props.subjectId,
        props.seasonId,
        newName,
        user()?.id,
      );
    }
  };

  const sameContent = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);

  let baseline: string | null = null;
  let lastDraftJson: string | null = null;

  const loadLecture = async () => {
    const content = await getLecture({
      subjectId: subjectId(),
      seasonId: seasonId(),
    });
    setDoctorName(content?.data?.[0]?.doctor_name ?? "");
    const remoteRaw: JSONContent | null =
      content?.data?.[0]?.content?.raw ?? null;
    const remote = remoteRaw ? migrateLegacyDiagramNodes(remoteRaw) : null;

    const draft = await loadDraft(subjectId(), seasonId());
    const draftContent = draft
      ? migrateLegacyDiagramNodes(draft.content)
      : null;

    if (draft && draftContent && !sameContent(draftContent, remote)) {
      const when = new Date(draft.savedAt).toLocaleString("ar");
      let discard = false;
      const res = await askInput("مسودة غير محفوظة", [], {
        message: `وُجدت مسودة محفوظة على هذا الجهاز بتاريخ ${when} تختلف عن النسخة في قاعدة البيانات. هل تريد استعادتها؟`,
        submitLabel: "استعادة المسودة",
        dangerLabel: "تجاهل المسودة",
        onDanger: () => {
          discard = true;
        },
      });

      if (discard) {
        await clearDraft(subjectId(), seasonId());
        lastDraftJson = null;
        setLocalSavedAt(null);
      } else if (res) {
        editor
          ?.chain()
          .setMeta("addToHistory", false)
          .setContent(draftContent, { contentType: "json", emitUpdate: false })
          .run();
        setRaw(draftContent);
        setDirty(true);
        lastDraftJson = JSON.stringify(editor?.getJSON());
        setLocalSavedAt(draft.savedAt);
        return;
      }
    }

    if (!remote) {
      baseline = JSON.stringify(editor?.getJSON());
      return;
    }
    editor
      ?.chain()
      .setMeta("addToHistory", false)
      .setContent(remote, { contentType: "json", emitUpdate: false })
      .run();
    setRaw(remote);
    baseline = JSON.stringify(editor?.getJSON());
  };

  const writeDraftNow = async () => {
    if (!editor || !dirty()) return;
    const content = editor.getJSON();
    const json = JSON.stringify(content);
    if (json === lastDraftJson) return;
    const ok = await saveDraft(subjectId(), seasonId(), content);
    if (ok) {
      lastDraftJson = json;
      setLocalSavedAt(Date.now());
    }
  };
  const debouncedDraft = debounce(writeDraftNow, 800);

  const saveToSupabase = async () => {
    if (!editor) return;
    const canPublish = can("lecture", props.subjectId, "publish");

    const res = await askInput("حفظ في قاعدة البيانات", [], {
      message: canPublish
        ? "سيُحفظ المحتوى فقط ولن يتغيّر وضع النشر. لنشر المحاضرة أو إلغاء نشرها استخدم زر النشر في لوحة التحكم."
        : "سيُحفظ عملك كمسودة بانتظار مراجعة المشرف، ولن يظهر للطلاب قبل اعتماده.",
      submitLabel: "نعم، احفظ",
    });
    if (!res) return;

    setStatus("saving");
    const content = editor.getJSON();
    const { data, error } = await upsertLecture({
      subjectId: props.subjectId,
      seasonId: props.seasonId,
      rawContent: content,
      userId: user()?.id,
      status: canPublish ? undefined : "pending",
    });

    if (error) {
      setStatus("error");
      toast.error(error.message);
      return;
    }
    if (data?.status === "published") {
      toast.success(
        "حُفظت التعديلات ✅ (المحاضرة منشورة وتظهر للطلاب بالتعديل)",
      );
    } else if (data?.status === "pending") {
      toast.success("حُفظت المحاضرة وهي بانتظار مراجعة المشرف ✅");
    } else {
      toast.success("حُفظت كمسودة ✅ — انشرها من لوحة التحكم");
    }
    setDirty(false);
    baseline = JSON.stringify(content);
    lastDraftJson = null;
    await clearDraft(subjectId(), seasonId());
    setLocalSavedAt(null);
    setStatus("saved");
    setTimeout(() => setStatus("typing"), 1500);
  };

  const handleInputChange = () => {
    if (!dirty() && baseline !== null && editor) {
      if (JSON.stringify(editor.getJSON()) === baseline) return;
    }
    setStatus("typing");
    setDirty(true);
    debouncedDraft();
  };

  // ── Media, math & link actions ────────────────────────────────
  const imageFilesOf = (list?: FileList | null) =>
    [...(list ?? [])].filter((f) => f.type.startsWith("image/"));

  const uploadFigures = async (files: File[]) => {
    for (const file of files) {
      const job = uploadLectureImage(file);
      toast.promise(job, {
        loading: "جاري تحويل الصورة ورفعها...",
        success: "تم رفع الصورة",
        error: (e: unknown) => (e instanceof Error ? e.message : "فشل الرفع"),
      });
      try {
        const url = await job;
        editor
          ?.chain()
          .focus()
          .setImage({ src: url, caption: "" } as any)
          .run();
      } catch {
        /* toast already notified user */
      }
    }
  };

  const pickAndUploadImages = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.multiple = true;
    input.style.display = "none";
    input.onchange = () => {
      void uploadFigures(imageFilesOf(input.files));
      input.remove();
    };
    document.body.appendChild(input);
    input.click();
  };

  const addFigure = async () => {
    const res = await askInput("إدراج صورة", [
      {
        key: "url",
        label: "رابط الصورة",
        placeholder: "https://",
        dir: "ltr",
        type: "url",
        required: true,
      },
      { key: "caption", label: "الشرح (اختياري)" },
    ]);
    const url = res?.url?.trim();
    if (url) {
      editor
        ?.chain()
        .focus()
        .setImage({ src: url, caption: res?.caption || "" } as any)
        .run();
    }
  };

  const editMath = async (
    kind: "inline" | "block",
    existing?: { latex: string; pos: number },
  ) => {
    if (!editor) return;
    const editing = !!existing;
    const res = await askInput(
      editing
        ? "تعديل المعادلة"
        : kind === "block"
          ? "معادلة في سطر مستقل"
          : "معادلة داخل السطر",
      [
        {
          key: "latex",
          label: "صيغة LaTeX",
          placeholder: "\\frac{a}{b}",
          value: existing?.latex ?? "",
          dir: "ltr",
          required: true,
          preview: (v) => renderMathPreview(v, kind === "block"),
        },
      ],
      {
        submitLabel: editing ? "حفظ" : "إدراج",
        ...(editing
          ? {
              dangerLabel: "حذف المعادلة",
              onDanger: () => {
                const chain = editor?.chain();
                if (kind === "block")
                  chain?.deleteBlockMath({ pos: existing!.pos }).focus().run();
                else
                  chain?.deleteInlineMath({ pos: existing!.pos }).focus().run();
              },
            }
          : {}),
      },
    );
    const latex = res?.latex?.trim();
    if (!latex) return;
    if (existing) {
      const chain = editor.chain();
      if (kind === "block")
        chain.updateBlockMath({ latex, pos: existing.pos }).focus().run();
      else chain.updateInlineMath({ latex, pos: existing.pos }).focus().run();
    } else if (kind === "block") {
      editor.chain().focus().insertBlockMath({ latex }).run();
    } else {
      editor.chain().focus().insertInlineMath({ latex }).run();
    }
  };

  onCleanup(
    setMathEditHandler(({ kind, latex, pos }) => {
      if (editor?.isEditable) void editMath(kind, { latex, pos });
    }),
  );

  const editLink = async () => {
    if (!editor) return;
    const previousUrl = (editor.getAttributes("link").href as string) ?? "";
    const res = await askInput(
      "رابط",
      [
        {
          key: "url",
          label: "العنوان",
          placeholder: "https://",
          dir: "ltr",
          type: "url",
          value: previousUrl,
          required: true,
        },
      ],
      previousUrl
        ? {
            dangerLabel: "إزالة الرابط",
            onDanger: () =>
              editor?.chain().focus().extendMarkRange("link").unsetLink().run(),
          }
        : undefined,
    );
    const url = res?.url?.trim();
    if (!url) return;
    if (editor.state.selection.empty && !editor.isActive("link")) {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "text",
          text: url,
          marks: [{ type: "link", attrs: { href: url } }],
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: url })
        .run();
    }
  };

  // ── Editor lifecycle ──────────────────────────────────────────
  createEffect(
    () => (anySheetOpen() ? "none" : "text"),
    (inputMode) => {
      editorDom?.setAttribute("inputmode", inputMode);
    },
  );

  onSettled(() => {
    loadLecture();

    const a4Observer = new ResizeObserver(() => {
      if (a4.a4Active()) a4.applyA4Zoom();
      if (editor && (anySheetOpen() || editor.isFocused)) {
        requestAnimationFrame(() => editor?.commands.scrollIntoView());
      }
    });
    a4Observer.observe(containerRef);
    const hostEl = a4.getHostRef();
    if (hostEl) a4Observer.observe(hostEl);

    editor = new Editor({
      element: containerRef,
      content: raw(),
      extensions: [...extensionsArr],
      editorProps: {
        handlePaste: (_view, event) => {
          const clipboard = event.clipboardData;
          const markdown = clipboard?.getData("text/markdown");
          const plainText = clipboard?.getData("text/plain") ?? "";
          const isNovaClipboard = Boolean(
            clipboard?.types.includes(NOVA_SLICE_MIME),
          );
          if (
            editor &&
            !isNovaClipboard &&
            (markdown || looksLikeMarkdown(plainText)) &&
            pasteMarkdownText(editor, markdown || plainText)
          ) {
            return true;
          }
          const files = imageFilesOf(event.clipboardData?.files);
          if (!files.length) return false;
          void uploadFigures(files);
          return true;
        },
        handleDrop: (_view, event) => {
          const files = imageFilesOf(event.dataTransfer?.files);
          if (!files.length) return false;
          void uploadFigures(files);
          return true;
        },
      },
      onTransaction: () => setTick((t) => t + 1),
      onUpdate: () => handleInputChange(),
    });

    const dom = editor.view.dom;
    editorDom = dom;
    dom.setAttribute("inputmode", anySheetOpen() ? "none" : "text");

    const findShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "h")) {
        e.preventDefault();
        setFindActive(true);
      }
    };
    dom.addEventListener("keydown", findShortcut);
    const enableTyping = () => dom.setAttribute("inputmode", "text");
    dom.addEventListener("pointerdown", enableTyping);

    const onEditShapeTitle = async (e: Event) => {
      const { pos, title, label } = (e as CustomEvent<EditShapeTitleDetail>)
        .detail;
      const res = await askInput(
        `عنوان ${label}`,
        [
          {
            key: "title",
            label: "العنوان",
            value: title ?? "",
            placeholder: "اتركه فارغاً لحذف العنوان",
          },
        ],
        { submitLabel: "حفظ" },
      );
      if (res && editor) setShapeTitle(editor, pos, res.title);
    };
    dom.addEventListener(EDIT_SHAPE_TITLE_EVENT, onEditShapeTitle);

    return () => {
      editorDom = undefined;
      a4Observer.disconnect();
      dom.removeEventListener("keydown", findShortcut);
      dom.removeEventListener("pointerdown", enableTyping);
      dom.removeEventListener(EDIT_SHAPE_TITLE_EVENT, onEditShapeTitle);
    };
  });

  onSettled(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") writeDraftNow();
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty()) return;
      writeDraftNow();
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", writeDraftNow);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", writeDraftNow);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  });

  onCleanup(() => {
    writeDraftNow();
    editor?.destroy();
  });

  // ── Toolbar & table selection helpers ─────────────────────────
  const isActive = (name: string) => {
    tick();
    return editor?.isActive(name) ?? false;
  };

  createEffect(
    () => (cellSelectActive() ? tick() : undefined),
    (currentTick) => {
      if (currentTick === undefined || !editor) return;
      if (!editor.isActive("table")) {
        setCellSelectActive(false);
        setCellSelectAnchor(null);
        return;
      }
      if (editor.state.selection instanceof CellSelection) return;
      const cellPos = findEnclosingCellPos(editor);
      if (cellPos === null) return;
      const anchor = cellSelectAnchor();
      if (anchor === null) {
        setCellSelectAnchor(cellPos);
        return;
      }
      if (cellPos === anchor) return;
      selectCellRange(editor, anchor, cellPos);
      setCellSelectAnchor(null);
      setCellSelectActive(false);
    },
  );

  const toolbarGroups = createToolbarGroups(
    () => editor,
    () => void editLink(),
  );
  const tableCommands = createTableCommands(() => editor);
  const getInsertItems = () =>
    createInsertItems({
      getEditor: () => editor,
      onPickAndUploadImages: pickAndUploadImages,
      onAddFigure: () => void addFigure(),
      onEditMath: (kind) => void editMath(kind),
      onCloseInsert: () => setInsertActive(false),
    });

  const isTextAlign = (align: string) => {
    tick();
    if (editor?.isActive("image"))
      return editor.getAttributes("image").align === align;
    return editor?.isActive({ textAlign: align }) ?? false;
  };
  const currentDirection = () => {
    tick();
    return getCurrentTextDirection(editor);
  };
  const currentAlignIcon = () =>
    textAlignCommands.find((item) => isTextAlign(item.align))?.icon ??
    AlignRight;
  const AlignIcon = dynamicComponent(() => currentAlignIcon());

  const tbBtn =
    "text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark active:scale-95 flex size-10 shrink-0 items-center justify-center rounded-xl transition-all";
  const divider = (
    <div class="bg-darker-light-2 dark:bg-lighter-dark-2 mx-1 h-6 w-px shrink-0 self-center" />
  );

  return (
    <div
      style={{ height: `${vvHeight()}px`, top: `${vvTop()}px` }}
      class="bg-main-light dark:bg-main-dark fixed left-0 flex w-full flex-col overflow-hidden"
    >
      <EditorHeader
        seasonId={seasonId()}
        seasonName={seasonName()}
        status={status}
        dirty={dirty}
        localSavedAt={localSavedAt}
        onExportJson={() =>
          exportEditorJson(editor, `${subjectId()}-${seasonId()}.json`)
        }
        onExportMarkdown={() =>
          exportEditorMarkdown(editor, `${subjectId()}-${seasonId()}.md`)
        }
        onBack={() => navigate(-1)}
        onSave={saveToSupabase}
        onUndo={() => editor?.chain().focus().undo().run()}
        onRedo={() => editor?.chain().focus().redo().run()}
        canUndo={() => {
          tick();
          return !!editor?.can().undo();
        }}
        canRedo={() => {
          tick();
          return !!editor?.can().redo();
        }}
        a4Active={a4.a4Active()}
        onToggleA4={() => a4.setA4Active((v) => !v)}
        subjectId={props.subjectId}
        handleFileUpload={handleFileUpload}
        handleEditDoctorName={handleEditDoctorName}
      />

      <div
        class="nova-tiptap-review relative flex min-h-0 w-full flex-1 flex-col"
        dir="rtl"
      >
        <Loading fallback={<LoadingSpinner />}>
          <div
            ref={containerRef}
            class={[
              "nova-tiptap-content dark:bg-main-dark dark:text-main-light min-h-0 flex-1 overflow-auto",
              { hidden: a4.a4Active() },
            ]}
          />
          <div
            ref={a4.setHostRef}
            class={[
              "a4-preview min-h-0 flex-1 overflow-auto",
              { hidden: !a4.a4Active() },
            ]}
            onClick={a4.onA4PageClick}
          />
        </Loading>

        <Show when={a4.a4Active()}>
          <A4PreviewOverlay
            error={a4.a4Error()}
            busy={a4.a4Busy()}
            progress={a4.a4Progress()}
            pagesBuilt={a4.a4PagesBuilt()}
            placeholderDiagrams={a4.a4PlaceholderDiagrams()}
            onTogglePlaceholderDiagrams={() => {
              a4.setA4PlaceholderDiagrams((v) => !v);
              void a4.runA4Preview(false);
            }}
            onExit={() => a4.setA4Active(false)}
            onZoomIn={a4.a4ZoomIn}
            onZoomOut={a4.a4ZoomOut}
          />
        </Show>

        <TableGripOverlay
          editor={() => editor}
          tick={tick}
          visible={() => !anySheetOpen()}
        />

        <ImageGripOverlay
          editor={() => editor}
          tick={tick}
          visible={() => !anySheetOpen() && !a4.a4Active()}
        />
      </div>

      <div
        class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark z-50 flex w-full shrink-0 flex-col border-t shadow-[0_-4px_16px_rgb(0_0_0/0.06)]"
        style={{ "padding-bottom": "env(safe-area-inset-bottom)" }}
        onMouseDown={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest("button") && !t.closest("input,textarea")) {
            e.preventDefault();
          }
        }}
      >
        <LiveDictationBanner status={live.liveStatus()} />

        <Show when={cellSelectActive() && cellSelectAnchor() !== null}>
          <div class="bg-main my-1.5 self-center rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-sm">
            اضغط الخلية الثانية لإتمام التحديد
          </div>
        </Show>

        <Show when={isActive("table") && !anySheetOpen()}>
          <div
            class="border-darker-light-2 dark:border-lighter-dark-2 flex items-center gap-1 overflow-x-auto border-b px-2 py-1"
            style={{ "scrollbar-width": "none" }}
          >
            <For each={cellAlignCommands}>
              {(item) => (
                <button
                  type="button"
                  class={tbBtn}
                  title={item.title}
                  aria-label={item.title}
                  onClick={() =>
                    editor &&
                    setSelectedCellsAttrs(editor, { textAlign: item.align })
                  }
                >
                  <item.icon size={18} />
                </button>
              )}
            </For>
            {divider}
            <For each={cellVerticalAlignCommands}>
              {(item) => (
                <button
                  type="button"
                  class={tbBtn}
                  title={item.title}
                  aria-label={item.title}
                  onClick={() =>
                    editor &&
                    setSelectedCellsAttrs(editor, { verticalAlign: item.align })
                  }
                >
                  <item.icon size={18} />
                </button>
              )}
            </For>
            {divider}
            <button
              type="button"
              class={[tbBtn, { active: cellSelectActive() }]}
              title={
                cellSelectAnchor() !== null
                  ? "اضغط الخلية الثانية"
                  : "تحديد خليتين متجاورتين"
              }
              aria-label="تحديد عدة خلايا"
              onClick={() => {
                setCellSelectActive(!cellSelectActive());
                setCellSelectAnchor(null);
              }}
            >
              <Grid2x2Check size={20} />
            </button>
            <button
              type="button"
              class={tbBtn}
              title="صفوف وأعمدة"
              aria-label="صفوف وأعمدة"
              onClick={() => setTableRowColActive(true)}
            >
              <TableProperties size={20} />
            </button>
          </div>
        </Show>

        <Show when={!anySheetOpen()}>
          <div
            class="flex w-full flex-row items-center gap-0.5 overflow-x-auto px-2 py-1"
            style={{ "scrollbar-width": "none" }}
          >
            <button
              type="button"
              class="bg-main/10 text-main hover:bg-main/20 flex h-10 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-bold transition-all active:scale-95"
              title="إدراج"
              aria-label="إدراج"
              onClick={() => setInsertActive(true)}
            >
              <Plus size={18} />
              <span>إدراج</span>
            </button>
            <button
              type="button"
              class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:bg-darker-light-2 flex h-10 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-bold transition-all active:scale-95 dark:hover:bg-white/10"
              title="تنسيق النص"
              aria-label="تنسيق النص"
              onClick={() => setFormatActive(true)}
            >
              <CaseSensitive size={20} />
              <span>تنسيق</span>
            </button>
            {divider}
            <button
              type="button"
              class={tbBtn}
              title="بحث واستبدال"
              aria-label="بحث واستبدال"
              onClick={() => setFindActive(true)}
            >
              <Search size={18} />
            </button>
            <button
              type="button"
              class="text-main hover:bg-main/15 flex size-10 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95"
              title="مساعد الكتابة (AI)"
              aria-label="مساعد الكتابة"
              onClick={() => {
                if (!editor) return;
                if (!captureAiTarget(editor)) {
                  toast.error("حدّد نصاً في المحرر أولاً");
                  return;
                }
                setAiActive(true);
              }}
            >
              <Sparkles size={18} />
            </button>
            <button
              type="button"
              class={`${tbBtn} relative transition-transform duration-75 ${
                live.liveStatus() === "listening"
                  ? "bg-main ring-main/40 text-white shadow-sm ring-2"
                  : live.liveStatus() === "connecting"
                    ? "bg-main/15 text-main"
                    : ""
              }`}
              style={
                live.liveStatus() === "listening"
                  ? {
                      transform: `scale(${1 + live.liveLevel() * 0.14})`,
                      "box-shadow": `0 0 0 ${Math.round(live.liveLevel() * 8)}px color-mix(in srgb, currentColor 18%, transparent)`,
                    }
                  : undefined
              }
              title={
                live.liveStatus() === "listening"
                  ? "إيقاف الإملاء الصوتي اللحظي"
                  : "إملاء صوتي لحظي في المحرر (Gemini Transcribe Live 1)"
              }
              aria-label={
                live.liveStatus() === "listening"
                  ? "إيقاف الإملاء الصوتي اللحظي"
                  : "إملاء صوتي لحظي"
              }
              onClick={() => void live.toggleLiveDictation()}
            >
              {live.liveStatus() === "listening" ? (
                <Square size={18} />
              ) : (
                <Mic size={20} />
              )}
            </button>

            {divider}
            <button
              type="button"
              class={tbBtn}
              title="قص"
              aria-label="قص"
              onClick={() => editor && novaCut(editor)}
            >
              <Scissors size={20} />
            </button>
            <button
              type="button"
              class={tbBtn}
              title="نسخ"
              aria-label="نسخ"
              onClick={() => editor && novaCopy(editor)}
            >
              <Copy size={20} />
            </button>
            <button
              type="button"
              class={tbBtn}
              title="لصق"
              aria-label="لصق"
              onClick={() => editor && void novaPaste(editor)}
            >
              <ClipboardPaste size={20} />
            </button>
            <button
              type="button"
              class={tbBtn}
              title="لصق Markdown"
              aria-label="لصق Markdown"
              onClick={() => {
                if (!editor) return;
                void novaPasteMarkdown(editor).then((inserted) => {
                  if (!inserted) {
                    toast.error("تعذر قراءة Markdown من الحافظة.");
                  }
                });
              }}
            >
              <FileText size={20} />
            </button>

            <For each={toolbarGroups}>
              {(group) => (
                <>
                  {divider}
                  <For each={group}>
                    {(button) => (
                      <button
                        type="button"
                        class={[tbBtn, { active: isActive(button.activeKey) }]}
                        title={button.title}
                        aria-label={button.title}
                        onClick={button.onClick}
                      >
                        <button.icon size={20} />
                      </button>
                    )}
                  </For>
                </>
              )}
            </For>

            {divider}
            <DropdownMenu>
              <DropdownMenu.Trigger
                type="button"
                class={tbBtn}
                title="محاذاة النص"
                aria-label="محاذاة النص"
              >
                <AlignIcon size={20} />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  class="border-darker-light-2 dark:border-lighter-dark-2 bg-main-light dark:bg-lighter-dark-1 text-header dark:text-main-light z-50 min-w-44 rounded-lg border p-1 shadow-lg"
                  dir="rtl"
                >
                  <For each={textAlignCommands}>
                    {(item) => (
                      <DropdownMenu.Item
                        class="hover:bg-darker-light-1 dark:hover:bg-lighter-dark-2 focus:bg-darker-light-1 dark:focus:bg-lighter-dark-2 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-3 text-right text-sm outline-none"
                        onSelect={() => {
                          if (editor?.isActive("image")) {
                            const cur = editor.getAttributes("image").align;
                            editor
                              .chain()
                              .focus()
                              .updateAttributes("image", {
                                align: cur === item.align ? null : item.align,
                              })
                              .run();
                          } else {
                            editor
                              ?.chain()
                              .focus()
                              .toggleTextAlign(item.align)
                              .run();
                          }
                        }}
                      >
                        <item.icon size={18} />
                        <span class="flex-1">{item.label}</span>
                        <Show when={isTextAlign(item.align)}>
                          <Check
                            size={16}
                            style={{ color: "var(--color-main)" }}
                          />
                        </Show>
                      </DropdownMenu.Item>
                    )}
                  </For>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu>

            {divider}
            <button
              type="button"
              class={[
                tbBtn,
                "min-w-10 px-1.5 text-xs font-semibold",
                { active: currentDirection() === "rtl" },
              ]}
              title="اتجاه النص: من اليمين إلى اليسار (RTL)"
              aria-label="اتجاه النص من اليمين إلى اليسار"
              aria-pressed={currentDirection() === "rtl"}
              onClick={() =>
                editor?.chain().focus().setTextDirection("rtl").run()
              }
            >
              RTL
            </button>
            <button
              type="button"
              class={[
                tbBtn,
                "min-w-10 px-1.5 text-xs font-semibold",
                { active: currentDirection() === "ltr" },
              ]}
              title="اتجاه النص: من اليسار إلى اليمين (LTR)"
              aria-label="اتجاه النص من اليسار إلى اليمين"
              aria-pressed={currentDirection() === "ltr"}
              onClick={() =>
                editor?.chain().focus().setTextDirection("ltr").run()
              }
            >
              LTR
            </button>
          </div>
        </Show>

        <Show when={insertActive()}>
          <div class="flex max-h-[45dvh] w-full flex-col overflow-hidden pb-1">
            <MenuSheet
              title="إدراج"
              onClose={() => setInsertActive(false)}
              items={getInsertItems()}
            />
          </div>
        </Show>

        <Show when={tableRowColActive()}>
          <div class="flex max-h-[45dvh] w-full flex-col overflow-hidden pb-1">
            <MenuSheet
              title="صفوف وأعمدة"
              onClose={() => setTableRowColActive(false)}
              items={tableCommands}
            />
          </div>
        </Show>

        <Show when={formatActive()}>
          <div class="flex max-h-[45dvh] w-full flex-col overflow-hidden pb-1">
            <FormatSheet
              editor={() => editor}
              tick={tick}
              onClose={() => setFormatActive(false)}
            />
          </div>
        </Show>

        <Show when={findActive()}>
          <div class="flex max-h-[45dvh] w-full flex-col overflow-hidden pb-1">
            <FindReplaceSheet
              editor={() => editor}
              tick={tick}
              onClose={() => setFindActive(false)}
            />
          </div>
        </Show>

        <Show when={live.livePanelOpen()}>
          <LiveDictationPanel
            status={live.liveStatus()}
            level={live.liveLevel()}
            value={live.liveTextareaValue()}
            canInsert={Boolean(
              live.liveDraft().trim() || live.liveInterim().trim(),
            )}
            onInput={(value) => {
              live.setLiveDraft(value);
              live.setLiveInterim("");
            }}
            onToggle={() => void live.toggleLiveDictation()}
            onStop={live.stopLiveDictation}
            onInsert={live.insertLiveDraft}
            onClose={live.closeLivePanel}
          />
        </Show>

        <Show when={aiActive()}>
          <div class="flex max-h-[45dvh] w-full flex-col overflow-hidden pb-1">
            <AiAssistSheet
              editor={() => editor}
              onClose={() => setAiActive(false)}
              onOpenSettings={() => navigate("/settings")}
            />
          </div>
        </Show>

        <Show when={inputReq()} keyed>
          {(req) => (
            <div class="flex w-full flex-col overflow-hidden pb-1">
              <InputSheet request={req} />
            </div>
          )}
        </Show>
      </div>
    </div>
  );
}
