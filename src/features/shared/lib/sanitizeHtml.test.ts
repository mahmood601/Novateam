// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";

let cleanStyleString: typeof import("./sanitizeHtml").cleanStyleString;
let escapeHtml: typeof import("./sanitizeHtml").escapeHtml;
let sanitizeHtml: typeof import("./sanitizeHtml").sanitizeHtml;

beforeAll(async () => {
  if (typeof globalThis.window === "undefined") {
    const { JSDOM } = await import("jsdom");
    const dom = new JSDOM("<!doctype html><html><body></body></html>");
    const win = dom.window as unknown as Window & typeof globalThis;
    Object.defineProperty(globalThis, "window", { value: win, configurable: true });
    Object.defineProperty(globalThis, "document", { value: win.document, configurable: true });
    Object.defineProperty(globalThis, "Element", { value: win.Element, configurable: true });
    Object.defineProperty(globalThis, "Node", { value: win.Node, configurable: true });
    Object.defineProperty(globalThis, "DOMParser", { value: win.DOMParser, configurable: true });
  }

  const mod = await import("./sanitizeHtml");
  cleanStyleString = mod.cleanStyleString;
  escapeHtml = mod.escapeHtml;
  sanitizeHtml = mod.sanitizeHtml;
});

describe("sanitizeHtml utilities", () => {
  describe("escapeHtml", () => {
    it("escapes HTML special characters", () => {
      expect(escapeHtml(`<script>"a" & 'b'</script>`)).toBe(
        "&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;",
      );
    });

    it("handles null, undefined, and numbers safely", () => {
      expect(escapeHtml(null)).toBe("");
      expect(escapeHtml(undefined)).toBe("");
      expect(escapeHtml(42)).toBe("42");
    });
  });

  describe("cleanStyleString", () => {
    it("keeps safe layout and color declarations", () => {
      const result = cleanStyleString(
        "color: red; padding: 8px 12px; --Custom-Var: #fff; display: flex",
      );
      expect(result).toBe(
        "color: red; padding: 8px 12px; --Custom-Var: #fff; display: flex",
      );
    });

    it("removes dangerous values and properties", () => {
      const result = cleanStyleString(
        "background: url(https://evil.test/x.png); content: 'x'; behavior: url(x); position: fixed; color: blue",
      );
      expect(result).toBe("color: blue");
    });

    it("removes sticky positioning and CSS comment obfuscation", () => {
      const result = cleanStyleString(
        "position: sticky; background: /*hi*/url(x); margin-top: 4px",
      );
      expect(result).toBe("margin-top: 4px");
    });

    it("returns empty string for empty input", () => {
      expect(cleanStyleString("")).toBe("");
    });
  });

  describe("sanitizeHtml", () => {
    it("returns empty string for empty input", () => {
      expect(sanitizeHtml("")).toBe("");
    });

    it("strips script tags, event handlers, and forbidden tags", () => {
      const dirty =
        `<p onclick="alert(1)">Hello</p><script>alert(2)</script><iframe src="https://evil.test"></iframe><form><input></form>`;
      const clean = sanitizeHtml(dirty);
      expect(clean).toContain("<p>Hello</p>");
      expect(clean).not.toContain("<script");
      expect(clean).not.toContain("onclick");
      expect(clean).not.toContain("<iframe");
      expect(clean).not.toContain("<form");
      expect(clean).not.toContain("<input");
    });

    it("adds rel='noopener noreferrer nofollow' to target='_blank' links", () => {
      const clean = sanitizeHtml(`<a href="https://example.com" target="_blank">Link</a>`);
      expect(clean).toContain(`target="_blank"`);
      expect(clean).toContain(`rel="noopener noreferrer nofollow"`);
    });

    it("cleans inline style attributes", () => {
      const clean = sanitizeHtml(
        `<div style="position: fixed; color: green; background: url(x)">Box</div>`,
      );
      expect(clean).toContain(`style="color: green"`);
      expect(clean).not.toContain("fixed");
      expect(clean).not.toContain("url(");
    });

    it("preserves mermaid/diagram arrow syntax (-->) inside data-content on diagram divs", () => {
      const html = `<div data-type="diagram" data-content="graph TD; A --> B"></div>`;
      const clean = sanitizeHtml(html);
      expect(clean).toContain(`data-content="graph TD; A --> B"`);
    });
  });
});