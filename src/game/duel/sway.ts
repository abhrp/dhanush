/**
 * Aim sway. A strong draw is hard to hold still, and holding it tires the
 * arm: the longer a heavy draw is held, the more the aim wanders.
 *
 *   amplitude = POWER_SWAY·power² + FATIGUE_SWAY·max(0, fatigue − GRACE), capped
 *   fatigue  += power² per second while drawing, recovers when not
 *
 * The wander is two slow sines, smooth enough to read and time a release.
 */

const DEG = Math.PI / 180;
/** Sway at full draw with a fresh arm. */
export const POWER_SWAY = 1.4 * DEG;
/** Extra sway per unit of fatigue past the grace period. */
export const FATIGUE_SWAY = 6 * DEG;
/** Fatigue that can be held without trembling (≈ 0.8 s at full draw). */
export const GRACE = 0.8;
export const MAX_SWAY = 9 * DEG;
/** Fatigue recovered per second while not drawing. */
export const RECOVERY = 1.5;

export interface SwayState {
  fatigue: number;
  /** Random phase so two archers never sway in step. */
  phase: number;
}

export function createSway(phase = 0): SwayState {
  return { fatigue: 0, phase };
}

/** Advance fatigue: build while drawing at `power` (times `rate`), recover otherwise. */
export function updateSway(s: SwayState, dt: number, drawing: boolean, power: number, rate = 1): void {
  if (drawing) s.fatigue += power * power * dt * rate;
  else s.fatigue = Math.max(0, s.fatigue - RECOVERY * dt);
}

export function swayAmplitude(s: SwayState, power: number): number {
  const amp = POWER_SWAY * power * power + FATIGUE_SWAY * Math.max(0, s.fatigue - GRACE);
  return Math.min(MAX_SWAY, amp);
}

/** Angle offset (radians) to add to the intended aim at time t. */
export function swayOffset(s: SwayState, power: number, t: number): number {
  const wave = 0.65 * Math.sin(2 * Math.PI * 0.9 * t + s.phase) + 0.35 * Math.sin(2 * Math.PI * 2.3 * t + 2.1 * s.phase);
  return swayAmplitude(s, power) * wave;
}

/** 0 = steady, 1 = trembling at the cap. For UI feedback. */
export function tremor(s: SwayState, power: number): number {
  const fatigueAmp = FATIGUE_SWAY * Math.max(0, s.fatigue - GRACE);
  return Math.min(1, fatigueAmp / (MAX_SWAY - POWER_SWAY * power * power || 1));
}
