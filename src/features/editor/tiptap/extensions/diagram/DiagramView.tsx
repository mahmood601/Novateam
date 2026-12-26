// src/extensions/diagram/DiagramView.tsx
import {
  Component,
  createSignal,
  createEffect,
  onCleanup,
  Show,
  untrack,
} from "solid-js";
import type { DiagramNodeViewProps } from "./types";
import { renderDiagramToSvg } from "@/features/editor/lib/diagram-renderer";
import { sectionColorAt } from "@/features/editor/lib/sectionColors";
import { escapeHtml } from "@/features/shared/lib/sanitizeHtml";
import MermaidEditorModal from "./MermaidEditorModal";

const DiagramView: Component<DiagramNodeViewProps> = (props) => {
  const [isEditing, setIsEditing] = createSignal(false);
  const [isVisualOpen, setIsVisualOpen] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [isRendering, setIsRendering] = createSignal(false);

  let containerRef: HTMLDivElement | undefined;
  let textareaRef: HTMLTextAreaElement | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  const content = () => props.node.attrs.content || "";
  const widthPct = () => {
    const w = Number(props.node.attrs.width ?? 100);
    return Number.isFinite(w) ? Math.min(100, Math.max(25, w)) : 100;
  };
  const maxHeightPx = () => {
    const h = Number(props.node.attrs.maxHeight);
    return Number.isFinite(h) && h > 0 ? h : null;
  };
  const setWidthPct = (w: number) =>
    props.updateAttributes({ width: Math.min(100, Math.max(25, w)) });
  const setMaxHeightPx = (h: number | null) =>
    props.updateAttributes({ maxHeight: h && h > 0 ? h : null });

  // Color of the section this diagram sits in (same rule the reading view and
  // the print use), so the chart looks the same everywhere.
  const sectionAccent = () => {
    try {
      const pos = props.getPos?.();
      return props.editor && pos != null
        ? sectionColorAt(props.editor.state, pos)
        : null;
    } catch {
      return null;
    }
  };

  const renderDiagram = async (code: string) => {
    if (!containerRef || !code.trim()) return;

    setIsRendering(true);
    setError(null);

    try {
      const svg = await renderDiagramToSvg(code, false, sectionAccent());

      if (containerRef) {
        containerRef.innerHTML = svg;
      }
    } catch (err: any) {
      const message = err?.message || "فشل في رسم المخطط";
      setError(message);

      if (containerRef) {
        containerRef.innerHTML = `
          <pre style="
            color: var(--destructive);
            background: color-mix(in srgb, var(--destructive) 12%, var(--card));
            padding: 12px;
            border-radius: 6px;
            font-size: 13px;
            white-space: pre-wrap;
            overflow-x: auto;
          ">${escapeHtml(code)}</pre>
        `;
      }
    } finally {
      setIsRendering(false);
    }
  };

createEffect(
  () => (!isEditing() ? content() : undefined),
  (code) => {
    if (!code) return;

    const timer = setTimeout(() => {
      renderDiagram(code);
    }, props.extension.options.debounceMs ?? 350);

    return () => clearTimeout(timer);
  }
);


  onCleanup(() => {
    clearTimeout(debounceTimer);
  });

  const handleSave = () => {
    const newContent = textareaRef?.value ?? "";
    props.updateAttributes({ content: newContent });
    setIsEditing(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleSave();
    }
    if (e.key === "Escape") {
      setIsEditing(false);
    }
  };

  return (
    <div
      class="nova-diagram"
      data-drag-handle
      style={{
        "border-radius": "10px",
        border: props.selected
          ? "2px solid var(--primary)"
          : "1px solid var(--border)",
        background: "var(--card)",
        margin: "1.25rem 0",
        overflow: "hidden",
        transition: "border-color 0.15s ease",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          "align-items": "center",
          "justify-content": "space-between",
          padding: "8px 12px",
          background: "var(--muted)",
          "border-bottom": "1px solid var(--border)",
          "font-size": "12px",
          color: "var(--muted-foreground)",
          "user-select": "none",
        }}
      >
        <span style={{ "font-weight": "500" }}>Diagram</span>
        <div style={{ display: "flex", gap: "6px", "align-items": "center", "flex-wrap": "wrap" }}>
          <Show when={!isEditing()}>
            <div style={{ display: "flex", "align-items": "center", gap: "4px" }}>
              {[50, 75, 100].map((w) => (
                <button
                  type="button"
                  aria-label={`عرض المخطط ${w}%`}
                  onClick={() => setWidthPct(w)}
                  style={{
                    padding: "2px 6px",
                    "font-size": "11px",
                    "border-radius": "4px",
                    border: "1px solid var(--border)",
                    background: widthPct() === w ? "var(--primary)" : "var(--card)",
                    color:
                      widthPct() === w
                        ? "var(--primary-foreground)"
                        : "var(--foreground)",
                    cursor: "pointer",
                  }}
                >
                  {w}%
                </button>
              ))}
              <select
                aria-label="أقصى ارتفاع للمخطط"
                value={maxHeightPx() ?? ""}
                onChange={(e) => {
                  const v = Number(e.currentTarget.value);
                  setMaxHeightPx(Number.isFinite(v) && v > 0 ? v : null);
                }}
                style={{
                  padding: "2px 4px",
                  "font-size": "11px",
                  "border-radius": "4px",
                  border: "1px solid var(--border)",
                  background: "var(--card)",
                  color: "var(--foreground)",
                }}
              >
                <option value="">ارتفاع تلقائي</option>
                <option value="220">220px</option>
                <option value="320">320px</option>
                <option value="450">450px</option>
                <option value="600">600px</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setIsVisualOpen(true)}
              style={{
                padding: "3px 10px",
                "font-size": "12px",
                background: "var(--primary)",
                color: "var(--primary-foreground)",
                border: "none",
                "border-radius": "5px",
                cursor: "pointer",
                "font-weight": "500",
              }}
            >
              محرر بصري
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              style={{
                padding: "3px 10px",
                "font-size": "12px",
                background: "var(--card)",
                color: "var(--foreground)",
                border: "1px solid var(--border)",
                "border-radius": "5px",
                cursor: "pointer",
              }}
            >
              تعديل سريع
            </button>
          </Show>
        </div>
      </div>

      {/* Edit Mode */}
      <Show when={isEditing()}>
        <div style={{ padding: "12px" }}>
          <textarea
            dir="auto"
            ref={textareaRef}
            value={content()}
            onKeyDown={handleKeyDown}
            style={{
              width: "100%",
              "min-height": "180px",
              "font-size": "13.5px",
              padding: "10px",
              border: "1px solid var(--border)",
              "border-radius": "6px",
              resize: "vertical",
              outline: "none",
              "line-height": "1.5",
              background: "var(--card)",
              color: "var(--foreground)",
            }}
            autofocus
          />
          <div
            style={{
              "margin-top": "10px",
              display: "flex",
              gap: "8px",
              "align-items": "center",
            }}
          >
            <button
              onClick={handleSave}
              style={{
                padding: "6px 14px",
                background: "var(--primary)",
                color: "var(--primary-foreground)",
                border: "none",
                "border-radius": "6px",
                cursor: "pointer",
                "font-size": "13px",
                "font-weight": "500",
              }}
            >
              حفظ (⌘↵)
            </button>
            <button
              onClick={() => setIsEditing(false)}
              style={{
                padding: "6px 14px",
                background: "var(--muted)",
                color: "var(--foreground)",
                border: "1px solid var(--border)",
                "border-radius": "6px",
                cursor: "pointer",
                "font-size": "13px",
              }}
            >
              إلغاء (Esc)
            </button>
            <span
              style={{ "font-size": "12px", color: "var(--muted-foreground)" }}
            >
              Cmd/Ctrl + Enter للحفظ
            </span>
          </div>
        </div>
      </Show>

      {/* Preview Mode */}
      <Show when={!isEditing()}>
        <div
          style={{
            padding: "16px",
            "text-align": "center",
            position: "relative",
          }}
        >
          <Show when={isRendering()}>
            <div
              style={{
                position: "absolute",
                inset: "0",
                display: "flex",
                "align-items": "center",
                "justify-content": "center",
                background: "color-mix(in srgb, var(--card) 70%, transparent)",
                "z-index": "1",
                "font-size": "13px",
                color: "var(--muted-foreground)",
              }}
            >
              جاري الرسم...
            </div>
          </Show>

          <div
            ref={containerRef}
            style={{
              display: "flex",
              "justify-content": "center",
              "overflow-x": "auto",
              "min-height": "60px",
              width: `${widthPct()}%`,
              "margin-inline": "auto",
              ...(maxHeightPx() ? { "--diagram-max-h": `${maxHeightPx()}px` } : {}),
            }}
            onDblClick={() => setIsEditing(true)}
          />

          <Show when={error()}>
            <div
              style={{
                "margin-top": "10px",
                padding: "8px 12px",
                background:
                  "color-mix(in srgb, var(--destructive) 12%, var(--card))",
                color: "var(--destructive)",
                "border-radius": "6px",
                "font-size": "13px",
                "text-align": "right",
              }}
            >
              {error()}
            </div>
          </Show>
        </div>
      </Show>

      {/* Embedded Visual Mermaid Editor Modal */}
    <Show when={isVisualOpen()}>
        <MermaidEditorModal
          open={true}
          initialCode={untrack(content)}
          onSave={(newCode) => {
            props.updateAttributes({ content: newCode });
            setIsVisualOpen(false);
          }}
          onClose={() => setIsVisualOpen(false)}
        />
      </Show>
    </div>
  );
};

export default DiagramView;
