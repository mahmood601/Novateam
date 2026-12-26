import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { extractLectureBlocks } from "./lectureBlocks";

describe("extractLectureBlocks", () => {
  it("returns an empty array for null, undefined, or non-doc content", () => {
    expect(extractLectureBlocks(null)).toEqual([]);
    expect(extractLectureBlocks(undefined)).toEqual([]);
    expect(extractLectureBlocks({ type: "paragraph", content: [] })).toEqual([]);
    expect(extractLectureBlocks({ type: "doc" })).toEqual([]);
  });

  it("extracts headings and paragraphs and tracks nearest preceding heading", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "المقدمة" }] },
        { type: "paragraph", content: [{ type: "text", text: "فقرة أولى" }] },
        { type: "heading", content: [{ type: "text", text: "الاستقلاب" }] },
        { type: "paragraph", content: [{ type: "text", text: "فقرة ثانية" }] },
      ],
    };

    expect(extractLectureBlocks(doc)).toEqual([
      { blockIndex: 0, nodeType: "heading", text: "المقدمة", headingText: null },
      { blockIndex: 1, nodeType: "paragraph", text: "فقرة أولى", headingText: "المقدمة" },
      { blockIndex: 2, nodeType: "heading", text: "الاستقلاب", headingText: null },
      { blockIndex: 3, nodeType: "paragraph", text: "فقرة ثانية", headingText: "الاستقلاب" },
    ]);
  });

  it("extracts text nested inside lists and tables", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "القائمة" }] },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "عنصر قائمة" }] }],
            },
          ],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "خلية جدول" }] }],
                },
              ],
            },
          ],
        },
      ],
    };

    expect(extractLectureBlocks(doc)).toEqual([
      { blockIndex: 0, nodeType: "heading", text: "القائمة", headingText: null },
      { blockIndex: 1, nodeType: "paragraph", text: "عنصر قائمة", headingText: "القائمة" },
      { blockIndex: 2, nodeType: "paragraph", text: "خلية جدول", headingText: "القائمة" },
    ]);
  });

  it("skips empty paragraphs in output while keeping blockIndex aligned", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "   " }] },
        { type: "paragraph", content: [{ type: "text", text: "محتوى" }] },
      ],
    };

    expect(extractLectureBlocks(doc)).toEqual([
      { blockIndex: 1, nodeType: "paragraph", text: "محتوى", headingText: null },
    ]);
  });

  it("concatenates multiple inline text nodes inside a single block", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "الغدة " },
            { type: "text", text: "الدرقية", marks: [{ type: "bold" }] },
          ],
        },
      ],
    };

    expect(extractLectureBlocks(doc)[0]?.text).toBe("الغدة الدرقية");
  });
});
