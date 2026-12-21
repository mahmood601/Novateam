import {
  Component,
  createEffect,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { Portal } from "@solidjs/web";
import { render as renderPele } from "pele";
import { sendToGemini } from "@/features/shared/services/gemini";
import {
  type CompletionItem,
  KIND_LABEL_AR,
  getCaretCoordinates,
  getMermaidCompletions,
} from "./mermaidAutocomplete";
import "./mermaid-editor.css";

export interface MermaidEditorModalProps {
  open: boolean;
  initialCode: string;
  onSave: (code: string) => void;
  onClose: () => void;
}

const TEMPLATES: Record<string, string> = {
  flowchart: `flowchart LR
    A([بداية الطلب]) --> B{هل المستخدم مسجّل؟}
    B -->|نعم| C[عرض لوحة التحكم]
    B -->|لا| D[صفحة تسجيل الدخول]
    D --> E[التحقق من البيانات]
    E -->|صحيحة| C
    E -->|خطأ| F[عرض رسالة خطأ]
    F --> D
    C --> G([نهاية])`,
  sequence: `sequenceDiagram
    autonumber
    actor U as المستخدم
    participant W as الموقع
    participant A as الخادم API
    participant D as قاعدة البيانات
    U->>W: إرسال نموذج تسجيل الدخول
    W->>A: POST /auth/login
    A->>D: البحث عن الحساب
    D-->>A: بيانات المستخدم
    A-->>W: JWT Token
    W-->>U: الدخول بنجاح`,
  class: `classDiagram
    class User {
      +int id
      +string name
      +login() bool
    }
    class Order {
      +int orderId
      +float total
    }
    User "1" --> "*" Order : يقدم`,
  state: `stateDiagram-v2
    [*] --> مسودة
    مسودة --> قيد_المراجعة : إرسال
    قيد_المراجعة --> معتمد : موافقة
    قيد_المراجعة --> مرفوض : رفض
    مرفوض --> مسودة : تعديل
    معتمد --> [*]`,
  er: `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    CUSTOMER {
      int id PK
      string full_name
    }
    ORDER {
      int id PK
      date order_date
    }`,
  gantt: `gantt
    title خطة إطلاق المشروع
    dateFormat YYYY-MM-DD
    section التخطيط
    تحليل المتطلبات :a1, 2026-01-01, 5d
    تصميم الواجهات  :a2, after a1, 7d
    section التنفيذ
    التطوير         :b1, after a2, 10d`,
  pie: `pie showData
    title توزيع المصادر
    "البحث العضوي" : 45
    "مباشر" : 25
    "وسائل التواصل" : 18
    "أخرى" : 12`,
  mindmap: `mindmap
  root((مشروع ويب))
    الواجهة
      HTML / CSS
      SolidJS
    الخادم
      API
      قاعدة البيانات`,
};

const QUICK_PALETTE = [
  { label: "أزرق", fill: "#dbeafe", stroke: "#2563eb", color: "#1e3a8a" },
  { label: "أخضر", fill: "#dcfce7", stroke: "#16a34a", color: "#14532d" },
  { label: "أصفر", fill: "#fef3c7", stroke: "#d97706", color: "#78350f" },
  { label: "وردي", fill: "#ffe4e6", stroke: "#e11d48", color: "#881337" },
  { label: "بنفسجي", fill: "#f3e8ff", stroke: "#9333ea", color: "#581c87" },
  { label: "تركواز", fill: "#ccfbf1", stroke: "#0d9488", color: "#134e4a" },
  { label: "برتقالي", fill: "#ffedd5", stroke: "#ea580c", color: "#7c2d12" },
  { label: "داكن", fill: "#1e293b", stroke: "#0f172a", color: "#f8fafc" },
];

const AI_QUICK_ACTIONS = [
  {
    label: "تحسين وتنسيق",
    prompt: "حسّن تنظيم المخطط الحالي واجعل الأسهم واضحة ومتوازنة مع ألوان متناسقة",
  },
  {
    label: "تلوين الأشكال",
    prompt: "أضف ألواناً متناسقة ومقروءة لكل شكل باستخدام أسطر style مع الحفاظ على النص",
  },
  {
    label: "إصلاح الصياغة",
    prompt: "أصلح أي خطأ في الصياغة داخل المخطط الحالي وأعده سليماً",
  },
  {
    label: "تكييف للجوال",
    prompt: "حوّل المخطط الحالي ليكون أكثر اختصاراً ووضوحاً على شاشة الجوال",
  },
];

const DIAGRAM_SYSTEM_PROMPT = `أنت خبير متخصص في كتابة وتصميم مخططات Mermaid.js المتوافقة مع محرك Pele (pele.run).
مهمتك الوحيدة: إنشاء أو تعديل كود Mermaid صالح 100% وفق طلب المستخدم.

قواعد صارمة:
1. أعد كود Mermaid فقط بدون أي شرح أو مقدمة أو خاتمة.
2. لا تحط الناتج بعلامات \`\`\` إن أمكن، وإن استخدمتها استخدم كتلة واحدة فقط.
3. استخدم صياغة قياسية مدعومة في Mermaid 11/12 وPele (flowchart TD/LR, sequenceDiagram, classDiagram, stateDiagram-v2, erDiagram, gantt, pie, mindmap).
4. في مخططات flowchart استخدم معرفات عقد إنجليزية بسيطة (A, B, C...) ونصوصاً عربية واضحة داخل الأقواس.
5. عند طلب ألوان أو تنسيق، استخدم أسطر style <id> fill:#...,stroke:#...,stroke-width:2px,color:#... بألوان متناسقة ومقروءة.
6. عند تعديل مخطط حالي، حافظ على كل المعلومات الأساسية وأصلح أي خطأ صياغة.`;

function extractMermaidCode(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:mermaid|mmd|pele|diagram)?\s*\n([\s\S]*?)```/i);
  if (fence && fence[1]) return fence[1].trim();
  return trimmed.replace(/^```[\w-]*\s*\n?/, "").replace(/\n?```$/, "").trim();
}

function isFlowchartCode(code: string): boolean {
  const first =
    code
      .trim()
      .split(/\r?\n/)
      .find((l) => l.trim() && !l.trim().startsWith("%%")) || "";
  return /^(flowchart|graph)\b/i.test(first.trim());
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function rgbToHex(rgb: string | null | undefined): string | null {
  if (!rgb) return null;
  if (rgb.startsWith("#")) {
    if (rgb.length === 4) {
      return "#" + rgb[1] + rgb[1] + rgb[2] + rgb[2] + rgb[3] + rgb[3];
    }
    return rgb.slice(0, 7).toLowerCase();
  }
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return null;
  const toHex = (n: string) => Number(n).toString(16).padStart(2, "0");
  return "#" + toHex(m[1]) + toHex(m[2]) + toHex(m[3]);
}

function classifyArrow(op: string): { type: string; len: number } {
  if (op.startsWith("<") && op.endsWith(">")) {
    return { type: "both", len: Math.max(1, Math.min(4, (op.match(/-/g) || []).length - 1)) };
  }
  if (op.includes(".")) {
    return { type: "dotted", len: Math.max(1, Math.min(4, (op.match(/\./g) || []).length)) };
  }
  if (op.includes("=")) {
    return { type: "thick", len: Math.max(1, Math.min(4, (op.match(/=/g) || []).length - 1)) };
  }
  if (!op.endsWith(">")) {
    return { type: "line", len: Math.max(1, Math.min(4, (op.match(/-/g) || []).length - 2)) };
  }
  return { type: "solid", len: Math.max(1, Math.min(4, (op.match(/-/g) || []).length - 1)) };
}

function buildArrowOperator(type: string, len: number): string {
  const n = Math.max(1, Math.min(4, len || 1));
  if (type === "thick") return "=".repeat(n + 1) + ">";
  if (type === "dotted") return "-" + ".".repeat(n) + "->";
  if (type === "line") return "-".repeat(n + 2);
  if (type === "both") return "<" + "-".repeat(n + 1) + ">";
  return "-".repeat(n + 1) + ">";
}

function findEdgeLineMatches(code: string) {
  const lines = code.split(/\r?\n/);
  const edgeRe = /(<-->|<==>|<-\\.->|={2,}>|={3,}|-{2,}>|-{3,}|-\.{1,4}->|-\.{1,4}-)/;
  const matches: { lineIndex: number; operator: string; matchIndex: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (
      !trimmed ||
      trimmed.startsWith("%%") ||
      /^(style|linkStyle|classDef|class|click|subgraph|end|direction|flowchart|graph)\b/i.test(
        trimmed,
      )
    ) {
      continue;
    }
    const m = lines[i].match(edgeRe);
    if (m && m.index != null) {
      matches.push({ lineIndex: i, operator: m[1], matchIndex: m.index });
    }
  }
  return matches;
}

const MermaidEditorModal: Component<MermaidEditorModalProps> = (props) => {
  const [code, setCode] = createSignal(props.initialCode || "");
  const [errorMsg, setErrorMsg] = createSignal<string | null>(null);
  const [renderMs, setRenderMs] = createSignal("0");
  const [diagramTheme, setDiagramTheme] = createSignal("default");
  const [deviceWidth, setDeviceWidth] = createSignal<"auto" | "360" | "620">("auto");
  const [mobileTab, setMobileTab] = createSignal<"preview" | "code">("preview");
  const [editorWidthPct, setEditorWidthPct] = createSignal(42);
  const [toast, setToast] = createSignal<string | null>(null);

  // Zoom & pan
  const [zoom, setZoom] = createSignal(1);
  const [panX, setPanX] = createSignal(0);
  const [panY, setPanY] = createSignal(0);

  // Arrow & layout settings
  const [arrowPanelOpen, setArrowPanelOpen] = createSignal(false);
  const [arrowCurve, setArrowCurve] = createSignal("basis");
  const [rankSpacing, setRankSpacing] = createSignal(50);
  const [nodeSpacing, setNodeSpacing] = createSignal(50);
  const [autoDirection, setAutoDirection] = createSignal(true);

  // Selected node state
  const [selectedNodeId, setSelectedNodeId] = createSignal<string | null>(null);
  const [selectedNodeLabel, setSelectedNodeLabel] = createSignal("");
  const [nodeFill, setNodeFill] = createSignal("#dbeafe");
  const [nodeStroke, setNodeStroke] = createSignal("#2563eb");
  const [nodeTextColor, setNodeTextColor] = createSignal("#1e3a8a");
  const [nodeStrokeWidth, setNodeStrokeWidth] = createSignal("2");

  // Selected edge state
  const [selectedEdgeIdx, setSelectedEdgeIdx] = createSignal<number | null>(null);
  const [selectedEdgeLabel, setSelectedEdgeLabel] = createSignal("");
  const [edgeArrowType, setEdgeArrowType] = createSignal("solid");
  const [edgeArrowLen, setEdgeArrowLen] = createSignal(1);
  const [edgeColor, setEdgeColor] = createSignal("#334155");
  const [edgeWidth, setEdgeWidth] = createSignal("2");

  // Gemini AI state
  const [aiOpen, setAiOpen] = createSignal(false);
  const [aiPrompt, setAiPrompt] = createSignal("");
  const [aiBusy, setAiBusy] = createSignal(false);

  // Autocomplete state
  const [acItems, setAcItems] = createSignal<CompletionItem[]>([]);
  const [acIndex, setAcIndex] = createSignal(0);
  const [acRange, setAcRange] = createSignal<{ start: number; end: number } | null>(null);
  const [acPos, setAcPos] = createSignal<{ top: number; left: number }>({ top: 36, left: 56 });
  let textareaRef: HTMLTextAreaElement | undefined;
  let codeWrapRef: HTMLDivElement | undefined;

  const closeAutocomplete = () => {
    setAcItems([]);
    setAcRange(null);
    setAcIndex(0);
  };

  const refreshAutocomplete = (ta: HTMLTextAreaElement, manual = false) => {
    const pos = ta.selectionStart ?? 0;
    const res = getMermaidCompletions(ta.value, pos, manual);
    if (!res || res.items.length === 0) {
      closeAutocomplete();
      return;
    }
    const coords = getCaretCoordinates(ta, pos);
    const gutterWidth = gutterRef ? gutterRef.offsetWidth : 44;
    const wrapW = codeWrapRef ? codeWrapRef.clientWidth : 400;
    const wrapH = codeWrapRef ? codeWrapRef.clientHeight : 360;
    const menuW = Math.min(320, Math.max(200, wrapW - 16));
    const clampedLeft = Math.max(8, Math.min(gutterWidth + coords.left, wrapW - menuW - 8));
    const estH = Math.min(230, res.items.length * 32 + 28);
    const clampedTop =
      coords.top + estH > wrapH - 8 && coords.top - estH - 22 > 8
        ? coords.top - estH - 22
        : Math.max(8, Math.min(coords.top, wrapH - 80));

    setAcItems(res.items);
    setAcRange({ start: res.replaceStart, end: res.replaceEnd });
    setAcIndex(0);
    setAcPos({ top: clampedTop, left: clampedLeft });
  };

  const applyCompletion = (item: CompletionItem) => {
    const range = acRange();
    const ta = textareaRef;
    if (!range || !ta) return;
    const val = code();
    const next = val.slice(0, range.start) + item.insert + val.slice(range.end);
    const nextCursor = range.start + item.insert.length + (item.cursorBack ? -item.cursorBack : 0);
    setCode(next);
    closeAutocomplete();
    queueMicrotask(() => {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = Math.max(0, Math.min(next.length, nextCursor));
    });
  };
  const [aiStatus, setAiStatus] = createSignal<{ kind: "ok" | "error" | "busy"; text: string } | null>(null);

  let canvasRef: HTMLDivElement | undefined;
  let viewportRef: HTMLDivElement | undefined;
  let workspaceRef: HTMLDivElement | undefined;
  let gutterRef: HTMLPreElement | undefined;
  let currentSvg = "";
  let renderSeq = 0;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let isPanning = false;
  let isResizing = false;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let panStartX = 0;
  let panStartY = 0;

  const showToast = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setToast(null), 2000);
  };

  const lineNumbersText = () => {
    const count = code().split("\n").length;
    return Array.from({ length: count }, (_, i) => i + 1).join("\n");
  };

  const currentDirection = () => {
    const m = code().match(/^\s*(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\b/m);
    if (!m) return "TD";
    return m[1] === "TB" ? "TD" : m[1];
  };

  const effectiveMaxWidth = () => {
    if (deviceWidth() !== "auto") return Math.max(240, Number(deviceWidth()) - 32);
    const w = viewportRef?.clientWidth || window.innerWidth || 640;
    return Math.max(240, w - 40);
  };

  const applyHighlights = () => {
    if (!canvasRef) return;
    const nId = selectedNodeId();
    canvasRef.querySelectorAll(".pele-node").forEach((el) => {
      const id = el.getAttribute("data-id") || el.getAttribute("id");
      el.classList.toggle("pele-node-selected", Boolean(nId && id === nId));
    });
    const eIdx = selectedEdgeIdx();
    const edges = canvasRef.querySelectorAll(".pele-edge");
    edges.forEach((el, i) => {
      el.classList.toggle("pele-edge-selected", eIdx === i);
    });
  };

  const drawDiagram = (srcCode: string) => {
    if (!canvasRef) return;
    const trimmed = srcCode.trim();
    if (!trimmed) {
      canvasRef.innerHTML = `<div style="font-size:13px;opacity:.65;padding:24px;text-align:center;">اكتب كود المخطط أو اختر قالباً جاهزاً.</div>`;
      currentSvg = "";
      setErrorMsg(null);
      setRenderMs("0");
      return;
    }

    const t0 = performance.now();
    try {
      const fontFamily = getComputedStyle(canvasRef).fontFamily || "sans-serif";
      const result = renderPele(trimmed, {
        idPrefix: `nova-pele-${++renderSeq}`,
        responsive: true,
        maxWidth: effectiveMaxWidth(),
        autoDirection: autoDirection(),
        directionBreakpoint: 640,
        padding: 18,
        fontFamily,
        config: {
          flowchart: {
            curve: arrowCurve(),
            rankSpacing: rankSpacing(),
            nodeSpacing: nodeSpacing(),
          },
        },
      });
      setRenderMs((performance.now() - t0).toFixed(2));
      currentSvg = result.svg;
      canvasRef.innerHTML = result.svg;
      setErrorMsg(null);
      applyHighlights();
    } catch (err: any) {
      setErrorMsg(err?.message ? String(err.message) : "تحقق من صحة صياغة المخطط.");
    }
  };

  // Sync initial code when modal opens
  createEffect(
    () => props.open,
    (isOpen) => {
      if (!isOpen) return;
      closeAutocomplete();
      setCode(props.initialCode || TEMPLATES.flowchart);
      setSelectedNodeId(null);
      setSelectedEdgeIdx(null);
      setZoom(1);
      setPanX(0);
      setPanY(0);
      setAiStatus(null);

      const handleKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          props.onClose();
        }
      };
      window.addEventListener("keydown", handleKey);

      let ro: ResizeObserver | undefined;
      queueMicrotask(() => {
        drawDiagram(code());
        if (viewportRef && typeof ResizeObserver !== "undefined") {
          let lastW = viewportRef.clientWidth;
          ro = new ResizeObserver(() => {
            if (!viewportRef || deviceWidth() !== "auto") return;
            const w = viewportRef.clientWidth;
            if (Math.abs(w - lastW) > 12) {
              lastW = w;
              drawDiagram(code());
            }
          });
          ro.observe(viewportRef);
        }
      });

      onCleanup(() => {
        window.removeEventListener("keydown", handleKey);
        ro?.disconnect();
      });
    },
  );

  // Re-render live when code or layout options change
  createEffect(
    () =>
      props.open
        ? [code(), arrowCurve(), rankSpacing(), nodeSpacing(), autoDirection(), deviceWidth()]
        : null,
    (state) => {
      if (!state) return;
      const timer = setTimeout(() => drawDiagram(code()), 35);
      return () => clearTimeout(timer);
    },
  );

  const clearSelection = () => {
    setSelectedNodeId(null);
    setSelectedEdgeIdx(null);
    applyHighlights();
  };

  const selectNodeEl = (el: Element) => {
    const id = el.getAttribute("data-id") || el.getAttribute("id");
    if (!id) return;
    setSelectedEdgeIdx(null);
    setSelectedNodeId(id);
    setSelectedNodeLabel((el.textContent || "").trim().replace(/\s+/g, " ") || "عنصر بدون نص");

    const re = new RegExp(`^\\s*style\\s+${escapeRegex(id)}\\s+(.+)$`, "m");
    const m = code().match(re);
    if (m) {
      const propsMap: Record<string, string> = {};
      m[1].split(",").forEach((part) => {
        const i = part.indexOf(":");
        if (i > -1) propsMap[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
      });
      if (propsMap.fill) setNodeFill(rgbToHex(propsMap.fill) || "#dbeafe");
      if (propsMap.stroke) setNodeStroke(rgbToHex(propsMap.stroke) || "#2563eb");
      if (propsMap.color) setNodeTextColor(rgbToHex(propsMap.color) || "#1e3a8a");
      if (propsMap["stroke-width"]) setNodeStrokeWidth(String(parseInt(propsMap["stroke-width"], 10) || 2));
    } else {
      const shape = el.querySelector("rect, polygon, circle, ellipse, path");
      if (shape) {
        const cs = getComputedStyle(shape);
        setNodeFill(rgbToHex(cs.fill) || "#dbeafe");
        setNodeStroke(rgbToHex(cs.stroke) || "#2563eb");
      }
      const txt = el.querySelector(".pele-label, text");
      if (txt) setNodeTextColor(rgbToHex(getComputedStyle(txt).fill) || "#1e3a8a");
    }
    applyHighlights();
  };

  const applyNodeStyle = (fill: string, stroke: string, color: string, sw: string) => {
    const id = selectedNodeId();
    if (!id) return;
    if (!isFlowchartCode(code())) {
      showToast("حفظ الألوان بالكود متاح لمخططات Flowchart/Graph");
      return;
    }
    const line = `    style ${id} fill:${fill},stroke:${stroke},stroke-width:${sw}px,color:${color}`;
    const re = new RegExp(`^\\s*style\\s+${escapeRegex(id)}\\s+.*$`, "m");
    const next = re.test(code())
      ? code().replace(re, line)
      : `${code().replace(/\s+$/, "")}\n${line}`;
    setCode(next);
    showToast(`تم تلوين الشكل ${id}`);
  };

  const removeNodeStyle = () => {
    const id = selectedNodeId();
    if (!id || !isFlowchartCode(code())) return;
    const re = new RegExp(`\\n?[ \\t]*style\\s+${escapeRegex(id)}\\s+[^\\n]*`, "g");
    setCode(code().replace(re, "").replace(/\s+$/, ""));
    showToast(`تمت إزالة تنسيق ${id}`);
  };

  const selectEdgeEl = (el: Element) => {
    if (!canvasRef) return;
    const edges = Array.from(canvasRef.querySelectorAll(".pele-edge"));
    const idx = edges.indexOf(el);
    if (idx === -1) return;
    setSelectedNodeId(null);
    setSelectedEdgeIdx(idx);

    const matches = isFlowchartCode(code()) ? findEdgeLineMatches(code()) : [];
    const match = matches[idx];
    setSelectedEdgeLabel(
      match ? code().split(/\r?\n/)[match.lineIndex].trim() : `سهم رقم ${idx}`,
    );
    if (match) {
      const info = classifyArrow(match.operator);
      setEdgeArrowType(info.type);
      setEdgeArrowLen(info.len);
    }
    const lsMatch = code().match(new RegExp(`^\\s*linkStyle\\s+${idx}\\s+(.+)$`, "m"));
    if (lsMatch) {
      const map: Record<string, string> = {};
      lsMatch[1].replace(/;\s*$/, "").split(",").forEach((part) => {
        const i = part.indexOf(":");
        if (i > -1) map[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
      });
      if (map.stroke) setEdgeColor(rgbToHex(map.stroke) || "#334155");
      if (map["stroke-width"]) setEdgeWidth(String(parseInt(map["stroke-width"], 10) || 2));
    }
    applyHighlights();
  };

  const updateEdgeOperator = (type?: string, len?: number) => {
    const idx = selectedEdgeIdx();
    if (idx === null || !isFlowchartCode(code())) return;
    const lines = code().split(/\r?\n/);
    const matches = findEdgeLineMatches(code());
    const target = matches[idx];
    if (!target) {
      showToast("تعذّر العثور على سطر السهم");
      return;
    }
    const cur = classifyArrow(target.operator);
    const nextType = type ?? cur.type;
    const nextLen = len ?? cur.len;
    const newOp = buildArrowOperator(nextType, nextLen);
    const line = lines[target.lineIndex];
    lines[target.lineIndex] =
      line.slice(0, target.matchIndex) +
      newOp +
      line.slice(target.matchIndex + target.operator.length);
    setEdgeArrowType(nextType);
    setEdgeArrowLen(nextLen);
    setCode(lines.join("\n"));
  };

  const applyEdgeStyle = () => {
    const idx = selectedEdgeIdx();
    if (idx === null || !isFlowchartCode(code())) return;
    const styleLine = `    linkStyle ${idx} stroke:${edgeColor()},stroke-width:${edgeWidth()}px;`;
    const re = new RegExp(`^\\s*linkStyle\\s+${idx}\\s+.*$`, "m");
    setCode(
      re.test(code())
        ? code().replace(re, styleLine)
        : `${code().replace(/\s+$/, "")}\n${styleLine}`,
    );
    showToast(`تم تنسيق السهم #${idx}`);
  };

  const removeEdgeStyle = () => {
    const idx = selectedEdgeIdx();
    if (idx === null || !isFlowchartCode(code())) return;
    const re = new RegExp(`\\n?[ \\t]*linkStyle\\s+${idx}\\s+[^\\n]*`, "g");
    setCode(code().replace(re, "").replace(/\s+$/, ""));
    showToast(`تمت إزالة لون السهم #${idx}`);
  };

  const setDirection = (dir: string) => {
    if (!isFlowchartCode(code())) {
      showToast("تغيير الاتجاه متاح لمخططات Flowchart/Graph");
      return;
    }
    const re = /^(\s*(?:flowchart|graph)\s+)(?:TD|TB|BT|LR|RL)\b/m;
    setCode(
      re.test(code())
        ? code().replace(re, `$1${dir}`)
        : code().replace(/^(\s*(?:flowchart|graph)\b)/m, `$1 ${dir}`),
    );
  };

  const embedLayoutInCode = () => {
    const initDirective = `%%{init: {'flowchart': {'curve': '${arrowCurve()}', 'rankSpacing': ${rankSpacing()}, 'nodeSpacing': ${nodeSpacing()}}}}%%`;
    const re = /^\s*%%\{init:[\s\S]*?\}%%\s*\n?/;
    setCode(
      re.test(code())
        ? code().replace(re, `${initDirective}\n`)
        : `${initDirective}\n${code()}`,
    );
    showToast("تم تضمين إعدادات الأسهم في الكود");
  };

  const runGemini = async (promptText: string) => {
    const p = promptText.trim();
    if (!p) {
      setAiStatus({ kind: "error", text: "اكتب وصفاً للمخطط أو التعديل المطلوب أولاً." });
      return;
    }
    setAiBusy(true);
    setAiStatus({ kind: "busy", text: "يتواصل مع Gemini باستخدام المفتاح الحالي..." });

    const parts: string[] = [];
    if (code().trim()) parts.push(`المخطط الحالي:\n${code().trim()}`);
    if (errorMsg()) parts.push(`خطأ الصياغة الحالي:\n${errorMsg()}`);
    parts.push(`المطلوب:\n${p}`);

    try {
      const res = await sendToGemini(DIAGRAM_SYSTEM_PROMPT, [], parts.join("\n\n"));
      if (res.ok) {
        const cleaned = extractMermaidCode(res.text);
        if (cleaned) {
          setCode(cleaned);
          clearSelection();
          setPanX(0);
          setPanY(0);
          setZoom(1);
          setAiStatus({ kind: "ok", text: "تم تحديث المخطط بنجاح!" });
          showToast("تم توليد المخطط عبر Gemini");
        } else {
          setAiStatus({ kind: "error", text: "أرجع Gemini رداً فارغاً." });
        }
      } else {
        setAiStatus({ kind: "error", text: res.message || "تعذّر الحصول على رد من Gemini." });
      }
    } catch (err: any) {
      setAiStatus({ kind: "error", text: err?.message || "حدث خطأ أثناء الاتصال بـ Gemini." });
    } finally {
      setAiBusy(false);
    }
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportPng = () => {
    const svgEl = canvasRef?.querySelector("svg");
    if (!svgEl) return showToast("لا يوجد مخطط للتصدير");
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    const rect = svgEl.getBoundingClientRect();
    const w = Math.max(Math.ceil(rect.width), 300);
    const h = Math.max(Math.ceil(rect.height), 200);
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(clone)], {
        type: "image/svg+xml;charset=utf-8",
      }),
    );
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const pad = 24;
      const c = document.createElement("canvas");
      c.width = (w + pad * 2) * scale;
      c.height = (h + pad * 2) * scale;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.fillStyle = document.documentElement.classList.contains("dark") ? "#0f172a" : "#ffffff";
        ctx.fillRect(0, 0, w + pad * 2, h + pad * 2);
        ctx.drawImage(img, pad, pad, w, h);
      }
      URL.revokeObjectURL(url);
      c.toBlob((blob) => {
        if (blob) {
          downloadBlob(blob, "pele-diagram.png");
          showToast("تم تنزيل PNG");
        }
      }, "image/png");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast("تعذّر التحويل إلى PNG — استخدم SVG");
    };
    img.src = url;
  };

  const handleViewportMouseDown = (e: MouseEvent) => {
    const target = e.target as Element | null;
    if (target?.closest("button, .ne-panel")) return;
    isPanning = true;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    panStartX = e.clientX - panX();
    panStartY = e.clientY - panY();
  };

  const handleViewportMouseMove = (e: MouseEvent) => {
    if (isPanning) {
      setPanX(e.clientX - panStartX);
      setPanY(e.clientY - panStartY);
    }
    if (isResizing && workspaceRef) {
      const rect = workspaceRef.getBoundingClientRect();
      const pct = ((rect.right - e.clientX) / rect.width) * 100;
      setEditorWidthPct(Math.min(Math.max(pct, 22), 72));
    }
  };

  const handleViewportMouseUp = (e: MouseEvent) => {
    if (isResizing) {
      isResizing = false;
      drawDiagram(code());
    }
    if (!isPanning) return;
    isPanning = false;
    const moved = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
    if (moved < 5) {
      const target = e.target as Element | null;
      const nodeEl = target?.closest(".nova-pele-canvas svg .pele-node");
      const edgeEl = !nodeEl ? target?.closest(".nova-pele-canvas svg .pele-edge") : null;
      if (nodeEl) selectNodeEl(nodeEl);
      else if (edgeEl) selectEdgeEl(edgeEl);
      else if (!target?.closest(".ne-panel")) clearSelection();
    }
  };

  const themeClass = () =>
    diagramTheme() !== "default" ? `pele-theme-${diagramTheme()}` : "";

  return (
    <Show when={props.open}>
      <Portal>
        <div
          class="nova-pele-modal"
          role="dialog"
          aria-modal="true"
          aria-label="محرر المخططات البصري"
          onClick={(e) => {
            if (e.target === e.currentTarget) props.onClose();
          }}
          onMouseMove={handleViewportMouseMove}
          onMouseUp={handleViewportMouseUp}
        >
          <div class="nova-pele-shell">
            {/* Header */}
            <div class="nova-pele-header">
              <div style={{ display: "flex", "align-items": "center", gap: "8px", "min-width": "0" }}>
                <strong style={{ "font-size": "14px" }}>محرر المخططات (Pele)</strong>
                <span
                  style={{
                    "font-size": "11px",
                    padding: "2px 7px",
                    "border-radius": "999px",
                    background: errorMsg() ? "rgba(239,68,68,.15)" : "rgba(16,185,129,.15)",
                    color: errorMsg() ? "#dc2626" : "#059669",
                    "font-weight": "600",
                  }}
                >
                  {errorMsg() ? "خطأ صياغة" : `${renderMs()} ms`}
                </span>
              </div>

              <div style={{ display: "flex", "align-items": "center", gap: "6px", "flex-wrap": "wrap" }}>
                <select
                  class="ne-select"
                  value=""
                  aria-label="قالب جاهز"
                  onChange={(e) => {
                    const key = e.currentTarget.value;
                    if (key && TEMPLATES[key]) {
                      setCode(TEMPLATES[key]);
                      clearSelection();
                      setPanX(0);
                      setPanY(0);
                      setZoom(1);
                      showToast("تم تحميل القالب");
                    }
                    e.currentTarget.value = "";
                  }}
                >
                  <option value="">قالب جاهز...</option>
                  <option value="flowchart">مخطط انسيابي</option>
                  <option value="sequence">مخطط تسلسلي</option>
                  <option value="class">مخطط أصناف</option>
                  <option value="state">مخطط حالات</option>
                  <option value="er">علاقات كيانات (ER)</option>
                  <option value="gantt">مخطط زمني (Gantt)</option>
                  <option value="pie">مخطط دائري (Pie)</option>
                  <option value="mindmap">خريطة ذهنية</option>
                </select>

                <select
                  class="ne-select"
                  value={diagramTheme()}
                  aria-label="سمة المخطط"
                  onChange={(e) => setDiagramTheme(e.currentTarget.value)}
                >
                  <option value="default">سمة: تلقائي</option>
                  <option value="rose">سمة: نوفا وردي</option>
                  <option value="forest">سمة: غابة</option>
                  <option value="neutral">سمة: محايد</option>
                  <option value="dark">سمة: داكن</option>
                </select>

                <button
                  type="button"
                  class="ne-btn ne-btn-ai"
                  onClick={() => setAiOpen((v) => !v)}
                >
                  ✨ Gemini
                </button>

                <button
                  type="button"
                  class="ne-btn ne-btn-primary"
                  onClick={() => props.onSave(code())}
                >
                  حفظ في المحاضرة
                </button>

                <button type="button" class="ne-btn" onClick={props.onClose}>
                  إغلاق
                </button>
              </div>
            </div>

            {/* Mobile Tabs */}
            <div class="ne-mobile-tabs">
              <button
                type="button"
                class={`ne-btn ${mobileTab() === "preview" ? "ne-btn-primary" : ""}`}
                style={{ flex: "1" }}
                onClick={() => {
                  setMobileTab("preview");
                  setTimeout(() => drawDiagram(code()), 20);
                }}
              >
                المعاينة
              </button>
              <button
                type="button"
                class={`ne-btn ${mobileTab() === "code" ? "ne-btn-primary" : ""}`}
                style={{ flex: "1" }}
                onClick={() => setMobileTab("code")}
              >
                الكود
              </button>
            </div>

            {/* Workspace */}
            <div class="nova-pele-workspace" ref={workspaceRef}>
              {/* Code Pane */}
              <section
                class={`nova-pele-editor-pane ${mobileTab() !== "code" ? "ne-hidden-mobile" : ""}`}
                style={{ width: `${editorWidthPct()}%` }}
              >
                <div class="nova-pele-toolbar">
                  <span style={{ "font-size": "12px", color: "var(--ne-muted)", "font-weight": "500" }}>
                    كود المخطط (صياغة Mermaid)
                  </span>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button
                      type="button"
                      class="ne-btn"
                      onClick={() => {
                        navigator.clipboard?.writeText(code());
                        showToast("تم نسخ الكود");
                      }}
                    >
                      نسخ
                    </button>
                    <button
                      type="button"
                      class="ne-btn"
                      onClick={() =>
                        downloadBlob(new Blob([code()], { type: "text/plain;charset=utf-8" }), "diagram.mmd")
                      }
                    >
                      .mmd
                    </button>
                  </div>
                </div>

                <div ref={codeWrapRef} class="nova-pele-code-wrap">
                  <pre ref={gutterRef} class="nova-pele-gutter">
                    {lineNumbersText()}
                  </pre>
                  <textarea
                    ref={textareaRef}
                    class="nova-pele-textarea"
                    spellcheck={false}
                    value={code()}
                    onInput={(e) => {
                      const ta = e.currentTarget;
                      setCode(ta.value);
                      refreshAutocomplete(ta, false);
                    }}
                    onScroll={(e) => {
                      if (gutterRef) gutterRef.scrollTop = e.currentTarget.scrollTop;
                      closeAutocomplete();
                    }}
                    onBlur={() => closeAutocomplete()}
                    onKeyDown={(e) => {
                      const items = acItems();
                      if ((e.ctrlKey || e.metaKey) && e.code === "Space") {
                        e.preventDefault();
                        refreshAutocomplete(e.currentTarget, true);
                        return;
                      }
                      if (items.length > 0) {
                        if (e.key === "ArrowDown") {
                          e.preventDefault();
                          setAcIndex((acIndex() + 1) % items.length);
                          return;
                        }
                        if (e.key === "ArrowUp") {
                          e.preventDefault();
                          setAcIndex((acIndex() - 1 + items.length) % items.length);
                          return;
                        }
                        if (e.key === "Enter" || e.key === "Tab") {
                          e.preventDefault();
                          applyCompletion(items[acIndex()] || items[0]);
                          return;
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          closeAutocomplete();
                          return;
                        }
                      }
                      if (e.key === "Tab") {
                        e.preventDefault();
                        const ta = e.currentTarget;
                        const s = ta.selectionStart;
                        const end = ta.selectionEnd;
                        const next = ta.value.slice(0, s) + "  " + ta.value.slice(end);
                        setCode(next);
                        queueMicrotask(() => {
                          ta.selectionStart = ta.selectionEnd = s + 2;
                        });
                      }
                    }}
                  />
                  <Show when={acItems().length > 0}>
                    <div
                      class="nova-pele-ac"
                      role="listbox"
                      style={{
                        top: `${acPos().top}px`,
                        left: `${acPos().left}px`,
                      }}
                    >
                      <For each={acItems()}>
                        {(item, idx) => (
                          <button
                            type="button"
                            role="option"
                            aria-selected={idx() === acIndex()}
                            class={`nova-pele-ac-item ${idx() === acIndex() ? "active" : ""}`}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyCompletion(item);
                            }}
                            onMouseEnter={() => setAcIndex(idx())}
                          >
                            <span class="nova-pele-ac-badge" data-kind={item.kind}>
                              {KIND_LABEL_AR[item.kind]}
                            </span>
                            <span class="nova-pele-ac-label">{item.label}</span>
                            <span class="nova-pele-ac-detail">{item.detail}</span>
                          </button>
                        )}
                      </For>
                      <div class="nova-pele-ac-hint">
                        <span>↑↓ للتنقل · Enter/Tab للإدراج</span>
                        <span>Esc للإغلاق</span>
                      </div>
                    </div>
                  </Show>
                </div>

                <Show when={errorMsg()}>
                  <div
                    style={{
                      padding: "8px 12px",
                      background: "rgba(239,68,68,.1)",
                      color: "#dc2626",
                      "border-top": "1px solid rgba(239,68,68,.3)",
                      "font-size": "11px",
                      direction: "ltr",
                      "white-space": "pre-wrap",
                    }}
                  >
                    {errorMsg()}
                  </div>
                </Show>
              </section>

              {/* Resizer */}
              <div
                class="nova-pele-resizer"
                onMouseDown={() => {
                  isResizing = true;
                }}
              />

              {/* Preview Pane */}
              <section
                class={`nova-pele-preview-pane ${mobileTab() !== "preview" ? "ne-hidden-mobile" : ""}`}
              >
                <div class="nova-pele-toolbar">
                  <div style={{ display: "flex", "align-items": "center", gap: "4px", "flex-wrap": "wrap" }}>
                    <button type="button" class="ne-btn" onClick={() => setZoom((z) => Math.max(z - 0.15, 0.3))}>
                      −
                    </button>
                    <span style={{ "font-size": "12px", width: "42px", "text-align": "center", direction: "ltr" }}>
                      {Math.round(zoom() * 100)}%
                    </span>
                    <button type="button" class="ne-btn" onClick={() => setZoom((z) => Math.min(z + 0.15, 3))}>
                      +
                    </button>
                    <button
                      type="button"
                      class="ne-btn"
                      onClick={() => {
                        setZoom(1);
                        setPanX(0);
                        setPanY(0);
                      }}
                    >
                      ملاءمة
                    </button>
                    <button
                      type="button"
                      class="ne-btn"
                      onClick={() => setArrowPanelOpen((v) => !v)}
                    >
                      الأسهم والتجاوب
                    </button>

                    <div style={{ display: "flex", gap: "2px", "margin-inline-start": "4px" }}>
                      {(
                        [
                          ["auto", "تلقائي"],
                          ["360", "جوال"],
                          ["620", "لوحي"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          type="button"
                          class={`ne-seg ${deviceWidth() === val ? "active" : ""}`}
                          onClick={() => {
                            setDeviceWidth(val);
                            setZoom(1);
                            setPanX(0);
                            setPanY(0);
                          }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "4px" }}>
                    <button
                      type="button"
                      class="ne-btn"
                      onClick={() => {
                        if (!currentSvg) return showToast("لا يوجد SVG");
                        downloadBlob(new Blob([currentSvg], { type: "image/svg+xml;charset=utf-8" }), "pele-diagram.svg");
                      }}
                    >
                      SVG
                    </button>
                    <button type="button" class="ne-btn" onClick={exportPng}>
                      PNG
                    </button>
                  </div>
                </div>

                <div
                  ref={viewportRef}
                  class="nova-pele-viewport"
                  onMouseDown={handleViewportMouseDown}
                  onWheel={(e) => {
                    e.preventDefault();
                    setZoom((z) => Math.min(Math.max(z + (e.deltaY < 0 ? 0.1 : -0.1), 0.3), 3));
                  }}
                >
                  <div
                    class="nova-pele-stage"
                    style={{
                      transform: `translate(${panX()}px, ${panY()}px) scale(${zoom()})`,
                    }}
                  >
                    <div
                      class={`nova-pele-frame ${deviceWidth() !== "auto" ? "device-framed" : ""}`}
                      style={{ width: deviceWidth() === "auto" ? "100%" : `${deviceWidth()}px` }}
                    >
                      <div ref={canvasRef} class={`nova-pele-canvas ${themeClass()}`} />
                    </div>
                  </div>

                  {/* Floating Node Inspector */}
                  <Show when={selectedNodeId()}>
                    <div class="ne-panel" style={{ top: "12px", left: "12px", width: "260px" }}>
                      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "center" }}>
                        <div>
                          <strong>تنسيق الشكل</strong>{" "}
                          <span style={{ "font-family": "monospace", color: "var(--ne-accent)" }}>
                            {selectedNodeId()}
                          </span>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)" }}>
                            {selectedNodeLabel()}
                          </div>
                        </div>
                        <button type="button" class="ne-btn" onClick={clearSelection}>×</button>
                      </div>

                      <div style={{ display: "flex", "flex-wrap": "wrap", gap: "6px" }}>
                        <For each={QUICK_PALETTE}>
                          {(sw) => (
                            <button
                              type="button"
                              class="ne-swatch"
                              title={sw.label}
                              style={{ background: sw.fill, "border-color": sw.stroke }}
                              onClick={() => {
                                setNodeFill(sw.fill);
                                setNodeStroke(sw.stroke);
                                setNodeTextColor(sw.color);
                                applyNodeStyle(sw.fill, sw.stroke, sw.color, nodeStrokeWidth());
                              }}
                            />
                          )}
                        </For>
                      </div>

                      <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", gap: "8px" }}>
                        <label>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)" }}>التعبئة</div>
                          <div class="ne-color-wrap">
                            <input
                              type="color"
                              value={nodeFill()}
                              onInput={(e) => setNodeFill(e.currentTarget.value)}
                            />
                            <span style={{ "font-size": "10px", direction: "ltr" }}>{nodeFill()}</span>
                          </div>
                        </label>
                        <label>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)" }}>الإطار</div>
                          <div class="ne-color-wrap">
                            <input
                              type="color"
                              value={nodeStroke()}
                              onInput={(e) => setNodeStroke(e.currentTarget.value)}
                            />
                            <span style={{ "font-size": "10px", direction: "ltr" }}>{nodeStroke()}</span>
                          </div>
                        </label>
                        <label>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)" }}>لون النص</div>
                          <div class="ne-color-wrap">
                            <input
                              type="color"
                              value={nodeTextColor()}
                              onInput={(e) => setNodeTextColor(e.currentTarget.value)}
                            />
                            <span style={{ "font-size": "10px", direction: "ltr" }}>{nodeTextColor()}</span>
                          </div>
                        </label>
                        <label>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)" }}>سُمك الإطار</div>
                          <select
                            class="ne-select"
                            style={{ width: "100%" }}
                            value={nodeStrokeWidth()}
                            onChange={(e) => setNodeStrokeWidth(e.currentTarget.value)}
                          >
                            <option value="1">1px</option>
                            <option value="2">2px</option>
                            <option value="3">3px</option>
                            <option value="4">4px</option>
                          </select>
                        </label>
                      </div>

                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          type="button"
                          class="ne-btn ne-btn-primary"
                          style={{ flex: "1" }}
                          onClick={() =>
                            applyNodeStyle(nodeFill(), nodeStroke(), nodeTextColor(), nodeStrokeWidth())
                          }
                        >
                          تطبيق
                        </button>
                        <button type="button" class="ne-btn" onClick={removeNodeStyle}>
                          إزالة
                        </button>
                      </div>
                    </div>
                  </Show>

                  {/* Floating Edge Inspector */}
                  <Show when={selectedEdgeIdx() !== null}>
                    <div class="ne-panel" style={{ top: "12px", left: "12px", width: "260px" }}>
                      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "center" }}>
                        <div>
                          <strong>تعديل السهم #{selectedEdgeIdx()}</strong>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)", direction: "ltr" }}>
                            {selectedEdgeLabel()}
                          </div>
                        </div>
                        <button type="button" class="ne-btn" onClick={clearSelection}>×</button>
                      </div>

                      <div>
                        <div style={{ "font-size": "11px", color: "var(--ne-muted)", "margin-bottom": "4px" }}>
                          طول السهم
                        </div>
                        <div style={{ display: "grid", "grid-template-columns": "repeat(4,1fr)", gap: "4px" }}>
                          {(
                            [
                              [1, "عادي"],
                              [2, "أطول"],
                              [3, "طويل"],
                              [4, "أقصى"],
                            ] as const
                          ).map(([len, lbl]) => (
                            <button
                              type="button"
                              class={`ne-seg ${edgeArrowLen() === len ? "active" : ""}`}
                              onClick={() => updateEdgeOperator(undefined, len)}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div style={{ "font-size": "11px", color: "var(--ne-muted)", "margin-bottom": "4px" }}>
                          نمط السهم
                        </div>
                        <div style={{ display: "grid", "grid-template-columns": "repeat(5,1fr)", gap: "4px", direction: "ltr" }}>
                          {(
                            [
                              ["solid", "-->"],
                              ["thick", "==>"],
                              ["dotted", "-.->"],
                              ["line", "---"],
                              ["both", "<-->"],
                            ] as const
                          ).map(([t, lbl]) => (
                            <button
                              type="button"
                              class={`ne-seg ${edgeArrowType() === t ? "active" : ""}`}
                              onClick={() => updateEdgeOperator(t, undefined)}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", gap: "8px" }}>
                        <label>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)" }}>لون السهم</div>
                          <div class="ne-color-wrap">
                            <input
                              type="color"
                              value={edgeColor()}
                              onInput={(e) => setEdgeColor(e.currentTarget.value)}
                            />
                            <span style={{ "font-size": "10px", direction: "ltr" }}>{edgeColor()}</span>
                          </div>
                        </label>
                        <label>
                          <div style={{ "font-size": "11px", color: "var(--ne-muted)" }}>سُمك السهم</div>
                          <select
                            class="ne-select"
                            style={{ width: "100%" }}
                            value={edgeWidth()}
                            onChange={(e) => setEdgeWidth(e.currentTarget.value)}
                          >
                            <option value="1">1px</option>
                            <option value="2">2px</option>
                            <option value="3">3px</option>
                            <option value="4">4px</option>
                            <option value="5">5px</option>
                          </select>
                        </label>
                      </div>

                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          type="button"
                          class="ne-btn ne-btn-primary"
                          style={{ flex: "1" }}
                          onClick={applyEdgeStyle}
                        >
                          تطبيق اللون
                        </button>
                        <button type="button" class="ne-btn" onClick={removeEdgeStyle}>
                          إزالة
                        </button>
                      </div>
                    </div>
                  </Show>

                  {/* Arrow & Layout Panel */}
                  <Show when={arrowPanelOpen()}>
                    <div class="ne-panel" style={{ top: "12px", right: "12px", width: "272px" }}>
                      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "center" }}>
                        <strong>الأسهم والتخطيط والتجاوب</strong>
                        <button type="button" class="ne-btn" onClick={() => setArrowPanelOpen(false)}>×</button>
                      </div>

                      <div>
                        <div style={{ "font-size": "11px", color: "var(--ne-muted)", "margin-bottom": "4px" }}>
                          اتجاه المخطط
                        </div>
                        <div style={{ display: "grid", "grid-template-columns": "repeat(4,1fr)", gap: "4px", direction: "ltr" }}>
                          {["TD", "BT", "LR", "RL"].map((d) => (
                            <button
                              type="button"
                              class={`ne-seg ${currentDirection() === d ? "active" : ""}`}
                              onClick={() => setDirection(d)}
                            >
                              {d}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label>
                        <div style={{ "font-size": "11px", color: "var(--ne-muted)", "margin-bottom": "4px" }}>
                          انحناء الأسهم
                        </div>
                        <select
                          class="ne-select"
                          style={{ width: "100%" }}
                          value={arrowCurve()}
                          onChange={(e) => setArrowCurve(e.currentTarget.value)}
                        >
                          <option value="basis">منحني ناعم (Basis)</option>
                          <option value="linear">مستقيم (Linear)</option>
                          <option value="stepAfter">زوايا قائمة بعد (StepAfter)</option>
                          <option value="stepBefore">زوايا قائمة قبل (StepBefore)</option>
                          <option value="cardinal">انسيابي (Cardinal)</option>
                          <option value="natural">طبيعي (Natural)</option>
                        </select>
                      </label>

                      <label>
                        <div style={{ display: "flex", "justify-content": "space-between", "font-size": "11px" }}>
                          <span>طول الأسهم (rankSpacing)</span>
                          <span style={{ direction: "ltr" }}>{rankSpacing()}px</span>
                        </div>
                        <input
                          type="range"
                          min="20"
                          max="150"
                          step="5"
                          style={{ width: "100%" }}
                          value={rankSpacing()}
                          onInput={(e) => setRankSpacing(Number(e.currentTarget.value))}
                        />
                      </label>

                      <label>
                        <div style={{ display: "flex", "justify-content": "space-between", "font-size": "11px" }}>
                          <span>المسافة بين الأشكال</span>
                          <span style={{ direction: "ltr" }}>{nodeSpacing()}px</span>
                        </div>
                        <input
                          type="range"
                          min="15"
                          max="130"
                          step="5"
                          style={{ width: "100%" }}
                          value={nodeSpacing()}
                          onInput={(e) => setNodeSpacing(Number(e.currentTarget.value))}
                        />
                      </label>

                      <label style={{ display: "flex", "align-items": "center", "justify-content": "space-between", gap: "8px", "font-size": "11px" }}>
                        <span>تحويل تلقائي لعمودي على الشاشات الصغيرة (&lt;640px)</span>
                        <input
                          type="checkbox"
                          checked={autoDirection()}
                          onChange={(e) => setAutoDirection(e.currentTarget.checked)}
                        />
                      </label>

                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          type="button"
                          class="ne-btn ne-btn-primary"
                          style={{ flex: "1" }}
                          onClick={embedLayoutInCode}
                        >
                          تضمين في الكود
                        </button>
                        <button
                          type="button"
                          class="ne-btn"
                          onClick={() => {
                            setArrowCurve("basis");
                            setRankSpacing(50);
                            setNodeSpacing(50);
                            setAutoDirection(true);
                          }}
                        >
                          إعادة
                        </button>
                      </div>
                    </div>
                  </Show>

                  {/* Gemini AI Panel */}
                  <Show when={aiOpen()}>
                    <div class="ne-panel" style={{ bottom: "12px", left: "12px", width: "310px" }}>
                      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "center" }}>
                        <strong>✨ مساعد Gemini للمخططات</strong>
                        <button type="button" class="ne-btn" onClick={() => setAiOpen(false)}>×</button>
                      </div>

                      <div style={{ display: "flex", "flex-wrap": "wrap", gap: "4px" }}>
                        <For each={AI_QUICK_ACTIONS}>
                          {(act) => (
                            <button
                              type="button"
                              class="ne-seg"
                              disabled={aiBusy()}
                              onClick={() => {
                                setAiPrompt(act.prompt);
                                void runGemini(act.prompt);
                              }}
                            >
                              {act.label}
                            </button>
                          )}
                        </For>
                      </div>

                      <textarea
                        rows={3}
                        class="ne-select"
                        style={{ width: "100%", resize: "none", "line-height": "1.5" }}
                        placeholder="صف المخطط أو التعديل المطلوب..."
                        value={aiPrompt()}
                        onInput={(e) => setAiPrompt(e.currentTarget.value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                            e.preventDefault();
                            void runGemini(aiPrompt());
                          }
                        }}
                      />

                      <Show when={aiStatus()}>
                        {(st) => (
                          <div
                            style={{
                              "font-size": "11px",
                              padding: "6px 8px",
                              "border-radius": "6px",
                              background:
                                st().kind === "error"
                                  ? "rgba(239,68,68,.12)"
                                  : st().kind === "ok"
                                    ? "rgba(16,185,129,.12)"
                                    : "rgba(124,58,237,.12)",
                              color:
                                st().kind === "error"
                                  ? "#dc2626"
                                  : st().kind === "ok"
                                    ? "#059669"
                                    : "#7c3aed",
                            }}
                          >
                            {st().text}
                          </div>
                        )}
                      </Show>

                      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "center" }}>
                        <span style={{ "font-size": "10px", color: "var(--ne-muted)" }}>
                          يعمل بمفتاح Gemini الحالي في نوفا
                        </span>
                        <button
                          type="button"
                          class="ne-btn ne-btn-ai"
                          disabled={aiBusy()}
                          onClick={() => void runGemini(aiPrompt())}
                        >
                          {aiBusy() ? "جارٍ التوليد..." : "توليد"}
                        </button>
                      </div>
                    </div>
                  </Show>

                  <Show when={toast()}>
                    <div class="ne-toast">{toast()}</div>
                  </Show>
                </div>
              </section>
            </div>
          </div>
        </div>
      </Portal>
    </Show>
  );
};

export default MermaidEditorModal;
