import type { TimeOfDay } from "@/game/data/art";

/**
 * Colour grades, one per time of day, applied to rendered-art duels as a
 * 3D LUT (a 32³ strip; WebGL's ColorMapFilter). Each grade is a small set of
 * controls (lift / gain per channel, gamma, contrast, saturation), so a
 * look is tuned here in numbers, and tested, rather than in a binary file.
 */
export interface Grade {
  /** Added to the shadows, fading out toward white (r, g, b). */
  lift: [number, number, number];
  /** Multiplies the highlights (r, g, b). */
  gain: [number, number, number];
  gamma: number;
  /** Around mid-grey; 1 leaves it. */
  contrast: number;
  /** 1 leaves it; 0 is grey. */
  saturation: number;
}

export const NEUTRAL: Grade = { lift: [0, 0, 0], gain: [1, 1, 1], gamma: 1, contrast: 1, saturation: 1 };

export const GRADES: Record<TimeOfDay, Grade> = {
  // Cool first light, soft and pale gold.
  dawn: { lift: [0.01, 0.012, 0.03], gain: [1.02, 0.99, 0.95], gamma: 0.98, contrast: 1.04, saturation: 0.95 },
  // Warm, clear and a little punchy.
  noon: { lift: [0.005, 0.004, 0], gain: [1.02, 1.0, 0.97], gamma: 1, contrast: 1.06, saturation: 1.06 },
  // The afterglow: shadows toward violet, highlights toward amber, rich but not garish.
  dusk: { lift: [0.022, 0.006, 0.04], gain: [1.05, 0.99, 0.9], gamma: 0.97, contrast: 1.1, saturation: 1.08 },
  // Moonlight: cool, low saturation, deep blue shadows.
  night: { lift: [0.0, 0.012, 0.04], gain: [0.82, 0.9, 1.04], gamma: 1.05, contrast: 1.08, saturation: 0.72 },
  // Storm-dark: heavy, cool and drained, the highlights kept hard.
  storm: { lift: [0.006, 0.01, 0.022], gain: [0.9, 0.94, 1.0], gamma: 1.04, contrast: 1.14, saturation: 0.62 },
};

/** Between two grades. */
export function mixGrade(a: Grade, b: Grade, k: number): Grade {
  const n = (x: number, y: number) => x + (y - x) * k;
  const v = (x: Grade["lift"], y: Grade["lift"]): Grade["lift"] => [n(x[0], y[0]), n(x[1], y[1]), n(x[2], y[2])];
  return {
    lift: v(a.lift, b.lift), gain: v(a.gain, b.gain),
    gamma: n(a.gamma, b.gamma), contrast: n(a.contrast, b.contrast), saturation: n(a.saturation, b.saturation),
  };
}

const PIVOT = 0.45;

/** One colour (0–1 each) through a grade. */
export function applyGrade(g: Grade, r: number, gr: number, b: number): [number, number, number] {
  const c = [r, gr, b].map((x, i) => {
    let v = x * g.gain[i] + g.lift[i] * (1 - x);
    v = Math.max(0, v) ** g.gamma;
    return (v - PIVOT) * g.contrast + PIVOT;
  });
  const luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => Math.min(1, Math.max(0, luma + (v - luma) * g.saturation))) as [number, number, number];
}

/**
 * The grade as a LUT strip for ColorMapFilter: `size` slices of size × size
 * side by side, blue picking the slice, red across and green down each.
 */
export function lutStrip(g: Grade, size = 32): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  const width = size * size;
  const data = new Uint8ClampedArray(new ArrayBuffer(width * size * 4));
  const k = 1 / (size - 1);
  for (let bi = 0; bi < size; bi++) {
    for (let gi = 0; gi < size; gi++) {
      for (let ri = 0; ri < size; ri++) {
        const [r, gr, b] = applyGrade(g, ri * k, gi * k, bi * k);
        const o = (gi * width + bi * size + ri) * 4;
        data[o] = Math.round(r * 255);
        data[o + 1] = Math.round(gr * 255);
        data[o + 2] = Math.round(b * 255);
        data[o + 3] = 255;
      }
    }
  }
  return { data, width, height: size };
}
