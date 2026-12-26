import { describe, expect, it } from "vitest";
import { buildSnippet } from "./lectureSearchIndex";

describe("buildSnippet", () => {
  it("returns full text unchanged when query is not found and text is short", () => {
    expect(buildSnippet("نص قصير عن الهرمونات", "غيرموجود", 50)).toBe(
      "نص قصير عن الهرمونات",
    );
  });

  it("truncates from the start with ellipsis when query is not found and text is long", () => {
    const text = "ا".repeat(120);
    const snippet = buildSnippet(text, "غيرموجود", 20);
    expect(snippet).toBe(`${"ا".repeat(40)}…`);
  });

  it("centers snippet around a matching query with leading and trailing ellipsis", () => {
    const text = "بداية طويلة جداً للنص ثم كلمة المستهدف هنا ثم نهاية طويلة جداً للنص";
    const snippet = buildSnippet(text, "المستهدف", 10);
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippet).toContain("المستهدف");
  });

  it("matches Latin queries case-insensitively", () => {
    const text = "The thyroid gland secretes TSH-regulated hormones.";
    const snippet = buildSnippet(text, "tsh", 50);
    expect(snippet).toBe(text);
  });
});
