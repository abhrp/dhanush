/**
 * Swept collision for fast projectiles. Each test takes the segment an
 * arrow tip travels during one step (p → q) and returns the earliest
 * fraction t ∈ [0, 1] at which it touches the shape, or null.
 */

export type Shape =
  | { kind: "circle"; x: number; y: number; r: number }
  | { kind: "capsule"; ax: number; ay: number; bx: number; by: number; r: number }
  | { kind: "box"; x0: number; y0: number; x1: number; y1: number };

export function sweepCircle(
  px: number, py: number, qx: number, qy: number,
  cx: number, cy: number, r: number,
): number | null {
  const dx = qx - px;
  const dy = qy - py;
  const fx = px - cx;
  const fy = py - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0; // starts inside
  const a = dx * dx + dy * dy;
  if (a === 0) return null;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

/** Intersection of segment p→q with segment a→b, as a fraction along p→q. */
export function sweepSegment(
  px: number, py: number, qx: number, qy: number,
  ax: number, ay: number, bx: number, by: number,
): number | null {
  const rx = qx - px;
  const ry = qy - py;
  const sx = bx - ax;
  const sy = by - ay;
  const denom = rx * sy - ry * sx;
  if (denom === 0) return null; // parallel
  const t = ((ax - px) * sy - (ay - py) * sx) / denom;
  const u = ((ax - px) * ry - (ay - py) * rx) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/** Liang–Barsky clip of segment p→q against an axis-aligned box. */
export function sweepBox(
  px: number, py: number, qx: number, qy: number,
  x0: number, y0: number, x1: number, y1: number,
): number | null {
  const dx = qx - px;
  const dy = qy - py;
  let tMin = 0;
  let tMax = 1;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };
  if (
    clip(-dx, px - x0) &&
    clip(dx, x1 - px) &&
    clip(-dy, py - y0) &&
    clip(dy, y1 - py)
  ) {
    return tMin;
  }
  return null;
}

/**
 * A capsule is two circles joined by a rectangle, so the earliest entry
 * is the earliest of: either end circle, or either long side of the rectangle.
 */
export function sweepCapsule(
  px: number, py: number, qx: number, qy: number,
  ax: number, ay: number, bx: number, by: number, r: number,
): number | null {
  const lx = bx - ax;
  const ly = by - ay;
  const len = Math.hypot(lx, ly);
  let best: number | null = null;
  const take = (t: number | null) => {
    if (t !== null && (best === null || t < best)) best = t;
  };
  take(sweepCircle(px, py, qx, qy, ax, ay, r));
  take(sweepCircle(px, py, qx, qy, bx, by, r));
  if (len > 0) {
    const nx = (-ly / len) * r;
    const ny = (lx / len) * r;
    take(sweepSegment(px, py, qx, qy, ax + nx, ay + ny, bx + nx, by + ny));
    take(sweepSegment(px, py, qx, qy, ax - nx, ay - ny, bx - nx, by - ny));
  }
  return best;
}

export function sweep(px: number, py: number, qx: number, qy: number, s: Shape): number | null {
  switch (s.kind) {
    case "circle":
      return sweepCircle(px, py, qx, qy, s.x, s.y, s.r);
    case "capsule":
      return sweepCapsule(px, py, qx, qy, s.ax, s.ay, s.bx, s.by, s.r);
    case "box":
      return sweepBox(px, py, qx, qy, s.x0, s.y0, s.x1, s.y1);
  }
}
