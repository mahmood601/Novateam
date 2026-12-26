import { describe, expect, it } from "vitest";
import { diagramSeriesOrder, NOVA_COLOR_HEX, novaColorHex } from "./novaColors";

describe("novaColors", () => {
  it("returns the matching hex value for each NovaColor", () => {
    expect(novaColorHex("rose")).toBe("#D00054");
    expect(novaColorHex("blue")).toBe("#3399FF");
    expect(novaColorHex("green")).toBe("#00B050");
  });

  it("places the requested accent color first with all 7 unique colors", () => {
    const order = diagramSeriesOrder("purple");
    expect(order[0]).toBe("purple");
    expect(order).toHaveLength(Object.keys(NOVA_COLOR_HEX).length);
    expect(new Set(order).size).toBe(order.length);
  });

  it("defaults to blue when accent is null or undefined", () => {
    expect(diagramSeriesOrder(null)[0]).toBe("blue");
    expect(diagramSeriesOrder(undefined)[0]).toBe("blue");
  });
});
