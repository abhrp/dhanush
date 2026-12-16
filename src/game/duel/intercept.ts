import { integrate } from "./ballistics";
import { TRACK, shoulderOf, type Side } from "./layout";
import { CHARIOT_BRAKE, GRAVITY, MAX_SPEED, MIN_SPEED, type Arrow, type DuelSim } from "./sim";

const DT = 1 / 60;
/** Don't plan meetings closer than this to either archer. */
const SAFE_GAP = 60;

/**
 * Find a shot, released `delaySteps` simulation steps from now, whose
 * arrow meets the incoming one in flight. Returns the earliest feasible
 * meeting, or null.
 *
 * Under constant gravity, the launch velocity that reaches point P after
 * n steps (T = n·dt) is v = (P − S)/T − ½·g·T, plus a ½·g·dt term for the
 * simulation's semi-implicit Euler integration.
 */
export function solveIntercept(
  sim: DuelSim,
  side: Side,
  incoming: Arrow,
  delaySteps: number,
): { angle: number; speed: number } | null {
  const me = sim.fighters[side];
  // The archer reins in to shoot: aim from where the chariot will stop.
  const { min, max } = TRACK[side];
  const stopX = Math.min(max, Math.max(min, me.x + (Math.sign(me.vx) * me.vx * me.vx) / (2 * CHARIOT_BRAKE)));
  const from = shoulderOf(side, stopX);
  const foeX = sim.fighters[incoming.side].x;
  const lo = Math.min(from.x, foeX) + SAFE_GAP;
  const hi = Math.max(from.x, foeX) - SAFE_GAP;

  const p = { ...incoming };
  for (let m = 1; m < 180; m++) {
    integrate(p, DT, GRAVITY);
    const n = m - delaySteps; // steps our arrow will have flown
    if (n < 8) continue;
    if (p.x < lo || p.x > hi) continue;
    const T = n * DT;
    const vx = (p.x - from.x) / T;
    const vy = (p.y - from.y) / T - 0.5 * GRAVITY * T - 0.5 * GRAVITY * DT;
    const speed = Math.hypot(vx, vy);
    if (speed < MIN_SPEED || speed > MAX_SPEED) continue;
    if (Math.sign(vx) !== me.facing) continue;
    return { angle: Math.atan2(vy, vx), speed };
  }
  return null;
}
