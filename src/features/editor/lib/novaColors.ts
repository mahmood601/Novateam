// The 7 real colors from theme1.xml (the team's actual Word template).
// No approximated/invented colors — every value is a real accent used
// in the original design. Keys match NovaColor in ../types/novaAst.ts.

import type { NovaColor } from "../types/novaAst";

export const NOVA_COLOR_HEX: Record<NovaColor, string> = {
  rose: "#D00054",   // lt2
  orange: "#FF9933", // accent1
  blue: "#3399FF",   // accent2
  green: "#00B050",  // accent3
  yellow: "#BF8F00", // accent4
  purple: "#CC00FF", // accent5
  pink: "#FF3BFF",   // accent6
};

/**
 * Order in which a diagram's series (pie slices, bars, branches...) are
 * painted: series 1 is ALWAYS the section's own color, so the chart belongs
 * to the section it sits in. The rest follow a fixed order chosen so that
 * neighbours are easy to tell apart (cool/warm alternating, similar hues
 * like orange/yellow and purple/pink kept far apart):
 *   section, blue, green, rose, purple, orange, yellow, pink  (minus section)
 */
const DISTINCT_TAIL: NovaColor[] = [
  "blue", "green", "rose", "purple", "orange", "yellow", "pink",
];

export function diagramSeriesOrder(accent: NovaColor | null | undefined): NovaColor[] {
  const first: NovaColor = accent ?? "blue";
  return [first, ...DISTINCT_TAIL.filter((c) => c !== first)];
}

export function novaColorHex(color: NovaColor): string {
  return NOVA_COLOR_HEX[color];
}