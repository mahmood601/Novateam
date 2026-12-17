import { render } from "solid-js/web";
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
  const [currentNode, setCurrentNode] = createSignal(node);
  const [selected, setSelected] = createSignal(false);

  const mount = document.createElement("div");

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

  const dispose = render(
    () => (
      <DiagramView
        node={currentNode()}
        editor={editor}
        getPos={getPosition}
        updateAttributes={updateAttributes}
        selected={selected()}
        extension={extension}
      />
    ),
    mount,
  );

  const dom = mount.firstElementChild as HTMLElement | null;

  if (!dom) {
    dispose();
    throw new Error("Diagram NodeView failed to mount");
  }

  // Preserve the NodeView wrapper behavior.
  dom.setAttribute("data-node-view-wrapper", "");
  dom.setAttribute("contenteditable", "false");

  // Move the actual Solid root to become Tiptap's NodeView DOM.
  mount.removeChild(dom);

  return {
    dom,

    update(updatedNode: ProseMirrorNode) {
      if (updatedNode.type !== node.type) {
        return false;
      }

      setCurrentNode(updatedNode);
      return true;
    },

    selectNode() {
      setSelected(true);
    },

    deselectNode() {
      setSelected(false);
    },

    stopEvent({ target, event }) {
      const element =
        target instanceof Element
          ? target
          : target instanceof Node
            ? target.parentElement
            : null;

      // Keep interactions with editor controls inside the NodeView.
      if (element?.closest("button, textarea, input, select")) {
        return true;
      }

      return false;
    },

    ignoreMutation(mutation) {
      // This is an atomic node with no editable contentDOM.
      return mutation.type !== "selection";
    },

    destroy() {
      dispose();
      dom.remove();
    },
  };
};