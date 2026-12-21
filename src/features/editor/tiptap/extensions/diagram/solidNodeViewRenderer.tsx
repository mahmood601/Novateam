import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import type { NodeViewRenderer } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import DiagramView from "./DiagramView";

export const solidDiagramNodeView: NodeViewRenderer = ({
  editor,
  node,
  getPos,
  extension,
}) => {
  const dom = document.createElement("div");
  dom.setAttribute("data-node-view-wrapper", "");
  dom.setAttribute("contenteditable", "false");

  const getPosition = () => {
    try {
      return typeof getPos === "function" ? getPos() : undefined;
    } catch {
      return undefined;
    }
  };

  const updateAttributes = (attrs: Record<string, any>) => {
    const pos = getPosition();
    if (pos == null) return;

    const current = editor.state.doc.nodeAt(pos);
    if (!current) return;

    const transaction = editor.state.tr.setNodeMarkup(
      pos,
      undefined,
      { ...current.attrs, ...attrs },
      current.marks,
    );

    editor.view.dispatch(transaction);
  };

  let destroyed = false;
  let dispose: (() => void) | undefined;
  let latestNode = node;
  let latestSelected = false;
  let setCurrentNode: ((n: ProseMirrorNode) => void) | undefined;
  let setSelected: ((s: boolean) => void) | undefined;

  // Defer createSignal + render() out of any Solid onSettled/effect scope.
  queueMicrotask(() => {
    if (destroyed) return;

    dispose = render(() => {
      const [currentNode, setNode] = createSignal(latestNode);
      const [selected, setSel] = createSignal(latestSelected);
      setCurrentNode = setNode;
      setSelected = setSel;

      return (
        <DiagramView
          node={currentNode()}
          editor={editor}
          getPos={getPosition}
          updateAttributes={updateAttributes}
          selected={selected()}
          extension={extension}
        />
      );
    }, dom);
  });

  return {
    dom,

    update(updatedNode: ProseMirrorNode) {
      if (updatedNode.type !== node.type) {
        return false;
      }

      latestNode = updatedNode;
      setCurrentNode?.(updatedNode);
      return true;
    },

    selectNode() {
      latestSelected = true;
      setSelected?.(true);
    },

    deselectNode() {
      latestSelected = false;
      setSelected?.(false);
    },

    stopEvent({ target }) {
      const element =
        target instanceof Element
          ? target
          : target instanceof Node
            ? target.parentElement
            : null;

      // Keep interactions with editor controls inside the NodeView.
      if (element?.closest("button, textarea, input, select, .nova-mermaid-modal")) {
        return true;
      }

      return false;
    },

    ignoreMutation(mutation) {
      // This is an atomic node with no editable contentDOM.
      return mutation.type !== "selection";
    },

    destroy() {
      destroyed = true;
      dispose?.();
      dom.remove();
    },
  };
};
