import { describe, expect, it } from "vitest";
import {
  normalizeLength,
  parseStyleString,
  stringifyStyle,
  withStyleProp,
} from "./cssStyleString";

describe("cssStyleString", () => {
  describe("parseStyleString", () => {
    it("parses valid CSS declarations into an object", () => {
      expect(
        parseStyleString("color: red; padding: 8px 16px; background: url(https://x.com/a.png)"),
      ).toEqual({
        color: "red",
        padding: "8px 16px",
        background: "url(https://x.com/a.png)",
      });
    });

    it("returns an empty object for empty or malformed strings", () => {
      expect(parseStyleString("")).toEqual({});
      expect(parseStyleString(";;; no-colon ; :empty-prop ; empty-val:")).toEqual({});
    });
  });

  describe("stringifyStyle", () => {
    it("serializes non-empty entries into a semicolon-separated string", () => {
      expect(
        stringifyStyle({
          color: "blue",
          margin: "",
          padding: "4px",
        }),
      ).toBe("color: blue; padding: 4px");
    });
  });

  describe("withStyleProp", () => {
    it("adds a new property or updates an existing one", () => {
      expect(withStyleProp("color: red", "padding", "10px")).toBe(
        "color: red; padding: 10px",
      );
      expect(withStyleProp("color: red; padding: 4px", "color", "green")).toBe(
        "color: green; padding: 4px",
      );
    });

    it("removes a property when value is empty or undefined", () => {
      expect(withStyleProp("color: red; padding: 4px", "color", "")).toBe(
        "padding: 4px",
      );
      expect(withStyleProp("color: red; padding: 4px", "padding", undefined)).toBe(
        "color: red",
      );
    });
  });

  describe("normalizeLength", () => {
    it("appends px to bare non-zero numbers", () => {
      expect(normalizeLength("300")).toBe("300px");
      expect(normalizeLength("  12.5 ")).toBe("12.5px");
      expect(normalizeLength("-8")).toBe("-8px");
    });

    it("preserves zero, units, and CSS keywords", () => {
      expect(normalizeLength("0")).toBe("0");
      expect(normalizeLength("50%")).toBe("50%");
      expect(normalizeLength("2rem")).toBe("2rem");
      expect(normalizeLength("auto")).toBe("auto");
      expect(normalizeLength("calc(100% - 20px)")).toBe("calc(100% - 20px)");
    });
  });
});
