import { describe, expect, it } from "vitest";
import { normalizeArabic } from "./arabicNormalize";

describe("normalizeArabic", () => {
  it("normalizes all alef variants to bare alef", () => {
    expect(normalizeArabic("إأآٱا")).toBe("ااااا");
    expect(normalizeArabic("الإستقلاب")).toBe(normalizeArabic("الاستقلاب"));
  });

  it("removes Arabic diacritics and tatweel", () => {
    expect(normalizeArabic("الْاسْتِقْلابُ")).toBe("الاستقلاب");
    expect(normalizeArabic("الغـــدة")).toBe("الغده");
  });

  it("normalizes alef maqsura (ى) to yeh (ي)", () => {
    expect(normalizeArabic("مستشفى")).toBe("مستشفي");
  });

  it("normalizes taa marbuta (ة) to haa (ه)", () => {
    expect(normalizeArabic("المحاضرة")).toBe("المحاضره");
  });

  it("lowercases Latin characters and trims whitespace", () => {
    expect(normalizeArabic("  TSH Hormone  ")).toBe("tsh hormone");
  });

  it("returns empty string for empty or whitespace-only input", () => {
    expect(normalizeArabic("")).toBe("");
    expect(normalizeArabic("   ")).toBe("");
  });
});
