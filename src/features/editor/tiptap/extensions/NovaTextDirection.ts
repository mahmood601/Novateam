// Adds a `dir` ("rtl" | "ltr") attribute to block nodes so users can switch
// text direction per paragraph, heading, list, quote, table, or Nova shape.
// Rendered as a native HTML `dir` attribute so it works identically in the
// live Tiptap editor, reading view, A4 preview, and Paged.js print output.

import { Extension, type Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { SHAPE_NODE_NAMES } from "./NovaShapes";

export type TextDirection = "rtl" | "ltr";

const DIRECTION_TYPES = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "blockquote",
  "table",
  "tableCell",
  "tableHeader",
  "novaBox",
  ...SHAPE_NODE_NAMES,
];

const DIRECTION_TYPE_SET = new Set<string>(DIRECTION_TYPES);

function parseDir(value: string | null | undefined): TextDirection | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "rtl" || normalized === "ltr") return normalized;
  return null;
}

/**
 * Returns the active text direction for the current selection by checking
 * the innermost block carrying a `dir` attribute. Defaults to "rtl" since
 * Nova lectures are RTL by default.
 */
export function getCurrentTextDirection(editor?: Editor): TextDirection {
  if (!editor) return "rtl";
  const { selection } = editor.state;

  if (selection instanceof NodeSelection) {
    const dir = parseDir(selection.node.attrs?.dir);
    if (dir) return dir;
  }

  const { $from } = selection;
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d);
    if (!DIRECTION_TYPE_SET.has(node.type.name)) continue;
    const dir = parseDir(node.attrs?.dir);
    if (dir) return dir;
  }

  return "rtl";
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    novaTextDirection: {
      /** Set explicit text direction ("rtl" or "ltr") on selected blocks. */
      setTextDirection: (direction: TextDirection) => ReturnType;
      /** Clear explicit text direction on selected blocks (inherit default). */
      unsetTextDirection: () => ReturnType;
      /** Toggle direction; clears it if the block already has that value. */
      toggleTextDirection: (direction: TextDirection) => ReturnType;
    };
  }
}

export const NovaTextDirection = Extension.create({
  name: "novaTextDirection",

  addGlobalAttributes() {
    return [
      {
        types: DIRECTION_TYPES,
        attributes: {
          dir: {
            default: null,
            parseHTML: (element: HTMLElement) => parseDir(element.getAttribute("dir")),
            renderHTML: (attrs: { dir?: string | null }) => {
              const dir = parseDir(attrs.dir);
              return dir ? { dir } : {};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const applyDirection =
      (direction: TextDirection | null) =>
      ({ tr, state, dispatch }: any) => {
        const { selection } = state;
        let changed = false;

        if (
          selection instanceof NodeSelection &&
          DIRECTION_TYPE_SET.has(selection.node.type.name)
        ) {
          if (selection.node.attrs.dir !== direction) {
            tr.setNodeMarkup(selection.from, undefined, {
              ...selection.node.attrs,
              dir: direction,
            });
            changed = true;
          }
        } else {
          const { from, to } = selection;
          const seen = new Set<number>();

          state.doc.nodesBetween(from, to, (node: any, pos: number) => {
            if (!DIRECTION_TYPE_SET.has(node.type.name) || seen.has(pos)) {
              return true;
            }
            seen.add(pos);
            if (node.attrs.dir !== direction) {
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                dir: direction,
              });
              changed = true;
            }
            return true;
          });
        }

        if (changed && dispatch) {
          dispatch(tr);
        }
        return changed;
      };

    return {
      setTextDirection: (direction: TextDirection) => applyDirection(direction),
      unsetTextDirection: () => applyDirection(null),
      toggleTextDirection:
        (direction: TextDirection) =>
        ({ editor, commands }: any) => {
          const current = getCurrentTextDirection(editor);
          if (current === direction) {
            return commands.unsetTextDirection();
          }
          return commands.setTextDirection(direction);
        },
    };
  },
});
