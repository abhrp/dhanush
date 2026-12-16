import type { Rng } from "../engine/rng";

/**
 * Wind for one duel: a steady push in one direction plus optional gusts
 * (two slow sine waves, so it rises and falls smoothly). Deterministic in time.
 */
export interface Wind {
  /** Push in px/s² at time t (+ = toward the right). */
  at(t: number): number;
  /** Strongest the wind can get, for scaling the gauge. */
  readonly peak: number;
}

export function createWind(strength: number, gusting: boolean, rng: Rng): Wind {
  if (strength <= 0) return { at: () => 0, peak: 0 };
  const dir = rng() < 0.5 ? -1 : 1;
  const gust = gusting ? 0.55 * strength : 0.12 * strength;
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  return {
    at: (t) => dir * (strength + gust * (0.6 * Math.sin(0.45 * t + p1) + 0.4 * Math.sin(1.3 * t + p2))),
    peak: strength + gust,
  };
}

export const CALM: Wind = { at: () => 0, peak: 0 };
