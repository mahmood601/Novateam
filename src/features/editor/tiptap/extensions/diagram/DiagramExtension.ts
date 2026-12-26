// src/features/editor/tiptap/extensions/diagram/DiagramExtension.ts
import { Node, mergeAttributes, nodeInputRule } from "@tiptap/core";
import type { DiagramOptions } from "./types";
import { solidDiagramNodeView } from "./solidNodeViewRenderer";

export const Diagram = Node.create<DiagramOptions>({
  name: "diagram",

  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  // أولوية أعلى من CodeBlock حتى يُفحص أولاً
  priority: 1000,

  addOptions() {
    return {
      HTMLAttributes: {},
      debounceMs: 350,
    };
  },

  addAttributes() {
    return {
      content: {
        default: `graph TD
    A[البداية] --> B{هل يعمل؟}
    B -->|نعم| C[تم]
    B -->|لا| D[إصلاح]`,
        parseHTML: (element) =>
          element.getAttribute("data-content") || element.textContent,
        renderHTML: (attributes) => ({
          "data-content": attributes.content,
        }),
      },
      width: {
        default: 100,
        parseHTML: (element) => {
          const raw = Number(element.getAttribute("data-width"));
          return Number.isFinite(raw) ? Math.min(100, Math.max(25, raw)) : 100;
        },
        renderHTML: (attributes) => {
          const w = Number(attributes.width ?? 100);
          return {
            "data-width": String(Number.isFinite(w) ? Math.min(100, Math.max(25, w)) : 100),
          };
        },
      },
      maxHeight: {
        default: null,
        parseHTML: (element) => {
          const raw = Number(element.getAttribute("data-max-height"));
          return Number.isFinite(raw) && raw > 0 ? raw : null;
        },
        renderHTML: (attributes) => {
          const mh = Number(attributes.maxHeight);
          return Number.isFinite(mh) && mh > 0 ? { "data-max-height": String(mh) } : {};
        },
      },
    };
  },

  parseHTML() {
    return [
      { tag: 'div[data-type="diagram"]' },
      // legacy markup saved before the rename
      { tag: 'div[data-type="mermaid"]' },
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (node) => {
          if (typeof node === "string") return false;

          const code = (node as HTMLElement).querySelector("code");
          const lang = code?.getAttribute("class") || "";

          if (/(?:^|[\s-])(mermaid|mmd|pele|diagram)\b/.test(lang)) {
            return {
              content: code?.textContent || (node as HTMLElement).textContent,
            };
          }

          return false;
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const rawW = Number(node.attrs.width ?? 100);
    const w = Number.isFinite(rawW) ? Math.min(100, Math.max(25, rawW)) : 100;
    const rawH = Number(node.attrs.maxHeight);
    const styleParts = [`width:${w}%`, "margin-inline:auto"];
    if (Number.isFinite(rawH) && rawH > 0) {
      styleParts.push(`--diagram-max-h:${rawH}px`);
    }

    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": "diagram",
        style: styleParts.join(";"),
      }),
    ];
  },

  // ─────────────────────────────────────────────
  // Markdown support
  // ─────────────────────────────────────────────

  // Tokenizer مخصص يلتقط ```mermaid / ```diagram ... ``` قبل أن يصل إلى CodeBlock
  // (the fence is still written back as ```mermaid: that is the stored/Obsidian-compatible form)
  markdownTokenizer: {
    name: "diagram",
    level: "block" as const,
    start(src: string) {
      const match = src.match(/^```(?:mermaid|mmd|pele|diagram)\s*\n/m);
      return match ? (match.index ?? -1) : -1;
    },
    tokenize(src: string, _tokens: any, _lexer: any) {
      const rule =
        /^```(?:mermaid|mmd|pele|diagram)[ \t]*\n([\s\S]*?)(?:\n```[ \t]*\n?|\n```[ \t]*$)/;
      const match = rule.exec(src);

      if (!match) return undefined;

      return {
        type: "diagram",
        raw: match[0],
        text: match[1] ?? "",
        content: match[1] ?? "",
      };
    },
  },

  parseMarkdown: (token, helpers) => {
    return helpers.createNode("diagram", {
      content: token.content || token.text || "",
    });
  },

  renderMarkdown: (node) => {
    const code = node?.attrs?.content || "";
    return `\`\`\`mermaid\n${code.trim()}\n\`\`\``;
  },

  // ─────────────────────────────────────────────
  // NodeView + Commands + InputRules
  // ─────────────────────────────────────────────

  addNodeView() {
    return solidDiagramNodeView;
  },

  addCommands() {
    return {
      setDiagram:
        (content = "") =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              content:
                content.trim() ||
                `graph TD
    A[Start] --> B[End]`,
            },
          });
        },

      updateDiagram:
        (content: string) =>
        ({ commands }) => {
          return commands.updateAttributes(this.name, { content });
        },
    };
  },

  addInputRules() {
    return [
      nodeInputRule({
        find: /^```(?:mermaid|diagram)[\s\n]$/,
        type: this.type,
        getAttributes: () => ({
          content: `graph TD
    A[Start] --> B[End]`,
        }),
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Alt-m": () => this.editor.commands.setDiagram(),
    };
  },
});

export default Diagram;
