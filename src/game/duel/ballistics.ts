/**
 * Projectile maths. World coordinates: x right, y DOWN, gravity +y.
 * Angles are world angles: 0 = right, -π/2 = straight up, π = left.
 */

export interface Velocity {
  vx: number;
  vy: number;
}

/**
 * Elevation angle (radians above horizontal) that sends a projectile of
 * speed v a horizontal distance `range` (> 0) and a height `rise`
 * (positive = target is higher). Returns null if out of reach.
 * `lob` picks the high arc instead of the flat one.
 */
export function solveElevation(range: number, rise: number, v: number, g: number, lob = false): number | null {
  const v2 = v * v;
  const disc = v2 * v2 - g * (g * range * range + 2 * rise * v2);
  if (disc < 0 || range <= 0) return null;
  const root = Math.sqrt(disc);
  return Math.atan((v2 + (lob ? root : -root)) / (g * range));
}

/** World angle to fire at speed v from (x0,y0) so the arc passes through (x1,y1). */
export function aimAngle(
  x0: number, y0: number, x1: number, y1: number, v: number, g: number, lob = false,
): number | null {
  const dx = x1 - x0;
  const elev = solveElevation(Math.abs(dx), y0 - y1, v, g, lob);
  if (elev === null) return null;
  const dir = dx >= 0 ? 1 : -1;
  return Math.atan2(-Math.sin(elev), dir * Math.cos(elev));
}

export function velocityFromAngle(angle: number, speed: number): Velocity {
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

/** Advance a projectile one step (semi-implicit Euler, matching the simulation). */
export function integrate(
  p: { x: number; y: number; vx: number; vy: number },
  dt: number,
  g: number,
  wind = 0,
): void {
  p.vx += wind * dt;
  p.vy += g * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/** Sample points along a trajectory, for the aiming preview. */
export function tracePath(
  x: number, y: number, angle: number, speed: number, g: number,
  duration: number, dt: number, floorY: number,
): { x: number; y: number }[] {
  const p = { x, y, ...velocityFromAngle(angle, speed) };
  const out: { x: number; y: number }[] = [];
  for (let t = 0; t < duration; t += dt) {
    integrate(p, dt, g);
    if (p.y > floorY) break;
    out.push({ x: p.x, y: p.y });
  }
  return out;
}
