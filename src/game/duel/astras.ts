import type { AstraDef, AstraId } from "../data/astras";
import { integrate, velocityFromAngle } from "./ballistics";
import { GROUND_Y, aimPointOf, shoulderOf, type Side } from "./layout";
import { opponentOf, type DuelSim } from "./sim";

/** Draw power that counts as a full draw for an astra. */
export const FULL_DRAW_POWER = 0.97;
/** The mantra drains this many times faster than it builds when the aim strays. */
export const MANTRA_DRAIN = 2.5;
/** Once the mantra completes, seconds to release while still aligned. */
export const INVOKED_WINDOW = 0.6;
/** While invoking, the archer's focus steadies the bow (sway × this)... */
export const ASTRA_STEADY = 0.35;
/** ...and the arm tires more slowly (fatigue × this). */
export const ASTRA_FATIGUE = 0.5;

/**
 * How far (px) an arrow loosed now would pass from the enemy's heart: the
 * closest approach of its predicted flight, under the current air.
 * Also returns that closest point, for the aiming guide.
 */
export function aimError(
  sim: DuelSim,
  side: Side,
  angle: number,
  speed: number,
): { error: number; x: number; y: number } {
  const me = sim.fighters[side];
  const foe = sim.fighters[opponentOf(side)];
  const heart = aimPointOf(foe.side, foe.x);
  const s = shoulderOf(side, me.x);
  const p = { x: s.x, y: s.y, ...velocityFromAngle(angle, speed) };
  const air = sim.air;
  const dt = 1 / 120;
  let best = { error: Infinity, x: s.x, y: s.y };
  for (let t = 0; t < 3; t += dt) {
    const x0 = p.x;
    const y0 = p.y;
    integrate(p, dt, air);
    // Closest point to the heart on this little segment.
    const dx = p.x - x0;
    const dy = p.y - y0;
    const len2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((heart.x - x0) * dx + (heart.y - y0) * dy) / len2));
    const cx = x0 + dx * k;
    const cy = y0 + dy * k;
    const d = Math.hypot(heart.x - cx, heart.y - cy);
    if (d < best.error) best = { error: d, x: cx, y: cy };
    const past = (p.x - heart.x) * Math.sign(p.vx) > 40;
    if (p.y >= GROUND_Y || past) break;
  }
  return best;
}

/** The player's invocation of one astra, while drawing. */
export interface Invocation {
  astra: AstraId;
  /** Seconds of steady aim gathered. */
  mantra: number;
  /** Seconds left to release once invoked; 0 = not invoked. */
  window: number;
  /** Aim is true on the heart right now (at full draw). */
  aligned: boolean;
  /** Last measured miss distance (px). */
  error: number;
}

export function createInvocation(astra: AstraId): Invocation {
  return { astra, mantra: 0, window: 0, aligned: false, error: Infinity };
}

/**
 * Advance the invocation. Returns "invoked" on the step the mantra
 * completes and "lost" when the release window runs out (the mantra must
 * then be gathered again).
 */
export function stepInvocation(
  inv: Invocation,
  def: AstraDef,
  dt: number,
  power: number,
  error: number,
): "invoked" | "lost" | null {
  inv.error = error;
  inv.aligned = power >= FULL_DRAW_POWER && error <= def.tolerance;
  if (inv.window > 0) {
    inv.window -= dt;
    if (inv.window > 0) return null;
    inv.window = 0;
    inv.mantra = 0;
    return "lost";
  }
  inv.mantra = inv.aligned ? inv.mantra + dt : Math.max(0, inv.mantra - MANTRA_DRAIN * dt);
  if (inv.mantra >= def.mantra) {
    inv.mantra = def.mantra;
    inv.window = INVOKED_WINDOW;
    return "invoked";
  }
  return null;
}

/** The astra goes only if invoked and still aimed true at the moment of release. */
export function canLoose(inv: Invocation): boolean {
  return inv.window > 0 && inv.aligned;
}
