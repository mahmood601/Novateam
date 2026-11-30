// Editor-only: gives fixed (stored) colors a dark-mode counterpart through
// view decorations, so the saved document is never touched. The dark values
// come from lib/darkColors.ts and are applied by the `[data-dk-bg]` /
// `[data-dk-fg]` rules (active under `.dark` only) in paged-print.css.
// The reading view does the same on its DOM: applyDarkColorsDom().

import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { darkReplacement } from "../../lib/darkColors";

type Attrs = Record<string, string>;
const attrsFor = (kind: "bg" | "fg", v: string): Attrs => ({
  [`data-dk-${kind}`]: "",
  style: `--dk-${kind}: ${v};`,
});

// A decoration described relative to the start of its top-level block, so it
// can be re-created at a new position without walking the block again.
type Item = { kind: "node" | "inline"; from: number; to: number; attrs: Attrs };

// Walks ONE top-level block and lists the dark-mode decorations it needs.
// `pos` is relative to the block's own start (the block itself is at 0).
function collectItems(top: PMNode, hue: string | null): Item[] {
  const items: Item[] = [];
  const walk = (node: PMNode, pos: number) => {
    // Cell fill / box fill stored as a node attribute.
    const bg = node.attrs?.backgroundColor;
    if (typeof bg === "string") {
      const v = darkReplacement("bg", bg, hue);
      if (v) items.push({ kind: "node", from: pos, to: pos + node.nodeSize, attrs: attrsFor("bg", v) });
    }
    // Text color / highlight stored as marks.
    if (node.isText) {
      for (const mark of node.marks) {
        const a = mark.attrs as Record<string, unknown>;
        const name = mark.type.name;
        const fg = name === "textStyle" ? a.color : null;
        const mbg = name === "highlight" ? a.color : name === "textStyle" ? a.backgroundColor : null;
        if (typeof fg === "string") {
          const v = darkReplacement("fg", fg, hue);
          if (v) items.push({ kind: "inline", from: pos, to: pos + node.nodeSize, attrs: attrsFor("fg", v) });
        }
        if (typeof mbg === "string") {
          const v = darkReplacement("bg", mbg, hue);
          if (v) items.push({ kind: "inline", from: pos, to: pos + node.nodeSize, attrs: attrsFor("bg", v) });
        }
      }
    }
    node.forEach((child, off) => walk(child, pos + 1 + off));
  };
  walk(top, 0);
  return items;
}

export const NovaDarkColors = Extension.create({
  name: "novaDarkColors",

  addProseMirrorPlugins() {
    let lastDoc: PMNode | null = null;
    let lastSet = DecorationSet.empty;

    // Performance: ProseMirror documents are immutable and SHARE every node an
    // edit did not touch, so a top-level block that is the same object as
    // before has exactly the same decorations (as long as its section hue is
    // unchanged). Typing in one paragraph therefore re-walks only that
    // paragraph instead of the whole lecture. Entries disappear on their own
    // when a node is garbage-collected (WeakMap).
    const cache = new WeakMap<PMNode, { hue: string | null; items: Item[] }>();

    return [
      new Plugin({
        key: new PluginKey("novaDarkColors"),
        props: {
          decorations(state) {
            if (state.doc === lastDoc) return lastSet;

            const decos: Decoration[] = [];
            let hue: string | null = null;

            state.doc.forEach((top, topOffset) => {
              if (top.type.name === "heading" && top.attrs.level === 1 && top.attrs.color) {
                hue = top.attrs.color;
              }
              let entry = cache.get(top);
              if (!entry || entry.hue !== hue) {
                entry = { hue, items: collectItems(top, hue) };
                cache.set(top, entry);
              }
              for (const it of entry.items) {
                const from = topOffset + it.from;
                const to = topOffset + it.to;
                decos.push(
                  it.kind === "node"
                    ? Decoration.node(from, to, it.attrs)
                    : Decoration.inline(from, to, it.attrs),
                );
              }
            });

            lastDoc = state.doc;
            lastSet = DecorationSet.create(state.doc, decos);
            return lastSet;
          },
        },
      }),
    ];
  },
});
