import { STAGE_H, STAGE_W } from "../layout";
import { mixGrade, type Grade } from "./grade";
import { mixRig, type LightRig } from "./lights";

/*
 * The sky after two Brahmastras have met: ember red for the rest of the
 * duel, whatever the time of day. The backdrop is darkened to red (which
 * keeps its clouds), a glow like a burning horizon is added, and the colour
 * grade and the actors' light follow.
 */

/** Seconds for the sky to turn. */
export const EMBER_TIME = 3;

/** How far past the stage the tint reaches (camera shake and zoom). */
export const EMBER_BLEED = 80;

/** Top to bottom of the stage: multiplied into the backdrop, then added to it. The horizon is at two thirds. */
const MULTIPLY: readonly [number, string][] = [
  [0, "rgb(96,26,24)"],
  [0.45, "rgb(172,56,38)"],
  [0.66, "rgb(250,124,76)"],
  [0.72, "rgb(196,132,112)"],
  [1, "rgb(150,104,92)"],
];
const ADD: readonly [number, string][] = [
  [0, "rgba(34,3,3,1)"],
  [0.4, "rgba(66,12,6,1)"],
  [0.64, "rgba(124,42,14,1)"],
  [0.68, "rgba(34,9,4,1)"],
  [1, "rgba(6,1,0,1)"],
];

export function emberGradient(g: CanvasRenderingContext2D, kind: "multiply" | "add", y0: number, y1: number): CanvasGradient {
  const grad = g.createLinearGradient(0, y0, 0, y1);
  for (const [at, colour] of kind === "multiply" ? MULTIPLY : ADD) grad.addColorStop(at, colour);
  return grad;
}

/** Turn what is drawn so far on a canvas ember red by `k` (the fallback renderer). */
export function paintEmber(g: CanvasRenderingContext2D, k: number): void {
  if (k <= 0) return;
  g.save();
  g.globalAlpha = k;
  for (const kind of ["multiply", "add"] as const) {
    g.globalCompositeOperation = kind === "add" ? "lighter" : "multiply";
    g.fillStyle = emberGradient(g, kind, 0, STAGE_H);
    g.fillRect(-EMBER_BLEED, -EMBER_BLEED, STAGE_W + 2 * EMBER_BLEED, STAGE_H + 2 * EMBER_BLEED);
  }
  g.restore();
}

/** Red shadows, hot highlights, the greens and blues burnt out. */
const EMBER_GRADE: Grade = { lift: [0.02, 0.002, 0.004], gain: [1.04, 0.93, 0.86], gamma: 1.02, contrast: 1.12, saturation: 0.92 };

/** Lit by a burning sky, and from below by the fire in the earth. */
const EMBER_RIG: LightRig = {
  sky: [0.66, 0.42, 0.38],
  ground: [0.56, 0.26, 0.17],
  key: { dir: [0, 0.6, 0.8], colour: [0.3, 0.2, 0.16] },
  rim: [0.8, 0.28, 0.12],
  shadow: { drop: 0.1, skew: 0, alpha: 0.2, contact: 0.5 },
};

export const emberGrade = (from: Grade, k: number): Grade => mixGrade(from, EMBER_GRADE, k);
export const emberRig = (from: LightRig, k: number): LightRig => mixRig(from, EMBER_RIG, k);

/** One 0xRRGGBB colour toward another. */
export function mixColour(a: number, b: number, k: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k) << s;
  return ch(16) | ch(8) | ch(0);
}
