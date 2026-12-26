// The review editor itself: loads AI-generated content (already
// converted to Tiptap JSON via novaToTiptap) and lets the team edit it
// like a Word document — no markdown syntax knowledge required.

import {
  onCleanup,
  onSettled,
  createSignal,
  createEffect,
  untrack,
  createMemo,
  For,
  Match,
  Show,
  Loading,
  Switch,
  dynamicComponent,
} from "solid-js";
import { Editor, JSONContent } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";
import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowRight,
  Bold,
  Box,
  CaseSensitive,
  Check,
  ClipboardPaste,
  CloudCheck,
  CloudOff,
  CloudSync,
  Columns3,
  Copy,
  ChartNoAxesCombined,
  Eraser,
  Search,
  Shapes,
  StickyNote,
  FileText,
  Grid2x2Check,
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
  Redo2,
  Rows3,
  Save,
  Scissors,
  SeparatorHorizontal,
  Strikethrough,
  Table2,
  TableCellsMerge,
  TableProperties,
  Trash2,
  Underline,
  Undo2,
  Sigma,
  Mic,
  Sparkles,
  Square,
  ZoomIn,
  ZoomOut,
} from "@lucide/solid";

import { renderA4Pages } from "../lib/a4Preview";
import { debounce } from "@/features/shared/utils/debounce";
import LoadingSpinner from "@/features/shared/components/Loading";
import { clearDraft, loadDraft, saveDraft } from "../lib/draftStore";
import {
  getLecture,
  upsertLecture,
  updateDoctorName,
} from "@/features/shared/services/lecturesUpdates";
import {
  getSubjectInfo,
  trasnlationMap,
} from "@/features/shared/services/subjects";
import { useUser } from "@/features/shared/context/user";
import { useParams, useNavigate } from "@solidjs/router";

import "../styles/editor.css";
import "../styles/a4-preview.css";
import "../../../../public/print/paged-print.css";
import { extensionsArr } from "../tiptap/extensions/extensionsArr";
import { getCurrentTextDirection } from "../tiptap/extensions/NovaTextDirection";
import {
  renderMathPreview,
  setMathEditHandler,
} from "../tiptap/extensions/NovaMath";
import {
  novaCopy,
  novaCut,
  novaPaste,
  novaPasteMarkdown,
  looksLikeMarkdown,
  pasteMarkdownText,
  NOVA_SLICE_MIME,
} from "../tiptap/extensions/NovaClipboard";
import Menu from "./DropdownMenu";
import { toast } from "solid-sonner";
import { uploadLectureImage } from "../../shared/services/r2Upload";
import {
  syncAndGetSections,
  getSeasons,
} from "../../quizzes/services/local/indexeddb/sections";
import { useKeyboardToolbar } from "../hooks/usekeyboardToolbar";
import MenuSheet, { type MenuSheetItem } from "./MenuSheet";
import FormatSheet from "./FormatSheet";
import FindReplaceSheet from "./FindReplaceSheet";
import AiAssistSheet from "./AiAssistSheet";
import { captureTarget as captureAiTarget } from "../lib/aiAssist";
import { getApiKey } from "../../shared/services/ai";
import {
  startLiveTranscribe,
  type LiveTranscribeSession,
  type LiveTranscribeStatus,
} from "../../shared/services/ai/providers/geminiLiveTranscribe";
import InputSheet, { type InputField, type InputRequest } from "./InputSheet";
import {
  EDIT_SHAPE_TITLE_EVENT,
  SHAPE_MENU,
  addShapeItem,
  currentShapeInfo,
  deleteShapeItem,
  exitShape,
  insertNote,
  insertShape,
  NOTE_TYPE_LABELS,
  removeShape,
  setNoteType,
  setShapeTitle,
  SUPPORTED_ADMONITION_TYPES,
  type EditShapeTitleDetail,
} from "../tiptap/extensions/NovaShapes";
import TableGripOverlay from "../tiptap/extensions/table/TableGripOverlay";
import ImageGripOverlay from "../tiptap/extensions/ImageGripOverlay";
import {
  clearSelectedCellsContent,
  duplicateCurrentColumn,
  duplicateCurrentRow,
  findEnclosingCellPos,
  selectCellRange,
  setSelectedCellsAttrs,
} from "../tiptap/extensions/table/tableTransforms";
import type {
  CellTextAlign,
  CellVerticalAlign,
} from "../tiptap/extensions/table/TableCellAttributes";
import { TablePickerPanel } from "../tiptap/extensions/table/TableGridPicker";

export default function TiptapReviewEditor(props: {
  subjectId: string;
  seasonId: string;
}) {
  const migrateLegacyDiagramNodes = <T,>(value: T): T => {
    if (Array.isArray(value)) {
      return value.map((item) => migrateLegacyDiagramNodes(item)) as T;
    }

    if (value && typeof value === "object") {
      const next: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(
        value as Record<string, unknown>,
      )) {
        next[key] = migrateLegacyDiagramNodes(child);
      }
      if (next.type === "mermaid") {
        next.type = "diagram";
      }
      return next as T;
    }

    return value;
  };

  let containerRef: any;
  let editor: Editor | undefined;
  const { height: vvHeight, top: vvTop } = useKeyboardToolbar();
  const [tick, setTick] = createSignal(0); // forces toolbar re-render on selection/content change

  // ── A4 preview (real Paged.js pages) ───────────────────────────
  // A4 mode shows the SAME Paged.js output the print page produces, as
  // separate read-only pages. Edit in normal mode, review here.
  const A4_WIDTH_PX = (210 / 25.4) * 96;
  const [a4Active, setA4Active] = createSignal(false);
  const [a4Scale, setA4Scale] = createSignal(1); // user zoom on top of fit-to-width
  const [a4Busy, setA4Busy] = createSignal(false);
  const [a4Error, setA4Error] = createSignal(false);
  const [a4PlaceholderDiagrams, setA4PlaceholderDiagrams] = createSignal(false);
  const [a4Progress, setA4Progress] = createSignal(0);
  const [a4PagesBuilt, setA4PagesBuilt] = createSignal(0);
  let a4HostRef: HTMLDivElement | undefined; // visible preview container
  let a4Cleanup: (() => void) | undefined; // drops the Paged.js styles of the shown pages
  let a4Run = 0; // run id: older runs discard their result

  const applyA4Zoom = () => {
    const pages = a4HostRef?.querySelector<HTMLElement>(".pagedjs_pages");
    if (!a4HostRef || !pages) return;
    const fit = Math.min(1, (a4HostRef.clientWidth - 16) / A4_WIDTH_PX);
    pages.style.setProperty("zoom", String(Math.min(3, fit * a4Scale())));
  };

  const runA4Preview = async (first = false) => {
    if (!editor || !a4HostRef) return;
    const id = ++a4Run;
    // Top-level block that holds the caret: the preview scrolls to its page.
    const caretBlock = editor.state.selection.$from.index(0);
    setA4Busy(true);
    setA4Error(false);
    setA4Progress(0);
    setA4PagesBuilt(0);
    try {
      const res = await renderA4Pages(
        editor,
        {
          headerTitle: seasonName(),
          footerTitle: seasonName(),
          placeholderDiagrams: a4PlaceholderDiagrams(),
          onProgress: (pct, built) => {
            if (id !== a4Run) return;
            setA4Progress(pct);
            setA4PagesBuilt(built);
          },
          cover: {
            subjectName: subjectInfo()?.name ?? "",
            subjectId: props.subjectId,
            lectureTitle: seasonName(),
            doctorName: doctorName(),
            year: trasnlationMap[subjectInfo()?.year_key ?? ""] ?? "",
            semester: trasnlationMap[subjectInfo()?.semester ?? ""] ?? "",
            lectureNumber: lectureNumber(),
          },
        },
        () => id !== a4Run || !a4Active(),
      );
      if (!res || id !== a4Run || !a4HostRef) {
        res?.destroy();
        return;
      }
      const scroll = a4HostRef.scrollTop;
      a4Cleanup?.(); // old pages' styles go away only when the new pages are ready
      a4Cleanup = res.destroy;
      a4HostRef.replaceChildren(res.pages);
      applyA4Zoom();
      a4HostRef.scrollTop = scroll; // keep the reader where they were
      if (first) {
        // First render after opening A4 mode: jump to the caret's page.
        // A block split over several pages appears once per page; the first
        // match is where it starts.
        a4HostRef
          .querySelector<HTMLElement>(`[data-a4-i="${caretBlock}"]`)
          ?.scrollIntoView({ block: "start" });
      }
    } catch (err) {
      console.warn("A4 preview failed", err);
      if (id === a4Run) setA4Error(true);
    } finally {
      if (id === a4Run) setA4Busy(false);
    }
  };

  // Entering A4 mode renders; leaving it (or unmounting) cleans up.
  createEffect(
    () => a4Active(),
    (active) => {
      if (!active) {
        a4HostRef?.replaceChildren();
        setA4Busy(false);
        return;
      }

      untrack(() => {
        void runA4Preview(true);
      });

      return () => {
        a4Run++; // cancel any run in flight
        a4Cleanup?.();
        a4Cleanup = undefined;
      };
    },
  );

  // Zoom buttons / container resize only rescale, no re-pagination.
  createEffect(
    () => (a4Active() ? a4Scale() : undefined),
    (scale) => {
      if (scale !== undefined) applyA4Zoom();
    },
  );

  const a4ZoomIn = () => setA4Scale((s) => Math.min(3, +(s + 0.35).toFixed(2)));
  const a4ZoomOut = () =>
    setA4Scale((s) => Math.max(1, +(s - 0.35).toFixed(2)));

  // Tap a page -> leave A4 mode and put the caret in that block.
  const onA4PageClick = (e: MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-a4-i]");
    if (!el || !editor) return;
    const i = Number(el.getAttribute("data-a4-i"));
    let off: number | null = null;
    editor.state.doc.forEach((_n, o, idx) => {
      if (idx === i) off = o;
    });
    setA4Active(false);
    if (off === null) return;
    const pos = off + 1;
    requestAnimationFrame(() => {
      editor?.chain().focus().setTextSelection(pos).scrollIntoView().run();
    });
  };

  // MS Word–style "insert table" grid picker
  const TABLE_PICKER_MAX_ROWS = 8;
  const TABLE_PICKER_MAX_COLS = 10;

  const [insertActive, setInsertActive] = createSignal(false);
  const [formatActive, setFormatActive] = createSignal(false);
  const [tableRowColActive, setTableRowColActive] = createSignal(false);
  const [findActive, setFindActive] = createSignal(false);
  const [aiActive, setAiActive] = createSignal(false);
  const [liveStatus, setLiveStatus] =
    createSignal<LiveTranscribeStatus>("stopped");
  const [liveInterim, setLiveInterim] = createSignal("");
  const [liveDraft, setLiveDraft] = createSignal("");
  const [liveLevel, setLiveLevel] = createSignal(0);
  const [livePanelOpen, setLivePanelOpen] = createSignal(false);
  let liveSession: LiveTranscribeSession | null = null;
  const liveTextareaValue = createMemo(() =>
    [liveDraft().trim(), liveInterim().trim()].filter(Boolean).join(" "),
  );

  const stopLiveDictation = () => {
    liveSession?.stop();
    liveSession = null;
    setLiveStatus("stopped");
    setLiveInterim("");
    setLiveLevel(0);
  };

  const closeLivePanel = () => {
    stopLiveDictation();
    setLiveDraft("");
    setLivePanelOpen(false);
  };

  const insertLiveDraft = () => {
    const combined = [liveDraft().trim(), liveInterim().trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (!combined) return;
    if (!editor) {
      toast.error("المحرر غير جاهز بعد");
      return;
    }
    editor.chain().focus().insertContent(`${combined} `).run();
    stopLiveDictation();
    setLiveDraft("");
    setLivePanelOpen(false);
    toast.success("تم إدراج النص في المحرر");
  };

  const toggleLiveDictation = async () => {
    if (liveStatus() === "listening" || liveStatus() === "connecting") {
      stopLiveDictation();
      return;
    }
    const key = getApiKey("gemini");
    if (!key) {
      toast.error("أضف مفتاح Gemini في الإعدادات لاستخدام الإملاء اللحظي");
      return;
    }
    setLivePanelOpen(true);
    liveSession = await startLiveTranscribe({
      apiKey: key,
      mode: "SMART",
      languageCodes: ["ar-EG", "en-US"], // أو ["ar-EG", "en-US"] عند خلط المصطلحات الطبية
      onStatus: (status) => {
        setLiveStatus(status);
        if (status === "stopped" || status === "error") {
          liveSession = null;
          setLiveInterim("");
          setLiveLevel(0);
        }
      },
      onLevel: (level) => setLiveLevel(level),
      onInterim: (interim) => setLiveInterim(interim),
      onFinal: (finalText) => {
        const clean = finalText.trim();
        if (!clean) return;
        setLiveDraft((prev) =>
          prev.trim() ? `${prev.trim()} ${clean}` : clean,
        );
      },
      onError: (msg) => toast.error(msg),
    });
  };

  onCleanup(() => stopLiveDictation());

  // "Select cells" mode: two-tap alternative to drag-to-select, which
  // prosemirror-tables only wires up for mouse `mousedown`+drag and
  // doesn't fire reliably from a touch drag on Android. First tap while
  // active sets the anchor cell; the next tap on a *different* cell
  // builds a rectangular CellSelection between them and turns the mode
  // back off, ready to use (e.g. with the table formatting controls in
  // FormatSheet).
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

  // Data for the A4 preview's cover page (same fields the print page uses).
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
  // true while the editor holds changes that are NOT in Supabase yet.
  const [dirty, setDirty] = createSignal(false);
  const [localSavedAt, setLocalSavedAt] = createSignal<number | null>(null);

  // One picker for both formats: .md is converted, .json is imported as a
  // Tiptap document (the same file the "تصدير JSON" menu item produces).
  type ErrorLocation = {
    line?: number;
    column?: number;
    snippet?: string;
  };

  const getRawErrorMessage = (error: unknown): string => {
    if (error instanceof Error) return error.message || error.name;
    return typeof error === "string" ? error : "Unknown error";
  };

  const truncateLine = (line: string, maxLength = 120): string =>
    line.length > maxLength ? `${line.slice(0, maxLength)}…` : line;

  const getLineSnippet = (
    text: string,
    lineNumber: number,
    radius = 1,
  ): string | undefined => {
    const lines = text.split(/\r?\n/);
    if (lineNumber < 1 || lineNumber > lines.length) return undefined;

    const start = Math.max(1, lineNumber - radius);
    const end = Math.min(lines.length, lineNumber + radius);

    const excerpt: string[] = [];
    for (let i = start; i <= end; i++) {
      const marker = i === lineNumber ? ">" : " ";
      excerpt.push(`${marker} ${i} | ${truncateLine(lines[i - 1])}`);
    }
    return excerpt.join("\n");
  };

  const getLineAndColumnFromPosition = (
    text: string,
    position: number,
  ): { line: number; column: number } => {
    const safePos = Math.max(0, Math.min(position, text.length));
    const before = text.slice(0, safePos);
    const lines = before.split(/\r?\n/);
    return {
      line: lines.length,
      column: lines[lines.length - 1].length + 1,
    };
  };

  const findPatternLine = (text: string, regex: RegExp): number | undefined => {
    const match = regex.exec(text);
    if (!match || match.index === undefined) return undefined;
    return getLineAndColumnFromPosition(text, match.index).line;
  };

  const extractJsonSyntaxLocation = (
    error: unknown,
    text: string,
  ): ErrorLocation => {
    const message = getRawErrorMessage(error);

    // Firefox / some Chromium versions: "at line X column Y"
    const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    if (lineColMatch) {
      const line = Number(lineColMatch[1]);
      const column = Number(lineColMatch[2]);
      return { line, column, snippet: getLineSnippet(text, line) };
    }

    // V8 / Chrome: "at position N"
    const posMatch = message.match(/position\s+(\d+)/i);
    if (posMatch) {
      const position = Number(posMatch[1]);
      const { line, column } = getLineAndColumnFromPosition(text, position);
      return { line, column, snippet: getLineSnippet(text, line) };
    }

    return {};
  };

  const extractSchemaErrorLocation = (
    error: unknown,
    text: string,
  ): ErrorLocation => {
    const message = getRawErrorMessage(error);

    // Match unknown node/mark or invalid content errors from ProseMirror
    const typeMatch = message.match(
      /(?:Unknown node type|Unknown mark type|Invalid content for node)\s*:\s*([a-zA-Z0-9_-]+)/i,
    );
    if (!typeMatch) return {};

    const escapedName = typeMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const line = findPatternLine(
      text,
      new RegExp(`"type"\\s*:\\s*"${escapedName}"`),
    );
    if (!line) return {};

    return { line, snippet: getLineSnippet(text, line) };
  };

  const formatJsonSyntaxErrorAr = (rawMessage: string): string => {
    if (/Unexpected end of JSON input/i.test(rawMessage)) {
      return "نهاية غير متوقعة للملف (قد يكون قوس الإغلاق مفقوداً أو الملف مقطوعاً).";
    }
    const unexpectedToken = rawMessage.match(/Unexpected token\s+([^\s]+)/i);
    if (unexpectedToken) {
      return `رمز غير متوقع في بنية الملف: ${unexpectedToken[1]}`;
    }
    if (/Expected property name/i.test(rawMessage)) {
      return "يُتوقع اسم خاصية بين علامتي تنصيص مزدوجتين.";
    }
    if (/Expected ',' or '}'/i.test(rawMessage)) {
      return "فاصلة (,) أو قوس إغلاق (}) مفقود داخل الكائن.";
    }
    if (/Expected ',' or ']'/i.test(rawMessage)) {
      return "فاصلة (,) أو قوس إغلاق (]) مفقود داخل المصفوفة.";
    }
    return "خطأ في صيغة ملف JSON.";
  };

  const formatSchemaErrorAr = (rawMessage: string): string => {
    const unknownNode = rawMessage.match(/Unknown node type:\s*([^\s]+)/i);
    if (unknownNode) {
      return `نوع عقدة غير مدعوم في المحرر: ${unknownNode[1]}`;
    }
    const unknownMark = rawMessage.match(/Unknown mark type:\s*([^\s]+)/i);
    if (unknownMark) {
      return `نوع تنسيق (mark) غير مدعوم في المحرر: ${unknownMark[1]}`;
    }
    const invalidContent = rawMessage.match(
      /Invalid content for node\s*([^:]+)/i,
    );
    if (invalidContent) {
      return `محتوى غير صالح داخل العقدة: ${invalidContent[1].trim()}`;
    }
    return "محتوى المستند غير متوافق مع مخطط المحرر.";
  };

  const buildErrorMessageAr = (
    fileName: string,
    reasonAr: string,
    location: ErrorLocation = {},
  ): string => {
    const parts = [`الملف: ${fileName}`, `السبب: ${reasonAr}`];

    if (location.line) {
      const colPart = location.column ? `، العمود: ${location.column}` : "";
      parts.push(`الموقع: السطر ${location.line}${colPart}`);
    }
    if (location.snippet) {
      parts.push(`مقطع من المحتوى:\n${location.snippet}`);
    }

    return parts.join("\n");
  };

  const handleFileUpload = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ""; // lets the same file be picked again later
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
        // إذا التصقت ::: بنهاية سطر عادي، نفصلها لسطر مستقل (دون المساس بأسطر :::pagebreak :::)
        .replace(/^(?!\s*:::)(.+?\S)[ \t]+:::[ \t]*$/gm, "$1\n:::");

      if (!file.name.toLowerCase().endsWith(".json")) {
        try {
          if (!text.trim()) {
            throw new Error("File is empty");
          }
          const imported = editor.commands.setContent(text, {
            contentType: "markdown",
            emitUpdate: true,
          });
          if (!imported) {
            throw new Error("Markdown import returned false");
          }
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

      // JSON: accept the bare document, or a { content: { raw } } / { raw }
      // wrapper like the one stored in Supabase.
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
          editor.schema.nodeFromJSON(migrated).check(); // throws if invalid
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
          {
            fileName: file.name,
            location: errorLocation,
            error,
          },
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
          emitUpdate: true, // marks dirty + writes the local draft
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

  // Draft bookkeeping, so a draft is only written when the CONTENT changed:
  //  - baseline:      the document as it was when loaded / last saved to
  //                   Supabase. An update that equals it (e.g. a node view
  //                   normalising itself after load) is not a user edit.
  //  - lastDraftJson: what is already stored as the local draft, so an
  //                   identical document is never written twice.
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

    // A local draft that differs from the database means the last session
    // ended before the changes were saved to Supabase.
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
        await clearDraft(subjectId(), seasonId()); // delete the local save
        lastDraftJson = null;
        setLocalSavedAt(null);
      } else if (res) {
        // emitUpdate: false  → loading is NOT an edit. (In Tiptap 3 setContent
        // emits `update` by default, which used to mark the doc dirty and
        // write a draft on every open.)
        // addToHistory: false → Undo can never roll back past the loaded
        // document (it used to be able to wipe the whole lecture).
        editor
          ?.chain()
          .setMeta("addToHistory", false)
          .setContent(draftContent, {
            contentType: "json",
            emitUpdate: false,
          })
          .run();
        setRaw(draftContent);
        setDirty(true); // differs from the database, so it IS unsaved work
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
      .setMeta("addToHistory", false) // see the draft case above
      .setContent(remote, {
        contentType: "json",
        emitUpdate: false, // loading is not an edit
      })
      .run();
    setRaw(remote);
    baseline = JSON.stringify(editor?.getJSON());
  };

  // ── Local autosave (every edit) ────────────────────────────────
  const writeDraftNow = async () => {
    if (!editor || !dirty()) return;
    const content = editor.getJSON();
    const json = JSON.stringify(content);
    if (json === lastDraftJson) return; // already stored, nothing new to write
    const ok = await saveDraft(subjectId(), seasonId(), content);
    if (ok) {
      lastDraftJson = json;
      setLocalSavedAt(Date.now());
    }
  };
  const debouncedDraft = debounce(writeDraftNow, 800);

  // ── Supabase save (manual, with confirmation) ──────────────────
  const saveToSupabase = async () => {
    if (!editor) return;

    // Saving never publishes. A publisher's save only stores the content
    // (the lecture keeps whatever state it already has; a brand-new lecture
    // starts as a hidden draft). Publishing happens from the dashboard.
    // A contributor's save is still marked "pending" for review.
    const canPublish = can("lecture", props.subjectId, "publish");

    const res = await askInput("حفظ في قاعدة البيانات", [], {
      message: canPublish
        ? "سيُحفظ المحتوى فقط ولن يتغيّر وضع النشر. لنشر المحاضرة أو إلغاء نشرها استخدم زر النشر في لوحة التحكم."
        : "سيُحفظ عملك كمسودة بانتظار مراجعة المشرف، ولن يظهر للطلاب قبل اعتماده.",
      submitLabel: "نعم، احفظ",
    });
    if (!res) return;

    setStatus("saving");
    // Always read the live document: never send a stale/empty snapshot.
    const content = editor.getJSON();
    const { data, error } = await upsertLecture({
      subjectId: props.subjectId,
      seasonId: props.seasonId,
      rawContent: content,
      userId: user()?.id,
      // undefined = leave the publish state alone (see comment above)
      status: canPublish ? undefined : "pending",
    });

    if (error) {
      // The local draft is kept (we return before clearDraft), so nothing is lost.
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
    baseline = JSON.stringify(content); // what is in the database now
    lastDraftJson = null;
    await clearDraft(subjectId(), seasonId());
    setLocalSavedAt(null);
    setStatus("saved");
    setTimeout(() => setStatus("typing"), 1500);
  };

  // Called on every document change (every keystroke). It must stay cheap:
  // serializing the whole document (getJSON + JSON.stringify) per key press
  // is O(document size) and made typing slow in long lectures.
  //  - `raw` is only read once, when the editor is created, so it no longer
  //    needs to follow every edit.
  //  - The full-document comparison is only needed for the FIRST update after
  //    a load/save, to tell a real edit from a node view normalising itself.
  //    Once the document is dirty there is nothing left to decide, so we just
  //    schedule the (debounced) draft write, which serializes lazily.
  const handleInputChange = () => {
    if (!dirty() && baseline !== null && editor) {
      if (JSON.stringify(editor.getJSON()) === baseline) return;
    }
    setStatus("typing");
    setDirty(true);
    debouncedDraft();
  };

  const exportJson = () => {
    if (!editor) return;
    const blob = new Blob([JSON.stringify(editor.getJSON(), null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${subjectId()}-${seasonId()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportMarkdown = () => {
    if (!editor) return;
    const markdown = editor.getMarkdown();
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${subjectId()}-${seasonId()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ── Upload images from the device (WebP conversion + R2 happen inside
  //    uploadLectureImage). Used by the insert menu, paste and drag-drop.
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
        /* the toast above already told the user */
      }
    }
  };

  const pickAndUploadImages = () => {
    // The input must be in the DOM: on iOS Safari a detached input can
    // silently never fire `change`.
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

  /**
   * Insert a formula (no `existing`) or edit/delete the one that was clicked.
   * `kind` is "inline" (inside the text line) or "block" (its own centred line).
   */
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
                // `pos` is passed explicitly: these commands read the editor's
                // CURRENT selection otherwise, and a setNodeSelection earlier in
                // the same chain is not visible to them yet.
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
      // Explicit `pos` (see the note in onDanger above).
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

  // Clicking a formula in the editor opens the same sheet to edit it.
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
      // Nothing selected: insert the URL itself as a link.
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

  /** Buttons that manage the shape/note the cursor is in (shown only inside one). */
  const manageCurrentShape = (panelProps: { onDone: () => void }) => (
    <Show when={editor && currentShapeInfo(editor)}>
      <div class="border-t-darker-light-1 dark:border-t-lighter-dark-2 col-span-2 mt-1 border-t-2 pt-2 text-sm opacity-70">
        الشكل أو الملاحظة الحالية
      </div>
      <For
        each={[
          {
            label: "إضافة عنصر بعد الحالي",
            run: () => addShapeItem(editor!),
          },
          {
            label: "حذف العنصر الحالي",
            run: () => deleteShapeItem(editor!),
          },
          {
            label: "تعديل العنوان",
            run: () => {
              const info = currentShapeInfo(editor!);
              if (info) {
                editor!.view.dom.dispatchEvent(
                  new CustomEvent(EDIT_SHAPE_TITLE_EVENT, { detail: info }),
                );
              }
            },
          },
          {
            label: "الخروج من الشكل",
            run: () => exitShape(editor!),
          },
          {
            label: "فك الشكل (إبقاء المحتوى)",
            run: () => removeShape(editor!, true),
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
          removeShape(editor!, false);
        }}
      >
        حذف الشكل كاملاً
      </button>
    </Show>
  );

  /** Build the insert-menu items. Editor must already exist. */
  const getInsertItems = (): MenuSheetItem[] => [
    {
      id: "image-upload",
      label: "رفع صورة",
      icon: ImageUp,
      onClick: pickAndUploadImages,
    },
    {
      id: "image",
      label: "صورة (رابط)",
      icon: Image,
      onClick: () => {
        void addFigure();
      },
    },
    {
      id: "gallery",
      label: "مجموعة صور",
      icon: Images,
      onClick: () => {
        editor?.commands.setImageGallery();
      },
    },
    {
      id: "diagram",
      label: "مخطط",
      icon: ChartNoAxesCombined,
      onClick: () => {
        editor?.commands.setDiagram();
      },
    },
    {
      id: "math-inline",
      label: "معادلة داخل السطر",
      icon: Sigma,
      onClick: () => {
        void editMath("inline");
      },
    },
    {
      id: "math-block",
      label: "معادلة مستقلة",
      icon: Sigma,
      onClick: () => {
        void editMath("block");
      },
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
                  if (!editor) return;
                  // Created now and left open: type inside it, close it with a
                  // lone ::: + Enter. Its title is optional (tap the header).
                  insertNote(editor, type);
                  panelProps.onDone();
                }}
              >
                {NOTE_TYPE_LABELS[type]}
              </button>
            )}
          </For>
          {/* Inside a note: switch its type, and manage it like a shape. */}
          <Show when={editor && currentShapeInfo(editor)?.node === "novaNote"}>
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
                  if (!editor) return;
                  // The shape is created now and STAYS OPEN (type inside it, close it with a lone ::: + Enter); the title
                  // sheet then opens so the title is optional, not required.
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
                  if (!editor) return;
                  // Created now and left open: type inside it, close it with a
                  // lone ::: + Enter. Its title is optional (tap the header).
                  insertNote(editor, type);
                  panelProps.onDone();
                }}
              >
                {NOTE_TYPE_LABELS[type]}
              </button>
            )}
          </For>
          {/* Inside a note: switch its type, and manage it like a shape. */}
          <Show when={editor && currentShapeInfo(editor)?.node === "novaNote"}>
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
      id: "table",
      label: "جدول",
      icon: Table2,
      panel: (panelProps) => (
        <TablePickerPanel
          maxRows={TABLE_PICKER_MAX_ROWS}
          maxCols={TABLE_PICKER_MAX_COLS}
          onSelect={(rows, cols) => {
            editor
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
        editor?.chain().focus().setBox().run();
      },
    },
    {
      id: "page-break",
      label: "فاصل صفحة",
      icon: SeparatorHorizontal,
      onClick: () => {
        editor?.chain().focus().setPageBreak().run();
        setInsertActive(false);
      },
    },
  ];

  let editorDom: HTMLElement | undefined;

  createEffect(
    () => (anySheetOpen() ? "none" : "text"),
    (inputMode) => {
      editorDom?.setAttribute("inputmode", inputMode);
    },
  );

  onSettled(() => {
    loadLecture();

    // Recompute the A4 fit when the container's width changes (rotation, etc.)
    const a4Observer = new ResizeObserver(() => {
      if (a4Active()) applyA4Zoom();
      // The writing area shrinks when the keyboard or a docked sheet opens:
      // scroll the caret back into view so it is never hidden.
      if (editor && (anySheetOpen() || editor.isFocused)) {
        requestAnimationFrame(() => editor?.commands.scrollIntoView());
      }
    });
    a4Observer.observe(containerRef);
    if (a4HostRef) a4Observer.observe(a4HostRef);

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

    // While a sheet is open the editor stays focused (so the selection and
    // every .focus() command keep working) but must not pop the phone
    // keyboard: inputmode="none" = focused, no virtual keyboard. Tapping
    // the text itself is a deliberate "I want to type", so it switches
    // the keyboard back on.
    const dom = editor.view.dom;
    editorDom = dom;
    dom.setAttribute("inputmode", anySheetOpen() ? "none" : "text");

    // Ctrl/Cmd+F or Ctrl/Cmd+H opens find & replace instead of the browser's.
    const findShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "h")) {
        e.preventDefault();
        setFindActive(true);
      }
    };
    dom.addEventListener("keydown", findShortcut);
    const enableTyping = () => dom.setAttribute("inputmode", "text");
    dom.addEventListener("pointerdown", enableTyping);

    // Tapping a shape's title strip (or the insert menu) asks to edit its
    // title: show the same bottom sheet used for links/images.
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

  // Flush the draft immediately when the tab is hidden/closed (mobile
  // browsers can kill the page before the debounce fires), and warn
  // before leaving with changes that are not in the database yet.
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

  const isActive = (name: string) => {
    tick();
    return editor?.isActive(name) ?? false;
  };

  // Drives "select cells" mode: runs on every transaction (which
  // includes plain cursor moves), and only acts while the mode is on.
  createEffect(
    () => (cellSelectActive() ? tick() : undefined),
    (currentTick) => {
      if (currentTick === undefined || !editor) return;

      if (!editor.isActive("table")) {
        // Selection left the table entirely — bail out of the mode rather
        // than leave a stale anchor from a different table.
        setCellSelectActive(false);
        setCellSelectAnchor(null);
        return;
      }

      // Ignore the transaction we ourselves dispatch below when the range
      // is built — it's already a CellSelection, not a fresh tap.
      if (editor.state.selection instanceof CellSelection) return;

      const cellPos = findEnclosingCellPos(editor);
      if (cellPos === null) return;

      const anchor = cellSelectAnchor();
      if (anchor === null) {
        setCellSelectAnchor(cellPos);
        return;
      }
      if (cellPos === anchor) return; // tapped the same cell again, keep waiting

      selectCellRange(editor, anchor, cellPos);
      setCellSelectAnchor(null);
      setCellSelectActive(false);
    },
  );

  type ToolbarButton = {
    icon: any;
    title: string;
    activeKey: string;
    onClick: () => void;
  };

  // Grouped like Word's ribbon: text style / lists / extras. Groups are
  // separated by a thin divider in the bar.
  const toolbarGroups: ToolbarButton[][] = [
    [
      {
        icon: Bold,
        title: "غامق",
        activeKey: "bold",
        onClick: () => editor?.chain().focus().toggleBold().run(),
      },
      {
        icon: Italic,
        title: "مائل",
        activeKey: "italic",
        onClick: () => editor?.chain().focus().toggleItalic().run(),
      },
      {
        icon: Underline,
        title: "تسطير",
        activeKey: "underline",
        onClick: () => editor?.chain().focus().toggleUnderline().run(),
      },
      {
        icon: Strikethrough,
        title: "يتوسطه خط",
        activeKey: "strike",
        onClick: () => editor?.chain().focus().toggleStrike().run(),
      },
    ],
    [
      {
        icon: List,
        title: "قائمة نقطية",
        activeKey: "bulletList",
        onClick: () => editor?.chain().focus().toggleBulletList().run(),
      },
      {
        icon: ListOrdered,
        title: "قائمة مرقمة",
        activeKey: "orderedList",
        onClick: () => editor?.chain().focus().toggleOrderedList().run(),
      },
      {
        icon: IndentDecrease,
        title: "تقليل المسافة البادئة",
        activeKey: "outdent",
        onClick: () => editor?.chain().focus().liftListItem("listItem").run(),
      },
      {
        icon: IndentIncrease,
        title: "زيادة المسافة البادئة",
        activeKey: "indent",
        onClick: () => editor?.chain().focus().sinkListItem("listItem").run(),
      },
    ],
    [
      {
        icon: Link,
        title: "رابط",
        activeKey: "link",
        onClick: () => void editLink(),
      },
    ],
  ];

  // Document-level text alignment (heading/paragraph), driven by the
  // @tiptap/extension-text-align extension. Shown as a Kobalte dropdown
  // in the floating toolbar rather than a row of buttons — same package
  // already used for the "⋮" menu in DropdownMenu.tsx.
  const textAlignCommands: {
    icon: any;
    label: string;
    align: "right" | "center" | "left" | "justify";
  }[] = [
    { icon: AlignRight, label: "محاذاة يمين", align: "right" },
    { icon: AlignCenter, label: "محاذاة وسط", align: "center" },
    { icon: AlignLeft, label: "محاذاة يسار", align: "left" },
    { icon: AlignJustify, label: "ضبط", align: "justify" },
  ];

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

  // Row/column edit commands, shown via a dedicated sheet (see tableRowColActive
  // below) instead of inline in the table context toolbar.
  const tableCommands: MenuSheetItem[] = [
    {
      id: "add-row-before",
      icon: Plus,
      label: "+ صف أعلى",
      onClick: () => editor?.chain().focus().addRowBefore().run(),
    },
    {
      id: "add-row-after",
      icon: Plus,
      label: "+ صف أسفل",
      onClick: () => editor?.chain().focus().addRowAfter().run(),
    },
    {
      id: "delete-row",
      icon: Trash2,
      label: "− حذف الصف",
      onClick: () => editor?.chain().focus().deleteRow().run(),
    },
    {
      id: "add-col-before",
      icon: Plus,
      label: "+ عمود قبل",
      onClick: () => editor?.chain().focus().addColumnBefore().run(),
    },
    {
      id: "add-col-after",
      icon: Plus,
      label: "+ عمود بعد",
      onClick: () => editor?.chain().focus().addColumnAfter().run(),
    },
    {
      id: "delete-col",
      icon: Trash2,
      label: "− حذف العمود",
      onClick: () => editor?.chain().focus().deleteColumn().run(),
    },
    {
      id: "merge-split",
      icon: TableCellsMerge,
      label: "دمج / فصل",
      onClick: () => editor?.chain().focus().mergeOrSplit().run(),
    },
    {
      id: "duplicate-row",
      icon: Copy,
      label: "تكرار الصف",
      onClick: () => editor && duplicateCurrentRow(editor),
    },
    {
      id: "duplicate-col",
      icon: Copy,
      label: "تكرار العمود",
      onClick: () => editor && duplicateCurrentColumn(editor),
    },
    {
      id: "clear-content",
      icon: Eraser,
      label: "مسح المحتوى",
      onClick: () => editor && clearSelectedCellsContent(editor),
    },
    {
      id: "header-row",
      icon: Rows3,
      label: "صف العنوان",
      onClick: () => editor?.chain().focus().toggleHeaderRow().run(),
    },
    {
      id: "header-col",
      icon: Columns3,
      label: "عمود العنوان",
      onClick: () => editor?.chain().focus().toggleHeaderColumn().run(),
    },
    {
      id: "header-cell",
      icon: TableProperties,
      label: "خلية عنوان",
      onClick: () => editor?.chain().focus().toggleHeaderCell().run(),
    },
    {
      id: "delete-table",
      icon: Trash2,
      label: "حذف الجدول",
      onClick: () => editor?.chain().focus().deleteTable().run(),
    },
  ];

  const cellAlignCommands: {
    icon: any;
    title: string;
    align: CellTextAlign;
  }[] = [
    { icon: AlignLeft, title: "محاذاة لليسار", align: "left" },
    { icon: AlignCenter, title: "توسيط", align: "center" },
    { icon: AlignRight, title: "محاذاة لليمين", align: "right" },
    { icon: AlignJustify, title: "ضبط", align: "justify" },
  ];

  const cellVerticalAlignCommands: {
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

  // Shared look of a toolbar button: 44px touch target.
  const tbBtn =
    "text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark active:scale-95 flex size-10 shrink-0 items-center justify-center rounded-xl transition-all";
  const divider = (
    <div class="bg-darker-light-2 dark:bg-lighter-dark-2 mx-1 h-6 w-px shrink-0 self-center" />
  );

  return (
    // Root is pinned to the visual viewport (area above the keyboard).
    // Everything inside is a normal flex column: header / writing area /
    // bottom dock. Nothing floats over the text any more.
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
        onExportJson={exportJson}
        onExportMarkdown={exportMarkdown}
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
        a4Active={a4Active()}
        onToggleA4={() => setA4Active((v) => !v)}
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
              { hidden: a4Active() },
            ]}
          />
          {/* A4 preview: real Paged.js pages (read-only) */}
          <div
            ref={a4HostRef}
            class={[
              "a4-preview min-h-0 flex-1 overflow-auto",
              { hidden: !a4Active() },
            ]}
            onClick={onA4PageClick}
          />
        </Loading>

        {/* A4 mode: hint + exit pill + zoom controls */}
        <Show when={a4Active()}>
          <div class="pointer-events-none absolute inset-x-0 top-2.5 z-40 flex justify-center px-3">
            <div class="bg-surface-light/95 dark:bg-surface-dark/95 border-line-light dark:border-line-dark pointer-events-auto flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 shadow-md backdrop-blur-sm">
              <span class="text-ink-light dark:text-ink-dark text-[11px] font-bold">
                {a4Error()
                  ? "A4 · تعذّر توليد المعاينة"
                  : a4Busy()
                    ? `A4 · ${a4Progress()}%${a4PagesBuilt() > 0 ? ` (${a4PagesBuilt()} ص)` : ""}`
                    : "معاينة A4 · اضغط على أي فقرة للتعديل"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setA4PlaceholderDiagrams((v) => !v);
                  void runA4Preview(false);
                }}
                aria-pressed={a4PlaceholderDiagrams()}
                class={[
                  "rounded-full border px-2.5 py-1 text-[11px] font-bold transition active:scale-95",
                  a4PlaceholderDiagrams()
                    ? "border-main bg-main/15 text-main"
                    : "border-line-light dark:border-line-dark text-ink-soft-light dark:text-ink-soft-dark bg-transparent",
                ]}
              >
                {a4PlaceholderDiagrams() ? "إظهار المخططات" : "إخفاء المخططات (سريع)"}
              </button>
              <button
                type="button"
                onClick={() => setA4Active(false)}
                class="bg-main rounded-full px-2.5 py-1 text-[11px] font-bold text-white shadow-sm active:scale-95"
              >
                رجوع للتحرير
              </button>
            </div>
          </div>
          <div class="bg-surface-light/95 dark:bg-surface-dark/95 border-line-light dark:border-line-dark absolute inset-e-2.5 top-14 z-40 flex flex-col gap-1 rounded-2xl border p-1 shadow-md backdrop-blur-sm">
            <button
              type="button"
              class="text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark flex size-10 items-center justify-center rounded-xl transition-colors"
              title="تكبير"
              aria-label="تكبير"
              onClick={a4ZoomIn}
            >
              <ZoomIn size={18} />
            </button>
            <button
              type="button"
              class="text-ink-soft-light dark:text-ink-soft-dark hover:bg-chip-light dark:hover:bg-chip-dark flex size-10 items-center justify-center rounded-xl transition-colors"
              title="تصغير"
              aria-label="تصغير"
              onClick={a4ZoomOut}
            >
              <ZoomOut size={18} />
            </button>
          </div>
        </Show>

        {/* Row/column grip overlay: drag to reorder, tap to select */}
        <TableGripOverlay
          editor={() => editor}
          tick={tick}
          visible={() => !anySheetOpen()}
        />

        {/* Selected image: resize handles (finger + mouse) and a % width bar */}
        <ImageGripOverlay
          editor={() => editor}
          tick={tick}
          visible={() => !anySheetOpen() && !a4Active()}
        />
      </div>

      {/* Bottom dock: toolbar and sheets live IN the layout (shrink-0), so
          the writing area above is resized instead of being covered.
          mousedown on a button must not steal focus from the editor,
          otherwise the phone keyboard closes on every tap. */}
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
        {/* Live dictation status banner */}
        <Show
          when={liveStatus() === "connecting" || liveStatus() === "listening"}
        >
          <div class="border-line-light dark:border-line-dark flex items-center justify-center gap-2 border-b px-3 py-1.5">
            <span
              class={`size-2 rounded-full ${
                liveStatus() === "listening"
                  ? "bg-main animate-ping"
                  : "animate-pulse bg-amber-500"
              }`}
            />
            <span class="text-ink-light dark:text-ink-dark text-[11px] font-bold">
              {liveStatus() === "listening"
                ? "جارٍ الاستماع… اضغط زر الإيقاف لإنهاء الإملاء"
                : "جارٍ الاتصال بالإملاء الصوتي…"}
            </span>
          </div>
        </Show>

        {/* Hint shown while waiting for the second tap in "select cells" mode */}
        <Show when={cellSelectActive() && cellSelectAnchor() !== null}>
          <div class="bg-main my-1.5 self-center rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-sm">
            اضغط الخلية الثانية لإتمام التحديد
          </div>
        </Show>

        {/* Table context row: cell alignment */}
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

        {/* Main toolbar (replaced by a sheet while one is open) */}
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
                liveStatus() === "listening"
                  ? "bg-main ring-main/40 text-white shadow-sm ring-2"
                  : liveStatus() === "connecting"
                    ? "bg-main/15 text-main"
                    : ""
              }`}
              style={
                liveStatus() === "listening"
                  ? {
                      transform: `scale(${1 + liveLevel() * 0.14})`,
                      "box-shadow": `0 0 0 ${Math.round(liveLevel() * 8)}px color-mix(in srgb, currentColor 18%, transparent)`,
                    }
                  : undefined
              }
              title={
                liveStatus() === "listening"
                  ? "إيقاف الإملاء الصوتي اللحظي"
                  : "إملاء صوتي لحظي في المحرر (Gemini Transcribe Live 1)"
              }
              aria-label={
                liveStatus() === "listening"
                  ? "إيقاف الإملاء الصوتي اللحظي"
                  : "إملاء صوتي لحظي"
              }
              onClick={() => void toggleLiveDictation()}
            >
              {liveStatus() === "listening" ? (
                <Square size={18} />
              ) : (
                <Mic size={20} />
              )}
            </button>

            {/* Cut / copy / paste inside the editor. Works for any selection
                (text, table cells, boxes, images) and keeps it exactly as
                it was; see NovaClipboard.ts. Needed on phones, where there
                is no native menu for a cell selection. */}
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
            {/* Text alignment (heading/paragraph) — Kobalte dropdown */}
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
            {/* Text direction toggle (RTL / LTR) */}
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

        {/* Sheets (all share the same max height) */}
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

        <Show when={livePanelOpen()}>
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
                            liveStatus() === "listening"
                              ? `${Math.max(4, Math.round((0.18 + liveLevel() * 0.82 * weight) * 22))}px`
                              : "4px",
                          opacity:
                            liveStatus() === "listening"
                              ? `${0.45 + liveLevel() * 0.55}`
                              : "0.3",
                        }}
                      />
                    )}
                  </For>
                </div>

                <span class="text-main text-xs font-semibold">
                  {liveStatus() === "connecting"
                    ? "جارٍ الاتصال..."
                    : liveStatus() === "listening"
                      ? "جارٍ الإملاء المباشر"
                      : "تم الإيقاف — عدّل النص قبل الإدراج"}
                </span>
              </div>

              <button
                type="button"
                class="rounded-full px-2.5 py-1 text-xs opacity-70 hover:opacity-100"
                onClick={closeLivePanel}
              >
                إغلاق
              </button>
            </div>

            <textarea
              class="bg-darker-light-1 dark:bg-lighter-dark-2 focus:ring-main min-h-20 w-full resize-y rounded-xl p-2.5 text-sm leading-6 outline-none focus:ring-2"
              placeholder="سيظهر النص هنا لحظياً ويمكنك تعديله قبل إدراجه في المحرر..."
              value={liveTextareaValue()}
              onInput={(e) => {
                setLiveDraft(e.currentTarget.value);
                setLiveInterim("");
              }}
            />

            <div class="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                class={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform duration-75 ${
                  liveStatus() === "listening"
                    ? "bg-main ring-main/35 text-white ring-2"
                    : "bg-main/15 text-main"
                }`}
                style={
                  liveStatus() === "listening"
                    ? { transform: `scale(${1 + liveLevel() * 0.16})` }
                    : undefined
                }
                onClick={() => void toggleLiveDictation()}
                aria-label={
                  liveStatus() === "listening" ? "إيقاف التسجيل" : "بدء التسجيل"
                }
              >
                {liveStatus() === "listening" ? (
                  <Square size={14} />
                ) : (
                  <Mic size={16} />
                )}
              </button>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="bg-main rounded-full px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  disabled={!liveDraft().trim() && !liveInterim().trim()}
                  onClick={insertLiveDraft}
                >
                  إدراج في المحرر
                </button>
                <Show
                  when={
                    liveStatus() === "listening" ||
                    liveStatus() === "connecting"
                  }
                >
                  <button
                    type="button"
                    class="border-main/40 text-main rounded-full border px-3 py-1.5 text-xs font-semibold"
                    onClick={stopLiveDictation}
                  >
                    إيقاف
                  </button>
                </Show>
              </div>
            </div>
          </div>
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

function EditorHeader(props: {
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
