// Extends Tiptap's default Heading node with a `color` attribute, and
// keeps it correct as the reviewer edits via a single full-document
// rescan on every STRUCTURAL change (typing inside a block and cursor moves
// are skipped, see isTextOnlyEdit) — same fix pattern already proven for the
// Obsidian plugin (partial/per-block updates are what caused the
// original color-misordering bug there; a full rescan avoids it here
// for the same underlying reason: any edit can shift every color below it).

import Heading from "@tiptap/extension-heading";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  AddMarkStep,
  RemoveMarkStep,
  ReplaceStep,
} from "@tiptap/pm/transform";
import type { Transaction } from "@tiptap/pm/state";
import { NOVA_COLOR_CYCLE, type NovaColor } from "../../types/novaAst";
import { textblockTypeInputRule } from "@tiptap/core";

// Any node type whose color depends on which section it belongs to.
// A depth-1 heading starts a new section (and advances the cycle);
// everything else in this set just inherits the current section color.
const COLORABLE_TYPES = new Set([
  "heading",
  "novaNote",
  "novaCards",
  "novaSteps",
  "novaCompare",
  "novaChips",
  "novaCase",
  "novaSummary",
  "novaQuiz",
  "div",
  "table",
  "tableRow",
  "tableCell",
  "tableHeader",
]);

function colorForIndex(index: number): NovaColor {
  return NOVA_COLOR_CYCLE[index % NOVA_COLOR_CYCLE.length];
}

// True when a transaction only edits text INSIDE a single text block (typing,
// deleting characters, bold/color marks...). Such an edit can never add,
// remove or re-level a section heading, so it cannot change any block's
// section color and the full-document rescan below can be skipped.
// Anything else (Enter, joining blocks, pasting blocks, changing a node's
// attributes, undo...) returns false and takes the safe full-scan path.
function isTextOnlyEdit(tr: Transaction): boolean {
  if (!tr.docChanged) return false;
  const inlineOnly = (content: { forEach: (f: (n: PMNode) => void) => void }) => {
    let ok = true;
    content.forEach((n) => {
      if (!n.isInline) ok = false;
    });
    return ok;
  };
  return tr.steps.every((step, i) => {
    if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) return true;
    if (!(step instanceof ReplaceStep)) return false;
    const { from, to, slice } = step as unknown as {
      from: number;
      to: number;
      slice: { openStart: number; openEnd: number; content: any };
    };
    // Inserted content: plain inline nodes, not cutting through any block.
    if (slice.openStart || slice.openEnd || !inlineOnly(slice.content)) return false;
    // Removed content: same rule, read from the document BEFORE this step.
    const removed = tr.docs[i].slice(from, to);
    return !removed.openStart && !removed.openEnd && inlineOnly(removed.content);
  });
}

export const NovaHeading = Heading.extend({
  addInputRules() {
  return [
    textblockTypeInputRule({
      find: /^(#{1,6})\s$/,
      type: this.type,
      getAttributes: (match: RegExpMatchArray) => ({
        level: match[1].length,
      }),
    }),
  ]
},
  addAttributes() {
    return {
      ...this.parent?.(),
      color: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-color"),
        renderHTML: (attrs) =>
          attrs.color ? { "data-color": attrs.color } : {},
      },
    };
  },

  addProseMirrorPlugins() {
    // The editor is created with its content already in place, so no
    // transaction ever "changed" it: the very first appendTransaction call
    // must scan once to fix stale colors in a freshly loaded document.
    let firstRun = true;

    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        key: new PluginKey("novaHeadingColorSync"),
        appendTransaction: (transactions, _oldState, newState) => {
          // Undo/redo restore a state whose colors were already consistent
          // (the recolor step lives in the same history event), so skip the
          // full-document scan there. This keeps undo/redo fast on big docs.
          if (transactions.some((tr) => tr.getMeta("history$"))) return null;

          // Performance: this scan walks the WHOLE document, and it used to
          // run on every transaction, even a plain cursor move. Now it only
          // runs when the structure may have changed:
          //  - the first call (see `firstRun` above),
          //  - or a doc change that is more than typing inside one block.
          if (firstRun) {
            firstRun = false;
          } else if (!transactions.some((tr) => tr.docChanged)) {
            return null; // selection / meta only: colors cannot change
          } else if (transactions.every((tr) => !tr.docChanged || isTextOnlyEdit(tr))) {
            return null; // typing inside a block: colors cannot change
          }

          let colorIndex = -1; // -1 = before any section heading (neutral)
          let currentColor: NovaColor | null = null;
          const updates: { pos: number; node: PMNode; color: NovaColor }[] = [];

          newState.doc.descendants((node, pos) => {
            if (!COLORABLE_TYPES.has(node.type.name)) return;

            const isSectionHeading =
              node.type.name === "heading" && node.attrs.level === 1;

            if (isSectionHeading) {
              colorIndex += 1;
              currentColor = colorForIndex(colorIndex);
            }

            // Content before the first section heading stays uncolored.
            if (currentColor && node.attrs.color !== currentColor) {
              updates.push({ pos, node, color: currentColor });
            }
          });

          if (updates.length === 0) return null;

          const tr = newState.tr;
          for (const { pos, node, color } of updates) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, color });
          }
          return tr;
        },
      }),
    ];
  },
});