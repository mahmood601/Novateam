import { describe, expect, it } from "vitest";
import {
  pickBorder,
  resizeBorder,
  toInlineDelta,
  toScreenShift,
} from "./tableResizeMath";

describe("tableResizeMath", () => {
  describe("pickBorder", () => {
    it("picks the interior border near the touch point in LTR", () => {
      const hit = pickBorder({
        touchX: 198,
        rectLeft: 100,
        rectRight: 200,
        firstCol: 0,
        colspan: 1,
        colCount: 3,
        rtl: false,
        zone: 16,
      });
      expect(hit).toEqual({ border: 1, x: 200 });
    });

    it("maps inline-start to right and inline-end to left in RTL", () => {
      const hit = pickBorder({
        touchX: 103,
        rectLeft: 100,
        rectRight: 200,
        firstCol: 0,
        colspan: 1,
        colCount: 3,
        rtl: true,
        zone: 16,
      });
      expect(hit).toEqual({ border: 1, x: 100 });
    });

    it("ignores outer table edges (border 0 and border colCount)", () => {
      const leftOuter = pickBorder({
        touchX: 0,
        rectLeft: 0,
        rectRight: 100,
        firstCol: 0,
        colspan: 1,
        colCount: 3,
        rtl: false,
        zone: 16,
      });
      expect(leftOuter).toBeNull();

      const rightOuter = pickBorder({
        touchX: 300,
        rectLeft: 200,
        rectRight: 300,
        firstCol: 2,
        colspan: 1,
        colCount: 3,
        rtl: false,
        zone: 16,
      });
      expect(rightOuter).toBeNull();
    });

    it("keeps the middle third of narrow cells untappable as a resize handle", () => {
      const hit = pickBorder({
        touchX: 115,
        rectLeft: 100,
        rectRight: 130,
        firstCol: 1,
        colspan: 1,
        colCount: 3,
        rtl: false,
        zone: 20, // clamped to width / 3 = 10
      });
      expect(hit).toBeNull();
    });
  });

  describe("resizeBorder", () => {
    it("moves width between adjacent columns while preserving total width", () => {
      const result = resizeBorder([100, 100, 100], 1, 25, 40);
      expect(result).toEqual({ widths: [125, 75, 100], delta: 25 });
    });

    it("clamps delta to minPx for both columns", () => {
      expect(resizeBorder([100, 100], 1, 80, 40)).toEqual({
        widths: [160, 40],
        delta: 60,
      });
      expect(resizeBorder([100, 100], 1, -80, 40)).toEqual({
        widths: [40, 160],
        delta: -60,
      });
    });

    it("does not force an already-narrow column wider", () => {
      const result = resizeBorder([20, 100], 1, -15, 40);
      expect(result).toEqual({ widths: [20, 100], delta: 0 });
    });
  });

  describe("axis conversions", () => {
    it("inverts delta direction for RTL and accounts for scale", () => {
      expect(toInlineDelta(40, 2, false)).toBe(20);
      expect(toInlineDelta(40, 2, true)).toBe(-20);
      expect(toScreenShift(20, 2, false)).toBe(40);
      expect(toScreenShift(20, 2, true)).toBe(-40);
    });

    it("guards against zero scale by falling back to 1", () => {
      expect(toInlineDelta(30, 0, false)).toBe(30);
      expect(toScreenShift(30, 0, false)).toBe(30);
    });
  });
});
