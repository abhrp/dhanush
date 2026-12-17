import { describe, expect, it } from "vitest";
import { ASTRAS } from "./astras";

/** sRGB hex to linear RGB. */
const linear = (hex: string) =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

/** Colour vision deficiencies at full strength (Machado, Oliveira & Fernandes 2009), on linear RGB. */
const VISION: Record<string, number[][]> = {
  typical: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};

/** CIELAB (D65) of linear RGB. */
function lab([r, g, b]: number[]): number[] {
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const seen = (hex: string, m: number[][]) => lab(m.map((row) => Math.min(1, Math.max(0, row[0] * linear(hex)[0] + row[1] * linear(hex)[1] + row[2] * linear(hex)[2]))));

describe("astra colours", () => {
  it("stay apart for colour-blind eyes too (ΔE ≥ 9 for every pair, in every kind of vision)", () => {
    for (const [vision, m] of Object.entries(VISION))
      for (let i = 0; i < ASTRAS.length; i++)
        for (let j = i + 1; j < ASTRAS.length; j++) {
          const [a, b] = [seen(ASTRAS[i].color, m), seen(ASTRAS[j].color, m)];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          expect(d, `${ASTRAS[i].id} / ${ASTRAS[j].id}, ${vision}`).toBeGreaterThanOrEqual(9);
        }
  });
});
