export type CompletionKind =
  | "diagram"
  | "direction"
  | "keyword"
  | "arrow"
  | "shape"
  | "style"
  | "node"
  | "snippet";

export interface CompletionItem {
  label: string;
  insert: string;
  /** Optional cursor offset from end of inserted string (negative moves left) */
  cursorBack?: number;
  detail: string;
  kind: CompletionKind;
}

export const KIND_LABEL_AR: Record<CompletionKind, string> = {
  diagram: "مخطط",
  direction: "اتجاه",
  keyword: "كلمة",
  arrow: "سهم",
  shape: "شكل",
  style: "نمط",
  node: "عقدة",
  snippet: "مقطع",
};

const DIAGRAM_TYPES: CompletionItem[] = [
  { label: "flowchart LR", insert: "flowchart LR\n  ", detail: "مخطط انسيابي (يسار ← يمين)", kind: "diagram" },
  { label: "flowchart TD", insert: "flowchart TD\n  ", detail: "مخطط انسيابي (أعلى ← أسفل)", kind: "diagram" },
  { label: "flowchart RL", insert: "flowchart RL\n  ", detail: "مخطط انسيابي (يمين ← يسار)", kind: "diagram" },
  { label: "flowchart BT", insert: "flowchart BT\n  ", detail: "مخطط انسيابي (أسفل ← أعلى)", kind: "diagram" },
  { label: "graph LR", insert: "graph LR\n  ", detail: "مخطط بياني (يسار ← يمين)", kind: "diagram" },
  { label: "sequenceDiagram", insert: "sequenceDiagram\n  ", detail: "مخطط تسلسل تفاعلي", kind: "diagram" },
  { label: "classDiagram", insert: "classDiagram\n  ", detail: "مخطط أصناف (UML)", kind: "diagram" },
  { label: "stateDiagram-v2", insert: "stateDiagram-v2\n  ", detail: "مخطط حالات", kind: "diagram" },
  { label: "erDiagram", insert: "erDiagram\n  ", detail: "مخطط علاقات كيانات (ER)", kind: "diagram" },
  { label: "gantt", insert: "gantt\n  title الجدول الزمني\n  dateFormat YYYY-MM-DD\n  ", detail: "مخطط جانت الزمني", kind: "diagram" },
  { label: "pie", insert: 'pie showData\n  title التوزيع\n  "أ" : 40\n  "ب" : 60', detail: "مخطط دائري", kind: "diagram" },
  { label: "mindmap", insert: "mindmap\n  root((الفكرة الرئيسية))\n    ", detail: "خريطة ذهنية", kind: "diagram" },
  { label: "timeline", insert: "timeline\n  title خط زمني\n  ", detail: "خط زمني", kind: "diagram" },
  { label: "gitGraph", insert: "gitGraph\n  commit\n  ", detail: "مخطط فروع Git", kind: "diagram" },
  { label: "journey", insert: "journey\n  title رحلة المستخدم\n  ", detail: "مخطط رحلة المستخدم", kind: "diagram" },
];

const DIRECTIONS: CompletionItem[] = [
  { label: "LR", insert: "LR", detail: "من اليسار إلى اليمين", kind: "direction" },
  { label: "RL", insert: "RL", detail: "من اليمين إلى اليسار", kind: "direction" },
  { label: "TD", insert: "TD", detail: "من الأعلى إلى الأسفل", kind: "direction" },
  { label: "TB", insert: "TB", detail: "من الأعلى إلى الأسفل", kind: "direction" },
  { label: "BT", insert: "BT", detail: "من الأسفل إلى الأعلى", kind: "direction" },
];

const FLOWCHART_ARROWS: CompletionItem[] = [
  { label: "-->", insert: "--> ", detail: "سهم عادي", kind: "arrow" },
  { label: "-->|نص|", insert: "-->|نص| ", cursorBack: 2, detail: "سهم مع تسمية", kind: "arrow" },
  { label: "--->", insert: "---> ", detail: "سهم طويل", kind: "arrow" },
  { label: "---->", insert: "----> ", detail: "سهم أطول", kind: "arrow" },
  { label: "==>", insert: "==> ", detail: "سهم سميك", kind: "arrow" },
  { label: "==>|نص|", insert: "==>|نص| ", cursorBack: 2, detail: "سهم سميك مع تسمية", kind: "arrow" },
  { label: "-.->", insert: "-.-> ", detail: "سهم متقطع", kind: "arrow" },
  { label: "-.->|نص|", insert: "-.->|نص| ", cursorBack: 2, detail: "سهم متقطع مع تسمية", kind: "arrow" },
  { label: "---", insert: "--- ", detail: "خط بدون رأس سهم", kind: "arrow" },
  { label: "<-->", insert: "<--> ", detail: "سهم ثنائي الاتجاه", kind: "arrow" },
  { label: "o--o", insert: "o--o ", detail: "خط بنهايتين دائريتين", kind: "arrow" },
  { label: "x--x", insert: "x--x ", detail: "خط بنهايتين متقاطعتين", kind: "arrow" },
];

const FLOWCHART_SHAPES: CompletionItem[] = [
  { label: "[نص]", insert: "[نص]", cursorBack: 1, detail: "مستطيل", kind: "shape" },
  { label: "([نص])", insert: "([نص])", cursorBack: 2, detail: "بيضاوي / بداية ونهاية", kind: "shape" },
  { label: "(نص)", insert: "(نص)", cursorBack: 1, detail: "مستطيل بزوايا دائرية", kind: "shape" },
  { label: "{نص}", insert: "{نص}", cursorBack: 1, detail: "معيّن / قرار", kind: "shape" },
  { label: "((نص))", insert: "((نص))", cursorBack: 2, detail: "دائرة", kind: "shape" },
  { label: "[(نص)]", insert: "[(نص)]", cursorBack: 2, detail: "أسطوانة / قاعدة بيانات", kind: "shape" },
  { label: "[[نص]]", insert: "[[نص]]", cursorBack: 2, detail: "إجراء فرعي", kind: "shape" },
  { label: "{{نص}}", insert: "{{نص}}", cursorBack: 2, detail: "سداسي", kind: "shape" },
  { label: ">نص]", insert: ">نص]", cursorBack: 1, detail: "راية / شريط", kind: "shape" },
];

const FLOWCHART_KEYWORDS: CompletionItem[] = [
  {
    label: "subgraph ... end",
    insert: "subgraph عنوان_المجموعة\n  \nend",
    cursorBack: 4,
    detail: "تجميع عقد في إطار",
    kind: "snippet",
  },
  { label: "subgraph", insert: "subgraph ", detail: "بداية مجموعة", kind: "keyword" },
  { label: "end", insert: "end", detail: "إغلاق مجموعة", kind: "keyword" },
  { label: "direction", insert: "direction ", detail: "تحديد اتجاه المجموعة", kind: "keyword" },
  {
    label: "style",
    insert: "style A fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a",
    detail: "تلوين عقدة محددة",
    kind: "style",
  },
  {
    label: "classDef",
    insert: "classDef highlight fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#92400e",
    detail: "تعريف نمط قابل لإعادة الاستخدام",
    kind: "style",
  },
  { label: "class", insert: "class A highlight", detail: "تطبيق نمط على عقد", kind: "style" },
  {
    label: "linkStyle",
    insert: "linkStyle 0 stroke:#2563eb,stroke-width:2px",
    detail: "تلوين سهم برقمه (0، 1، ...)",
    kind: "style",
  },
  {
    label: "%%{init}%%",
    insert: "%%{init: {'flowchart': {'curve': 'basis', 'rankSpacing': 50, 'nodeSpacing': 50}}}%%\n",
    detail: "إعدادات التخطيط والانحناء",
    kind: "snippet",
  },
  { label: "click", insert: 'click A "https://example.com"', detail: "إضافة رابط تفاعلي لعقدة", kind: "keyword" },
];

const STYLE_PROPS: CompletionItem[] = [
  { label: "fill:#dbeafe", insert: "fill:#dbeafe", detail: "لون الخلفية", kind: "style" },
  { label: "stroke:#2563eb", insert: "stroke:#2563eb", detail: "لون الإطار", kind: "style" },
  { label: "stroke-width:2px", insert: "stroke-width:2px", detail: "سماكة الإطار", kind: "style" },
  { label: "stroke-dasharray:5 5", insert: "stroke-dasharray:5 5", detail: "إطار متقطع", kind: "style" },
  { label: "color:#1e3a8a", insert: "color:#1e3a8a", detail: "لون النص", kind: "style" },
];

const SEQUENCE_ITEMS: CompletionItem[] = [
  { label: "participant", insert: "participant ", detail: "تعريف مشارك", kind: "keyword" },
  { label: "actor", insert: "actor ", detail: "تعريف مستخدم/فاعل", kind: "keyword" },
  { label: "autonumber", insert: "autonumber", detail: "ترقيم الرسائل تلقائياً", kind: "keyword" },
  { label: "->>", insert: "->> ", detail: "رسالة متصلة بسهم", kind: "arrow" },
  { label: "-->>", insert: "-->> ", detail: "رسالة رد متقطعة", kind: "arrow" },
  { label: "->", insert: "-> ", detail: "خط متصل", kind: "arrow" },
  { label: "-->", insert: "--> ", detail: "خط متقطع", kind: "arrow" },
  { label: "-x", insert: "-x ", detail: "رسالة فاشلة", kind: "arrow" },
  { label: "Note right of", insert: "Note right of ", detail: "ملاحظة يمين المشارك", kind: "keyword" },
  { label: "Note left of", insert: "Note left of ", detail: "ملاحظة يسار المشارك", kind: "keyword" },
  { label: "Note over", insert: "Note over A,B: ملاحظة", detail: "ملاحظة فوق مشاركين", kind: "keyword" },
  { label: "activate", insert: "activate ", detail: "تفعيل خط الحياة", kind: "keyword" },
  { label: "deactivate", insert: "deactivate ", detail: "إيقاف خط الحياة", kind: "keyword" },
  { label: "loop ... end", insert: "loop شرط التكرار\n  \nend", cursorBack: 4, detail: "حلقة تكرار", kind: "snippet" },
  { label: "alt ... else ... end", insert: "alt حالة 1\n  \nelse حالة 2\n  \nend", cursorBack: 18, detail: "تفرّع شرطي", kind: "snippet" },
  { label: "opt ... end", insert: "opt اختياري\n  \nend", cursorBack: 4, detail: "كتلة اختيارية", kind: "snippet" },
  { label: "par ... and ... end", insert: "par مسار 1\n  \nand مسار 2\n  \nend", cursorBack: 17, detail: "تنفيذ متوازٍ", kind: "snippet" },
  { label: "end", insert: "end", detail: "إغلاق الكتلة", kind: "keyword" },
];

const CLASS_ITEMS: CompletionItem[] = [
  { label: "class", insert: "class الاسم {\n  \n}", cursorBack: 2, detail: "تعريف صنف جديد", kind: "snippet" },
  { label: "<|--", insert: "<|-- ", detail: "وراثة (Inheritance)", kind: "arrow" },
  { label: "*--", insert: "*-- ", detail: "تركيب (Composition)", kind: "arrow" },
  { label: "o--", insert: "o-- ", detail: "تجميع (Aggregation)", kind: "arrow" },
  { label: "-->", insert: "--> ", detail: "ارتباط (Association)", kind: "arrow" },
  { label: "..|>", insert: "..|> ", detail: "تنفيذ واجهة (Realization)", kind: "arrow" },
  { label: "..>", insert: "..> ", detail: "اعتماد (Dependency)", kind: "arrow" },
  { label: "<<interface>>", insert: "<<interface>>", detail: "وسم واجهة", kind: "keyword" },
  { label: "<<abstract>>", insert: "<<abstract>>", detail: "وسم صنف مجرد", kind: "keyword" },
  { label: "style", insert: "style ", detail: "تلوين صنف", kind: "style" },
];

const STATE_ITEMS: CompletionItem[] = [
  { label: "[*] -->", insert: "[*] --> ", detail: "بداية الحالة", kind: "arrow" },
  { label: "--> [*]", insert: "--> [*]", detail: "نهاية الحالة", kind: "arrow" },
  { label: "-->", insert: "--> ", detail: "انتقال بين حالتين", kind: "arrow" },
  { label: "state", insert: "state الحالة {\n  \n}", cursorBack: 2, detail: "حالة مركبة", kind: "snippet" },
  { label: "note right of", insert: "note right of ", detail: "ملاحظة يمين الحالة", kind: "keyword" },
  { label: "note left of", insert: "note left of ", detail: "ملاحظة يسار الحالة", kind: "keyword" },
  { label: "end note", insert: "end note", detail: "نهاية الملاحظة", kind: "keyword" },
];

const ER_ITEMS: CompletionItem[] = [
  { label: "||--o{", insert: "||--o{ ", detail: "واحد إلى صفر أو أكثر", kind: "arrow" },
  { label: "||--|{", insert: "||--|{ ", detail: "واحد إلى واحد أو أكثر", kind: "arrow" },
  { label: "||--||", insert: "||--|| ", detail: "واحد إلى واحد", kind: "arrow" },
  { label: "}o--||", insert: "}o--|| ", detail: "صفر أو أكثر إلى واحد", kind: "arrow" },
  { label: "string", insert: "string ", detail: "نوع نصي", kind: "keyword" },
  { label: "int", insert: "int ", detail: "نوع عددي صحيح", kind: "keyword" },
  { label: "boolean", insert: "boolean ", detail: "نوع منطقي", kind: "keyword" },
  { label: "date", insert: "date ", detail: "نوع تاريخ", kind: "keyword" },
  { label: "PK", insert: "PK", detail: "مفتاح أساسي", kind: "keyword" },
  { label: "FK", insert: "FK", detail: "مفتاح أجنبي", kind: "keyword" },
  { label: "UK", insert: "UK", detail: "قيمة فريدة", kind: "keyword" },
];

const GANTT_ITEMS: CompletionItem[] = [
  { label: "title", insert: "title ", detail: "عنوان المخطط", kind: "keyword" },
  { label: "dateFormat", insert: "dateFormat YYYY-MM-DD", detail: "صيغة التاريخ", kind: "keyword" },
  { label: "axisFormat", insert: "axisFormat %Y-%m-%d", detail: "صيغة المحور", kind: "keyword" },
  { label: "section", insert: "section ", detail: "قسم جديد", kind: "keyword" },
  { label: "done", insert: "done, ", detail: "مهمة مكتملة", kind: "keyword" },
  { label: "active", insert: "active, ", detail: "مهمة نشطة", kind: "keyword" },
  { label: "crit", insert: "crit, ", detail: "مهمة حرجة", kind: "keyword" },
];

function detectDiagramType(code: string): string {
  const lines = code.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("%%")) continue;
    const first = line.split(/\s+/)[0].toLowerCase();
    return first;
  }
  return "";
}

function extractNodeIds(code: string): string[] {
  const reserved = new Set([
    "flowchart", "graph", "subgraph", "end", "direction", "style", "classDef",
    "class", "linkStyle", "click", "LR", "RL", "TD", "TB", "BT", "participant",
    "actor", "Note", "note", "loop", "alt", "else", "opt", "par", "and",
    "activate", "deactivate", "autonumber", "state", "title", "section",
    "dateFormat", "axisFormat", "pie", "showData", "gantt", "mindmap",
    "timeline", "gitGraph", "journey", "sequenceDiagram", "classDiagram",
    "stateDiagram-v2", "stateDiagram", "erDiagram", "default",
  ]);
  const ids = new Set<string>();
  const lines = code.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("%%")) continue;
    // Skip styling/directive lines
    if (/^(style|classDef|class|linkStyle|click|direction|subgraph|end|title|section|dateFormat|axisFormat)\b/.test(line)) {
      continue;
    }
    const re = /\b([A-Za-z_][A-Za-z0-9_]*)\s*(?=\[|\(|\{|>|-->|---|==>|-\.->|<-->|o--o|x--x|->>|-->>|->|<\|--|\*--|o--|\.\.)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      if (!reserved.has(m[1])) ids.add(m[1]);
    }
    // Also catch target IDs after arrows
    const arrowTargetRe = /(?:-->|---|==>|-\.->|<-->|o--o|x--x|->>|-->>)(?:\|[^|]*\|)?\s*([A-Za-z_][A-Za-z0-9_]*)/g;
    while ((m = arrowTargetRe.exec(line)) !== null) {
      if (!reserved.has(m[1])) ids.add(m[1]);
    }
  }
  return Array.from(ids).slice(0, 20);
}

export interface CompletionResult {
  items: CompletionItem[];
  replaceStart: number;
  replaceEnd: number;
}

export function getMermaidCompletions(
  code: string,
  cursorPos: number,
  manualTrigger = false,
): CompletionResult | null {
  const before = code.slice(0, cursorPos);
  const lineStart = before.lastIndexOf("\n") + 1;
  const lineBefore = before.slice(lineStart);
  const trimmedLineBefore = lineBefore.trimStart();

  // Extract token immediately before cursor
  const arrowMatch = lineBefore.match(/([=\-.<>o x|*]+)$/);
  const wordMatch = lineBefore.match(/([A-Za-z0-9_\-%{}:#]+)$/);

  const diagType = detectDiagramType(code);
  const isFirstContentLine =
    !diagType ||
    code.slice(0, lineStart).split(/\r?\n/).every((l) => {
      const t = l.trim();
      return !t || t.startsWith("%%");
    });

  // Case 1: Empty / first content line -> diagram declarations
  if (isFirstContentLine) {
    // Check if user already typed "flowchart " / "graph " -> suggest direction
    if (/^(flowchart|graph)\s+[A-Za-z]*$/i.test(trimmedLineBefore)) {
      const dirPrefix = trimmedLineBefore.split(/\s+/)[1] || "";
      const replaceStart = cursorPos - dirPrefix.length;
      const items = DIRECTIONS.filter((d) =>
        d.label.toLowerCase().startsWith(dirPrefix.toLowerCase()),
      );
      if (items.length === 0) return null;
      return { items, replaceStart, replaceEnd: cursorPos };
    }
    const prefix = trimmedLineBefore;
    if (!prefix && !manualTrigger) return null;
    const replaceStart = cursorPos - prefix.length;
    const items = prefix
      ? DIAGRAM_TYPES.filter((d) =>
          d.label.toLowerCase().includes(prefix.toLowerCase()),
        )
      : DIAGRAM_TYPES;
    if (items.length === 0) return null;
    return { items: items.slice(0, 10), replaceStart, replaceEnd: cursorPos };
  }

  // Case 2: After "direction "
  if (/\bdirection\s+[A-Za-z]*$/i.test(lineBefore)) {
    const dirPrefix = (lineBefore.match(/\bdirection\s+([A-Za-z]*)$/i) || [])[1] || "";
    const items = DIRECTIONS.filter((d) =>
      d.label.toLowerCase().startsWith(dirPrefix.toLowerCase()),
    );
    return items.length
      ? { items, replaceStart: cursorPos - dirPrefix.length, replaceEnd: cursorPos }
      : null;
  }

  // Case 3: Inside a style/classDef line -> CSS-like properties
  if (/^\s*(style|classDef)\s+\S+\s+/i.test(lineBefore)) {
    const part = (lineBefore.match(/([A-Za-z\-:#0-9]*)$/) || [])[1] || "";
    if (!part && !manualTrigger) return null;
    const items = part
      ? STYLE_PROPS.filter((s) => s.label.toLowerCase().startsWith(part.toLowerCase()))
      : STYLE_PROPS;
    return items.length
      ? { items, replaceStart: cursorPos - part.length, replaceEnd: cursorPos }
      : null;
  }

  // Case 4: Arrow prefix typed (e.g. "-", "-->", "=", ".")
  const isArrowTrigger =
    arrowMatch &&
    /[=\-.<>]/.test(arrowMatch[1]) &&
    !arrowMatch[1].startsWith("%%") &&
    arrowMatch[1].trim().length > 0;

  let pool: CompletionItem[] = [];
  if (diagType === "sequencediagram") {
    pool = SEQUENCE_ITEMS;
  } else if (diagType === "classdiagram") {
    pool = CLASS_ITEMS;
  } else if (diagType === "statediagram" || diagType === "statediagram-v2") {
    pool = STATE_ITEMS;
  } else if (diagType === "erdiagram") {
    pool = ER_ITEMS;
  } else if (diagType === "gantt") {
    pool = GANTT_ITEMS;
  } else {
    pool = [...FLOWCHART_KEYWORDS, ...FLOWCHART_ARROWS, ...FLOWCHART_SHAPES];
  }

  // Add dynamic node IDs from current diagram
  const nodeItems: CompletionItem[] = extractNodeIds(code).map((id) => ({
    label: id,
    insert: id,
    detail: "عقدة معرّفة في المخطط",
    kind: "node",
  }));

  if (isArrowTrigger) {
    const raw = arrowMatch![1].trim();
    const arrowPool = pool.filter((p) => p.kind === "arrow");
    const matches = arrowPool.filter((p) => p.label.startsWith(raw));
    if (matches.length > 0) {
      return {
        items: matches.slice(0, 10),
        replaceStart: cursorPos - raw.length,
        replaceEnd: cursorPos,
      };
    }
  }

  // Case 5: Bracket shape trigger for flowchart
  if ((diagType === "flowchart" || diagType === "graph") && !manualTrigger) {
    const lastChar = lineBefore.slice(-1);
    if (lastChar === "[" || lastChar === "(" || lastChar === "{" || lastChar === ">") {
      const shapeMatches = FLOWCHART_SHAPES.filter((s) => s.label.startsWith(lastChar));
      if (shapeMatches.length > 0) {
        return {
          items: shapeMatches,
          replaceStart: cursorPos - 1,
          replaceEnd: cursorPos,
        };
      }
    }
  }

  const token = wordMatch ? wordMatch[1] : "";
  if (!token && !manualTrigger) return null;

  const combined = [...nodeItems, ...pool];
  const lower = token.toLowerCase();

  let items: CompletionItem[];
  if (!token) {
    items = combined;
  } else {
    const startsWith = combined.filter((i) => i.label.toLowerCase().startsWith(lower));
    const includes = combined.filter(
      (i) =>
        !i.label.toLowerCase().startsWith(lower) &&
        i.label.toLowerCase().includes(lower),
    );
    items = [...startsWith, ...includes];
  }

  // Deduplicate by label & skip exact single match identical to token unless manual
  const seen = new Set<string>();
  items = items.filter((item) => {
    if (seen.has(item.label)) return false;
    seen.add(item.label);
    return true;
  });

  if (!manualTrigger && items.length === 1 && items[0].label === token) {
    return null;
  }
  if (items.length === 0) return null;

  return {
    items: items.slice(0, 10),
    replaceStart: cursorPos - token.length,
    replaceEnd: cursorPos,
  };
}

/** Measures approximate pixel coordinates of a caret inside a textarea relative to its container. */
export function getCaretCoordinates(
  ta: HTMLTextAreaElement,
  pos: number,
): { top: number; left: number } {
  const style = window.getComputedStyle(ta);
  const mirror = document.createElement("div");
  const props = [
    "fontFamily",
    "fontSize",
    "fontWeight",
    "fontStyle",
    "letterSpacing",
    "lineHeight",
    "paddingTop",
    "paddingRight",
    "paddingBottom",
    "paddingLeft",
    "tabSize",
    "borderTopWidth",
    "borderLeftWidth",
    "boxSizing",
  ] as const;

  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.wordWrap = "break-word";
  mirror.style.overflow = "hidden";
  mirror.style.width = `${ta.clientWidth}px`;
  for (const p of props) {
    (mirror.style as any)[p] = style[p];
  }

  mirror.textContent = ta.value.slice(0, pos);
  const marker = document.createElement("span");
  marker.textContent = ta.value.slice(pos, pos + 1) || ".";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const lineH = parseFloat(style.lineHeight) || 20;
  const top = marker.offsetTop - ta.scrollTop + lineH;
  const left = marker.offsetLeft - ta.scrollLeft;

  document.body.removeChild(mirror);
  return { top, left };
}
