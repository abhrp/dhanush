/**
 * Projectile maths. World coordinates: x right, y DOWN, gravity +y.
 * Angles are world angles: 0 = right, -π/2 = straight up, π = left.
 */

/** The air an arrow flies through. */
export interface Air {
  /** Downward acceleration, px/s². */
  gravity: number;
  /** Sideways push from the wind, px/s² (+ = toward the right). */
  wind: number;
  /** Quadratic drag coefficient: deceleration = drag · |v| · v. */
  drag: number;
}

export interface Velocity {
  vx: number;
  vy: number;
}

/**
 * Elevation angle (radians above horizontal) that sends a projectile of
 * speed v a horizontal distance `range` (> 0) and a height `rise`
 * (positive = target is higher), ignoring drag and wind.
 * Returns null if out of reach. `lob` picks the high arc.
 */
export function solveElevation(range: number, rise: number, v: number, g: number, lob = false): number | null {
  const v2 = v * v;
  const disc = v2 * v2 - g * (g * range * range + 2 * rise * v2);
  if (disc < 0 || range <= 0) return null;
  const root = Math.sqrt(disc);
  return Math.atan((v2 + (lob ? root : -root)) / (g * range));
}

/** Drag-free world angle to fire at speed v from (x0,y0) through (x1,y1). */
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

/** Advance a projectile one step (semi-implicit Euler): gravity, wind and drag. */
export function integrate(p: { x: number; y: number; vx: number; vy: number }, dt: number, air: Air): void {
  const speed = Math.hypot(p.vx, p.vy);
  p.vx += (air.wind - air.drag * speed * p.vx) * dt;
  p.vy += (air.gravity - air.drag * speed * p.vy) * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/** Height (y) at which a shot crosses x = x1, or null if it never gets there. */
export function heightAt(
  x0: number, y0: number, angle: number, speed: number, x1: number, air: Air, dt = 1 / 60,
): number | null {
  const p = { x: x0, y: y0, ...velocityFromAngle(angle, speed) };
  for (let i = 0; i < 600; i++) {
    const px = p.x;
    const py = p.y;
    integrate(p, dt, air);
    if ((p.x - x1) * (px - x1) <= 0 && p.x !== px) {
      const t = (x1 - px) / (p.x - px);
      return py + (p.y - py) * t;
    }
    if (p.y > 3000) return null;
  }
  return null;
}

/**
 * Angle that sends an arrow of the given speed through (x1, y1) under
 * drag and wind. Starts from the drag-free solution and refines it by the
 * secant method on the miss height. Returns null if unreachable.
 */
export function solveAim(
  x0: number, y0: number, x1: number, y1: number, speed: number, air: Air, dt = 1 / 60,
): number | null {
  const guess = aimAngle(x0, y0, x1, y1, speed, air.gravity);
  if (guess === null) return null;
  // Error is positive when the arrow passes below the target (y grows downward).
  const miss = (a: number) => {
    const y = heightAt(x0, y0, a, speed, x1, air, dt);
    return y === null ? null : y - y1;
  };
  // Raising the shot means turning toward -π/2 (pointing up).
  const up = x1 >= x0 ? -1 : 1;
  let a0 = guess;
  let e0 = miss(a0);
  // If it falls short, lift until it reaches.
  for (let k = 0; e0 === null && k < 10; k++) {
    a0 += up * 0.05;
    e0 = miss(a0);
  }
  if (e0 === null) return null;
  let a1 = a0 + up * 0.02;
  let e1 = miss(a1);
  for (let k = 0; k < 12 && e1 !== null; k++) {
    if (Math.abs(e1) < 0.25) return a1;
    if (e1 === e0) break;
    const a2 = a1 - (e1 * (a1 - a0)) / (e1 - e0);
    a0 = a1;
    e0 = e1;
    a1 = a2;
    e1 = miss(a1);
  }
  return e1 !== null && Math.abs(e1) < 3 ? a1 : null;
}

/** Sample points along a trajectory, for the aiming preview. */
export function tracePath(
  x: number, y: number, angle: number, speed: number, air: Air,
  duration: number, dt: number, floorY: number,
): { x: number; y: number }[] {
  const p = { x, y, ...velocityFromAngle(angle, speed) };
  const out: { x: number; y: number }[] = [];
  for (let t = 0; t < duration; t += dt) {
    integrate(p, dt, air);
    if (p.y > floorY) break;
    out.push({ x: p.x, y: p.y });
  }
  return out;
}
