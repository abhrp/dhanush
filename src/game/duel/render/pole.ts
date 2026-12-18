/**
 * With no horses the draught pole drops: it turns about where it meets the
 * car (POLE.root) until the underside of the yoke (POLE.yoke) is on the
 * ground, falling for POLE.time s with one small bounce.
 */
export const POLE = { root: { x: 30, y: -42 }, yoke: { x: 142, y: -62 }, time: 0.45 };

/** The pole's angle (radians, tipping its front down) to rest the yoke on the ground. */
export function poleRest(): number {
  const dx = POLE.yoke.x - POLE.root.x;
  const dy = POLE.yoke.y - POLE.root.y;
  // Turning (dx, dy) by a about the root: its y becomes dx·sin a + dy·cos a, which must reach -root.y.
  return Math.asin(-POLE.root.y / Math.hypot(dx, dy)) - Math.atan2(dy, dx);
}

/** The pole's angle `t` s after the last horse fell: it falls under gravity, bounces once and settles. */
export function poleAngle(t: number): number {
  if (t <= 0) return 0;
  const rest = poleRest();
  const fall = POLE.time * 0.75;
  if (t < fall) return rest * (t / fall) ** 2;
  const k = Math.min(1, (t - fall) / (POLE.time - fall));
  return rest * (1 - 0.06 * Math.sin(Math.PI * k)); // a small bounce off the ground
}

/** The yoke's end of the pole after turning by `a` about the root (local px, y down), for the canvas art. */
export function poleEnd(a: number): { x: number; y: number } {
  const dx = POLE.yoke.x - POLE.root.x;
  const dy = POLE.yoke.y - POLE.root.y;
  return { x: POLE.root.x + dx * Math.cos(a) - dy * Math.sin(a), y: POLE.root.y + dx * Math.sin(a) + dy * Math.cos(a) };
}
