import { describe, expect, it } from "vitest";
import { emptyQStore, toCamel, toSnake } from "./helpers";

describe("quiz service helpers", () => {
  describe("emptyQStore", () => {
    it("provides four empty option slots and default correctIndex 0", () => {
      expect(emptyQStore.options).toEqual(["", "", "", ""]);
      expect(emptyQStore.correctIndex).toBe(0);
      expect(emptyQStore.season_id).toBeNull();
      expect(emptyQStore.year_id).toBeNull();
    });
  });

  describe("toSnake", () => {
    it("maps camelCase fields to snake_case and filters out empty options", () => {
      const result = toSnake({
        season_id: 2,
        year_id: 2025,
        question: "ما هو؟",
        explanation: "شرح",
        options: ["أ", "", "ب", ""],
        correctIndex: 1,
        user_id: "u-1",
        passage_id: 9,
      });

      expect(result).toEqual({
        season_id: 2,
        year_id: 2025,
        question: "ما هو؟",
        explanation: "شرح",
        options: ["أ", "ب"],
        correct_index: 1,
        created_by: "u-1",
        passage_id: 9,
      });
    });

    it("normalizes empty optional fields to null", () => {
      const result = toSnake({
        question: "سؤال",
        explanation: "",
        options: ["خيار"],
        correctIndex: 0,
        user_id: "",
      });

      expect(result.season_id).toBeNull();
      expect(result.year_id).toBeNull();
      expect(result.explanation).toBeNull();
      expect(result.created_by).toBeNull();
      expect(result.passage_id).toBeNull();
    });
  });

  describe("toCamel", () => {
    it("maps a database row to QuestionUI with defaults", () => {
      const ui = toCamel({
        id: "q-1",
        subject_id: "s-1",
        season_id: 3,
        year_id: 2026,
        question: "سؤال؟",
        explanation: null,
        options: undefined,
        correct_index: 2,
        created_by: "u-2",
        season: { name: "فصل أول", value: 1 },
        year: { name: "2026", value: 2026 },
      });

      expect(ui).toEqual({
        $id: "q-1",
        subject_id: "s-1",
        season_id: 3,
        year_id: 2026,
        question: "سؤال؟",
        explanation: null,
        options: [],
        correctIndex: 2,
        user_id: "u-2",
        seasonName: "فصل أول",
        seasonValue: 1,
        yearName: "2026",
        yearValue: 2026,
        passage_id: null,
        status: "published",
      });
    });
  });
});
