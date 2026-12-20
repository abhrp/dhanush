import { integrate } from "./ballistics";
import { shoulderOf, trackOf, type Side } from "./layout";
import { MAX_SPEED, MIN_SPEED, driveOf, type Arrow, type DuelSim } from "./sim";

const DT = 1 / 60;
/** Don't plan meetings closer than this to either archer. */
const SAFE_GAP = 60;

/**
 * Find a shot, released `delaySteps` simulation steps from now, whose
 * arrow meets the incoming one in flight. Returns the earliest feasible
 * meeting, or null.
 *
 * Start from the drag-free launch velocity that reaches point P after
 * n steps (T = n·dt): v = (P − S)/T − ½·g·T, plus ½·g·dt for the
 * simulation's semi-implicit Euler steps. Then correct for drag and wind
 * by simulating the shot and nudging v by the miss divided by T.
 */
export function solveIntercept(
  sim: DuelSim,
  side: Side,
  incoming: Arrow,
  delaySteps: number,
): { angle: number; speed: number } | null {
  const me = sim.fighters[side];
  // The archer reins in to shoot: aim from where the chariot will stop.
  const { min, max } = trackOf(side, sim.earthSplitAt !== null);
  const stopX = Math.min(max, Math.max(min, me.x + (Math.sign(me.vx) * me.vx * me.vx) / (2 * driveOf(me).drag)));
  const from = shoulderOf(side, stopX);
  const foeX = sim.fighters[incoming.side].x;
  const lo = Math.min(from.x, foeX) + SAFE_GAP;
  const hi = Math.max(from.x, foeX) - SAFE_GAP;

  const air = sim.air;
  const g = air.gravity;
  const p = { ...incoming };
  for (let m = 1; m < 180; m++) {
    integrate(p, DT, air);
    const n = m - delaySteps; // steps our arrow will have flown
    if (n < 8) continue;
    if (p.x < lo || p.x > hi) continue;
    const T = n * DT;
    let vx = (p.x - from.x) / T;
    let vy = (p.y - from.y) / T - 0.5 * g * T - 0.5 * g * DT;
    for (let k = 0; k < 6; k++) {
      const q = { x: from.x, y: from.y, vx, vy };
      for (let i = 0; i < n; i++) integrate(q, DT, air);
      const ex = p.x - q.x;
      const ey = p.y - q.y;
      if (Math.hypot(ex, ey) < 1) break;
      vx += ex / T;
      vy += ey / T;
    }
    const speed = Math.hypot(vx, vy);
    if (speed < MIN_SPEED || speed > MAX_SPEED) continue;
    if (Math.sign(vx) !== me.facing) continue;
    return { angle: Math.atan2(vy, vx), speed };
  }
  return null;
}
