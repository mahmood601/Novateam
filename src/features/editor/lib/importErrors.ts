export type ErrorLocation = {
  line?: number;
  column?: number;
  snippet?: string;
};

export const getRawErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message || error.name;
  return typeof error === "string" ? error : "Unknown error";
};

const truncateLine = (line: string, maxLength = 120): string =>
  line.length > maxLength ? `${line.slice(0, maxLength)}…` : line;

export const getLineSnippet = (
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

export const findPatternLine = (
  text: string,
  regex: RegExp,
): number | undefined => {
  const match = regex.exec(text);
  if (!match || match.index === undefined) return undefined;
  return getLineAndColumnFromPosition(text, match.index).line;
};

export const extractJsonSyntaxLocation = (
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

export const extractSchemaErrorLocation = (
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

export const formatJsonSyntaxErrorAr = (rawMessage: string): string => {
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

export const formatSchemaErrorAr = (rawMessage: string): string => {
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

export const buildErrorMessageAr = (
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
