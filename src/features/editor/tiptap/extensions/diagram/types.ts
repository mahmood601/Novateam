// src/extensions/diagram/types.ts
import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export interface DiagramOptions {
  HTMLAttributes: Record<string, any>
  /** زمن الـ debounce بالمللي ثانية (موصى به 300-500 لمخرجات AI) */
  debounceMs?: number
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    diagram: {
      setDiagram: (content?: string) => ReturnType
      updateDiagram: (content: string) => ReturnType
    }
  }
}

export type DiagramNodeViewProps = {
  node: ProseMirrorNode;
  editor?: Editor;
  getPos?: () => number | undefined;
  updateAttributes: (attrs: Record<string, any>) => void;
  selected: boolean;
  extension: {
    options: DiagramOptions;
  };
};
