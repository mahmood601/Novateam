import { describe, expect, it } from "vitest";
import { migrateLegacyDiagramNodes } from "./migrateLegacyDiagramNodes";

describe("migrateLegacyDiagramNodes", () => {
  it("renames nested mermaid nodes to diagram without mutating the original", () => {
    const original = {
      type: "doc",
      content: [
        { type: "paragraph", text: "hello" },
        {
          type: "mermaid",
          attrs: { content: "graph TD; A-->B" },
        },
        {
          type: "box",
          content: [{ type: "mermaid", attrs: { content: "flowchart LR; X-->Y" } }],
        },
      ],
    };

    const migrated = migrateLegacyDiagramNodes(original);

    expect(migrated.content[1]?.type).toBe("diagram");
    expect(migrated.content[2]?.content?.[0]?.type).toBe("diagram");
    expect(migrated.content[0]?.type).toBe("paragraph");
    // Ensure original object was not mutated
    expect(original.content[1]?.type).toBe("mermaid");
    expect(original.content[2]?.content?.[0]?.type).toBe("mermaid");
  });

  it("returns primitives, null, and undefined unchanged", () => {
    expect(migrateLegacyDiagramNodes("mermaid")).toBe("mermaid");
    expect(migrateLegacyDiagramNodes(42)).toBe(42);
    expect(migrateLegacyDiagramNodes(null)).toBeNull();
    expect(migrateLegacyDiagramNodes(undefined)).toBeUndefined();
  });

  it("handles arrays at the top level", () => {
    expect(
      migrateLegacyDiagramNodes([{ type: "mermaid" }, { type: "paragraph" }]),
    ).toEqual([{ type: "diagram" }, { type: "paragraph" }]);
  });
});
