import { createRng } from "../../engine/rng";
import { CHASM_HALF, CHASM_X, GROUND_Y, STAGE_H } from "../layout";

/*
 * The earth split by two Brahmastras meeting (docs: item 3 of the Easter
 * eggs): a chasm between the two chariots, running from the horizon to the
 * viewer, with fire in its depths and cracks running out from it toward
 * either side. Geometry only, from a seed, so both renderers draw the same.
 */

/** Seconds for the chasm to tear open, from the chariots' line to the horizon and to the viewer. */
export const SPLIT_TIME = 1.5;
/** Where the ground meets the sky. */
const HORIZON_Y = 360;
/** How fast a crack opens to its full width behind its tip (px of reach). */
const OPENING = 200;
const REACH = 720;

/** The split as AstraFx keeps it: for how long it has run (game s), and its shape's seed. */
export interface EarthSplit {
  age: number;
  seed: number;
}

/** The size things on the ground at `y` are seen at: 1 at the chariots' line, 0 at the horizon, larger toward the viewer. */
export function depthAt(y: number): number {
  return Math.max(0, (y - HORIZON_Y) / (GROUND_Y - HORIZON_Y));
}

export function yAtDepth(depth: number): number {
  return HORIZON_Y + depth * (GROUND_Y - HORIZON_Y);
}

/** How far along the chasm `y` is from where it begins to tear, under the blast. */
export function along(y: number): number {
  return Math.abs(y - GROUND_Y) * 3;
}

interface Node {
  x: number;
  y: number;
  /** Unit normal: for the chasm (which runs toward the viewer), to the left. */
  nx: number;
  ny: number;
  /** Half-widths, against the normal (the chasm's right side) and along it (its left). */
  far: number;
  near: number;
  /** How much fire shows here, 0–1: it comes and goes along the crack. */
  heat: number;
  /** Distance from where the split began, along the crack. */
  d: number;
}

export interface Fill {
  points: number[];
  colour: number;
  alpha: number;
}

/** What to draw of the split: `dark` (the broken ground and the chasm) and `glow` (the fire in it, added). */
export interface FissureFills {
  dark: Fill[];
  glow: Fill[];
}

type Point = Omit<Node, "nx" | "ny">;

function nodesOf(pts: Point[]): Node[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Always the same side of the way it runs, so a crack that doubles back never crosses itself.
    return { ...p, nx: -(b.y - a.y) / l, ny: (b.x - a.x) / l };
  });
}

/** The cracks of a split: the chasm first, then its branches. */
export function cracksOf(split: Pick<EarthSplit, "seed">): Node[][] {
  const rng = createRng(split.seed);
  const main: Point[] = [];
  let wander = 0;
  let heat = 0.7;
  for (let y = HORIZON_Y + 2; y < STAGE_H + 24; y += (3 + rng() * 7) * Math.max(0.3, depthAt(y))) {
    const k = depthAt(y);
    wander = wander * 0.7 + (rng() - 0.5) * 11;
    heat = Math.max(0.25, Math.min(1, heat + (rng() - 0.5) * 0.6));
    main.push({
      x: CHASM_X + wander * k, y, heat, d: along(y),
      far: CHASM_HALF * k * (0.72 + rng() * 0.4), near: CHASM_HALF * k * (0.72 + rng() * 0.4), // each side breaks its own way
    });
  }
  const cracks = [nodesOf(main)];
  const BRANCHES = 12;
  for (let i = 0; i < BRANCHES; i++) {
    const side = i % 2 ? 1 : -1;
    const from = main[Math.floor(((i + 0.8 + rng() * 0.5) / (BRANCHES + 1)) * main.length)];
    const lean = (rng() - 0.45) * 0.5;
    // It starts inside the chasm's edge, so the two join.
    const pts: Point[] = [{ x: from.x + side * from.far * 0.8, y: from.y, far: 4 * depthAt(from.y), near: 4 * depthAt(from.y), heat: 0, d: from.d + 60 }];
    const steps = 5 + Math.floor(rng() * 5);
    for (let s = 1; s <= steps; s++) {
      const last = pts[pts.length - 1];
      const k = depthAt(last.y);
      const dx = side * (9 + rng() * 15) * k;
      const y = last.y + (lean * 12 + (rng() - 0.5) * 13) * k; // foreshortened: the ground is seen nearly edge-on
      if (y < HORIZON_Y + 4) break;
      const w = 3.6 * k * (1 - s / (steps + 1)) * (0.6 + rng() * 0.8);
      pts.push({ x: last.x + dx, y, far: w, near: w, heat: (1 - s / (steps + 1)) * (0.4 + rng() * 0.6), d: last.d + Math.abs(dx) * 1.5 });
    }
    if (pts.length > 2) cracks.push(nodesOf(pts));
  }
  return cracks;
}

/** How far along itself the split has run by `age`. */
export function reachOf(age: number): number {
  const k = Math.min(1, Math.max(0, age / SPLIT_TIME));
  return REACH * (1 - (1 - k) ** 2);
}

/** How open the crack is (0–1) at distance `d` from its start, by `age`. */
export function openAt(d: number, age: number): number {
  const k = Math.min(1, Math.max(0, (reachOf(age) - d) / OPENING));
  return k * k * (3 - 2 * k);
}

/** Whether the split has finished growing: its fills no longer change. */
export function settled(age: number): boolean {
  return age > SPLIT_TIME + 0.5;
}

/** The band of a crack from `a` to `b` across its width (0: right edge, 1: left edge, for the chasm; beyond for its rim), or null if unopened. */
function band(nodes: readonly Node[], age: number, a: number, b: number): number[] | null {
  const top: number[] = [];
  const bottom: number[] = [];
  for (const n of nodes) {
    const k = openAt(n.d, age);
    if (k <= 0) continue;
    const w = (n.far + n.near) * k;
    const at = (t: number) => -n.far * k + w * t;
    top.push(n.x + n.nx * at(a), n.y + n.ny * at(a));
    bottom.unshift(n.x + n.nx * at(b), n.y + n.ny * at(b));
  }
  return top.length >= 4 ? [...top, ...bottom] : null;
}

/** The fire in a crack: a ribbon down its depths, as wide as `size` of it where it burns hottest, gone where it is cold. */
function ribbon(nodes: readonly Node[], age: number, size: number): number[] | null {
  const top: number[] = [];
  const bottom: number[] = [];
  for (const n of nodes) {
    const k = openAt(n.d, age);
    if (k <= 0) continue;
    const w = (n.far + n.near) * k;
    const mid = -n.far * k + w * 0.5;
    const half = (w * size * n.heat) / 2;
    top.push(n.x + n.nx * (mid - half), n.y + n.ny * (mid - half));
    bottom.unshift(n.x + n.nx * (mid + half), n.y + n.ny * (mid + half));
  }
  return top.length >= 4 ? [...top, ...bottom] : null;
}

/** A slab of broken ground standing on (x, base): its dark side, and its upper face catching the red sky. */
function slab(x: number, base: number, w: number, h: number, lean: number): Fill[] {
  const tip = x + lean * w;
  return [
    { points: [x - w, base, x - w * 0.6, base - h * 0.7, tip, base - h, x + w * 0.7, base - h * 0.55, x + w, base + 1], colour: 0x23120c, alpha: 1 },
    { points: [x - w * 0.6, base - h * 0.7, tip, base - h, x + w * 0.7, base - h * 0.55, x + w * 0.1, base - h * 0.5], colour: 0x75483a, alpha: 1 },
  ];
}

/** Ground thrown up along both edges of the chasm as it opened. */
function rubble(split: EarthSplit, main: readonly Node[]): Fill[] {
  const rng = createRng(split.seed + 3);
  const out: Fill[] = [];
  for (const n of main) {
    for (const side of [-1, 1]) {
      const [chance, size, lean, out1] = [rng(), rng(), rng() - 0.5, rng()];
      const k = openAt(n.d, split.age);
      if (chance > 0.7 || k === 0) continue;
      const s = depthAt(n.y);
      const x = n.x + side * ((side > 0 ? n.far : n.near) * k + (1 + out1 * 9) * s);
      out.push(...slab(x, n.y + 2 * s, (4 + size * 7) * s, (4 + size * 9) * s * k, lean));
    }
  }
  return out;
}

/** The split's fills at its age, back to front. */
export function fissureFills(split: EarthSplit, cracks = cracksOf(split)): FissureFills {
  const { age } = split;
  const [main, ...branches] = cracks;
  const dark: Fill[] = [];
  const glow: Fill[] = [];
  const put = (to: Fill[], points: number[] | null, colour: number, alpha: number) => {
    if (points) to.push({ points, colour, alpha });
  };
  // Scorched, crumbling edges.
  for (const c of cracks) put(dark, band(c, age, -0.14, 1.14), 0x1c0d08, 0.5);
  for (const c of branches) put(dark, band(c, age, 0, 1), 0x070304, 1);
  // The chasm: its two walls going down into the dark, in broken ledges.
  put(dark, band(main, age, 0, 1), 0x6a3a26, 1);
  put(dark, band(main, age, 0.045, 0.955), 0x341a11, 1);
  put(dark, band(main, age, 0.11, 0.89), 0x1a0b07, 1);
  put(dark, band(main, age, 0.18, 0.82), 0x050203, 1);
  dark.push(...rubble(split, main));
  // Its fire lights the walls, and the ground at its edges.
  put(glow, band(main, age, -0.22, 1.22), 0x5a1404, 0.12);
  put(glow, band(main, age, 0.3, 0.7), 0x5a1004, 0.35);
  for (const c of cracks) {
    const size = c === main ? 0.4 : 1;
    put(glow, ribbon(c, age, 0.8 * size), 0x7a1402, 0.8);
    put(glow, ribbon(c, age, 0.48 * size), 0xe04408, 0.75);
    put(glow, ribbon(c, age, 0.2 * size), 0xffa040, 0.8);
  }
  return { dark, glow };
}

/** Fill polygons on a canvas (the fallback renderer). */
export function paintFills(g: CanvasRenderingContext2D, fills: readonly Fill[]): void {
  for (const f of fills) {
    g.fillStyle = `rgba(${f.colour >> 16},${(f.colour >> 8) & 255},${f.colour & 255},${f.alpha})`;
    g.beginPath();
    for (let i = 0; i < f.points.length; i += 2) g.lineTo(f.points[i], f.points[i + 1]);
    g.closePath();
    g.fill();
  }
}
