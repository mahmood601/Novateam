import type { Editor } from "@tiptap/core";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportEditorJson(editor: Editor | undefined, filename: string) {
  if (!editor) return;
  const blob = new Blob([JSON.stringify(editor.getJSON(), null, 2)], {
    type: "application/json",
  });
  downloadBlob(blob, filename);
}

export function exportEditorMarkdown(
  editor: Editor | undefined,
  filename: string,
) {
  if (!editor) return;
  const markdown = editor.getMarkdown();
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  downloadBlob(blob, filename);
}
