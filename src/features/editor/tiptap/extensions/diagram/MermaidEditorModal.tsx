import { Component, createEffect, createSignal, onCleanup, Show } from "solid-js";
import { Portal } from "@solidjs/web";
import { sendToGemini } from "@/features/shared/services/gemini";

export interface MermaidEditorModalProps {
  open: boolean;
  initialCode: string;
  onSave: (code: string) => void;
  onClose: () => void;
}

const DIAGRAM_SYSTEM_PROMPT = `أنت خبير متخصص في كتابة وتصميم مخططات Mermaid.js المتوافقة مع محرك Pele (pele.run).
مهمتك الوحيدة: إنشاء أو تعديل كود Mermaid صالح 100% وفق طلب المستخدم.

قواعد صارمة:
1. أعد كود Mermaid فقط بدون أي شرح أو مقدمة أو خاتمة.
2. لا تحط الناتج بعلامات \`\`\` إن أمكن، وإن استخدمتها استخدم كتلة واحدة فقط.
3. استخدم صياغة قياسية مدعومة في Mermaid 11/12 وPele (مثل flowchart TD/LR, sequenceDiagram, classDiagram, stateDiagram-v2, erDiagram, gantt, pie, mindmap).
4. في مخططات flowchart استخدم معرفات عقد إنجليزية بسيطة (مثل A, B, C أو step1, step2) ونصوصاً عربية واضحة داخل الأقواس.
5. عند طلب ألوان أو تنسيق، استخدم أسطر style <id> fill:#...,stroke:#...,stroke-width:2px,color:#... بألوان متناسقة ومقروءة.
6. عند تعديل مخطط حالي، حافظ على كل المعلومات الأساسية وأصلح أي خطأ صياغة أو تحسّن تنظيم الأسهم.`;

function extractMermaidCode(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:mermaid|mmd|pele|diagram)?\s*\n([\s\S]*?)```/i);
  if (fence && fence[1]) {
    return fence[1].trim();
  }
  return trimmed.replace(/^```[\w-]*\s*\n?/, "").replace(/\n?```$/, "").trim();
}

const MermaidEditorModal: Component<MermaidEditorModalProps> = (props) => {
  const [latestCode, setLatestCode] = createSignal(props.initialCode || "");
  let iframeRef: HTMLIFrameElement | undefined;
  let waitingForSave = false;

  const isDark = () =>
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  const iframeSrc = () =>
    `/mermaid-editor.html?embed=1&theme=${isDark() ? "dark" : "light"}`;

  const pushCodeToIframe = () => {
    const win = iframeRef?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: "mermaid:setCode",
        code: props.initialCode || "",
        theme: isDark() ? "dark" : "light",
        aiAvailable: true,
      },
      "*",
    );
  };

  const handleAiGenerate = async (payload: {
    requestId: string;
    prompt: string;
    currentCode?: string;
    errorMessage?: string;
  }) => {
    const win = iframeRef?.contentWindow;
    if (!win) return;

    const parts: string[] = [];
    if (payload.currentCode && payload.currentCode.trim()) {
      parts.push(`المخطط الحالي:\n${payload.currentCode.trim()}`);
    }
    if (payload.errorMessage && payload.errorMessage.trim()) {
      parts.push(`خطأ الصياغة الحالي:\n${payload.errorMessage.trim()}`);
    }
    parts.push(`المطلوب:\n${payload.prompt.trim()}`);

    try {
      const res = await sendToGemini(DIAGRAM_SYSTEM_PROMPT, [], parts.join("\n\n"));
      if (res.ok) {
        const cleaned = extractMermaidCode(res.text);
        win.postMessage(
          {
            type: "mermaid:aiResult",
            requestId: payload.requestId,
            ok: true,
            code: cleaned,
          },
          "*",
        );
      } else {
        win.postMessage(
          {
            type: "mermaid:aiResult",
            requestId: payload.requestId,
            ok: false,
            error: res.message || "تعذّر الحصول على رد من Gemini",
          },
          "*",
        );
      }
    } catch (err: any) {
      win.postMessage(
        {
          type: "mermaid:aiResult",
          requestId: payload.requestId,
          ok: false,
          error: err?.message || "حدث خطأ غير متوقع أثناء الاتصال بـ Gemini",
        },
        "*",
      );
    }
  };

  createEffect(
    () => props.open,
    (isOpen) => {
      if (!isOpen) return;
      setLatestCode(props.initialCode || "");
      waitingForSave = false;

      const handleMessage = (event: MessageEvent) => {
        if (!iframeRef || event.source !== iframeRef.contentWindow) return;
        const data = event.data;
        if (!data || typeof data !== "object") return;

        if (data.type === "mermaid:ready") {
          pushCodeToIframe();
        } else if (data.type === "mermaid:rendered" && typeof data.code === "string") {
          setLatestCode(data.code);
        } else if (data.type === "mermaid:code" && typeof data.code === "string") {
          setLatestCode(data.code);
          if (waitingForSave) {
            waitingForSave = false;
            props.onSave(data.code);
          }
        } else if (
          data.type === "mermaid:aiGenerate" &&
          typeof data.requestId === "string" &&
          typeof data.prompt === "string"
        ) {
          void handleAiGenerate({
            requestId: data.requestId,
            prompt: data.prompt,
            currentCode: typeof data.currentCode === "string" ? data.currentCode : undefined,
            errorMessage: typeof data.errorMessage === "string" ? data.errorMessage : undefined,
          });
        }
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          props.onClose();
        }
      };

      window.addEventListener("message", handleMessage);
      window.addEventListener("keydown", handleKeyDown);

      onCleanup(() => {
        window.removeEventListener("message", handleMessage);
        window.removeEventListener("keydown", handleKeyDown);
      });
    },
  );

  const handleSaveClick = () => {
    const win = iframeRef?.contentWindow;
    if (!win) {
      props.onSave(latestCode());
      return;
    }
    waitingForSave = true;
    win.postMessage({ type: "mermaid:requestCode" }, "*");
    setTimeout(() => {
      if (waitingForSave) {
        waitingForSave = false;
        props.onSave(latestCode());
      }
    }, 200);
  };

  return (
    <Show when={props.open}>
      <Portal>
        <div
          class="nova-mermaid-modal"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label="محرر Pele البصري للمخططات"
          style={{
            position: "fixed",
            inset: "0",
            "z-index": "9999",
            background: "rgba(15, 23, 42, 0.65)",
            "backdrop-filter": "blur(4px)",
            display: "flex",
            "align-items": "center",
            "justify-content": "center",
            padding: "16px",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) props.onClose();
          }}
        >
          <div
            style={{
              width: "100%",
              "max-width": "1320px",
              height: "90vh",
              background: "var(--card, #ffffff)",
              color: "var(--foreground, #0f172a)",
              border: "1px solid var(--border, #e2e8f0)",
              "border-radius": "14px",
              overflow: "hidden",
              display: "flex",
              "flex-direction": "column",
              "box-shadow": "0 25px 50px -12px rgba(0, 0, 0, 0.35)",
            }}
          >
            <div
              style={{
                display: "flex",
                "align-items": "center",
                "justify-content": "space-between",
                gap: "12px",
                padding: "10px 16px",
                background: "var(--muted, #f1f5f9)",
                "border-bottom": "1px solid var(--border, #e2e8f0)",
                "flex-shrink": "0",
              }}
            >
              <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
                <span style={{ "font-weight": "700", "font-size": "14px" }}>
                  محرر المخططات البصري (Pele + Gemini)
                </span>
                <span
                  style={{
                    "font-size": "12px",
                    color: "var(--muted-foreground, #64748b)",
                  }}
                >
                  متجاوب • أشكال وألوان • أسهم • مساعد ذكي
                </span>
              </div>

              <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
                <button
                  type="button"
                  onClick={handleSaveClick}
                  style={{
                    padding: "6px 14px",
                    background: "var(--primary, #2563eb)",
                    color: "var(--primary-foreground, #ffffff)",
                    border: "none",
                    "border-radius": "8px",
                    cursor: "pointer",
                    "font-size": "13px",
                    "font-weight": "600",
                  }}
                >
                  حفظ في المحاضرة
                </button>
                <button
                  type="button"
                  onClick={props.onClose}
                  style={{
                    padding: "6px 12px",
                    background: "var(--card, #ffffff)",
                    color: "var(--foreground, #0f172a)",
                    border: "1px solid var(--border, #e2e8f0)",
                    "border-radius": "8px",
                    cursor: "pointer",
                    "font-size": "13px",
                  }}
                >
                  إغلاق (Esc)
                </button>
              </div>
            </div>

            <iframe
              ref={iframeRef}
              src={iframeSrc()}
              title="محرر Pele للمخططات"
              onLoad={pushCodeToIframe}
              style={{
                flex: "1",
                width: "100%",
                border: "none",
                background: isDark() ? "#0b1120" : "#f8fafc",
              }}
            />
          </div>
        </div>
      </Portal>
    </Show>
  );
};

export default MermaidEditorModal;
