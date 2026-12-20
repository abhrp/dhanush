import { createRng } from "../../engine/rng";
import { GROUND_Y, LOCAL, STAGE_H, STAGE_W } from "../layout";
import type { Fighter } from "../sim";

/*
 * The earth split by two Brahmastras meeting (docs: item 3 of the Easter
 * eggs): a chasm running the width of the field under both chariots, with
 * branches toward the viewer and away, molten at the bottom, and the
 * chariots' wheels sunk in it behind a lip of broken ground. Geometry only,
 * from a seed, so both renderers draw the same crack.
 */

/** Seconds for the crack to run from under the meeting point to the edges of the field. */
export const SPLIT_TIME = 1.5;
/** Seconds (after the crack has reached it) for a chariot to settle into it. */
const SINK_TIME = 0.35;
/** How far (px) the wheels sink. The archer moves about as little, so he stays inside his hit shapes. */
export const SINK = 4;
/** Where the team stands, ahead of the chariot's centre: the chariot tips back about this point. */
const TEAM_X = 110;
/** How fast the crack opens to its full width behind its tip (px of reach). */
const OPENING = 90;
const REACH = STAGE_W + 240;

/** The split as AstraFx keeps it: where it began, for how long it has run (game s), and its shape's seed. */
export interface EarthSplit {
  x: number;
  age: number;
  seed: number;
}

interface Node {
  x: number;
  y: number;
  /** Unit normal: for the chasm (left to right), toward the viewer. */
  nx: number;
  ny: number;
  /** Half-widths, away from the viewer and toward him. */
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
export function cracksOf(split: Pick<EarthSplit, "x" | "seed">): Node[][] {
  const rng = createRng(split.seed);
  const x0 = Math.max(120, Math.min(STAGE_W - 120, split.x));
  const main: Point[] = [];
  let wander = 0;
  let heat = 0.6;
  for (let x = -80; x <= STAGE_W + 80; x += 5 + rng() * 12) {
    wander = wander * 0.8 + (rng() - 0.5) * 8;
    heat = Math.max(0, Math.min(1, heat + (rng() - 0.5) * 0.7));
    const middle = Math.exp(-(((x - x0) / 190) ** 2));
    const w = 7.5 + 9 * middle;
    main.push({
      x, y: GROUND_Y + 13 + 4 * middle + wander, heat, d: Math.abs(x - x0),
      far: w * (0.5 + rng() * 0.8), near: w * (0.6 + rng() * 0.9), // each edge breaks its own way
    });
  }
  const cracks = [nodesOf(main)];
  for (let i = 0; i < 13; i++) {
    const from = main[Math.floor(((i + 0.2 + rng() * 0.6) / 13) * main.length)];
    const toward = i % 3 !== 1; // two in three run toward the viewer, where there is more ground
    const limit = toward ? STAGE_H + 12 : GROUND_Y - 62;
    const lean = (rng() - 0.5) * 2.4;
    const pts: Point[] = [{ x: from.x, y: from.y, far: 3.6, near: 3.6, heat: 0, d: from.d }];
    const steps = toward ? 6 + Math.floor(rng() * 4) : 4 + Math.floor(rng() * 3);
    for (let s = 1; s <= steps; s++) {
      const last = pts[pts.length - 1];
      // Foreshortened: the ground away from the viewer is seen more edge-on.
      const dy = toward ? 6 + rng() * 6 : -(3 + rng() * 5);
      const x = last.x + lean * 9 + (rng() - 0.5) * 18;
      const y = last.y + dy;
      if (toward ? y > limit : y < limit) break;
      const w = (toward ? 4.2 : 2) * (1 - s / (steps + 1)) * (0.6 + rng() * 0.8);
      pts.push({ x, y, far: w, near: w, heat: (1 - s / (steps + 1)) * (0.4 + rng() * 0.6), d: last.d + Math.hypot(x - last.x, dy) * 2 });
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
  return age > SPLIT_TIME + SINK_TIME + 0.5;
}

/** The band of a crack from `a` to `b` across its width (0: far edge, 1: near edge; beyond for its rim), or null if unopened. */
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
    const mid = -n.far * k + w * 0.64; // toward the near edge, as one looks down into it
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

/** Ground thrown up along the crack's edges as it opened. */
function rubble(split: EarthSplit, main: readonly Node[]): Fill[] {
  const rng = createRng(split.seed + 3);
  const out: Fill[] = [];
  for (const n of main) {
    const [chance, near, size, lean] = [rng(), rng() < 0.6, rng(), rng() - 0.5];
    const k = openAt(n.d, split.age);
    if (chance > 0.6 || k === 0) continue;
    const at = near ? n.near * 1.05 : -n.far * 1.1;
    out.push(...slab(n.x + n.nx * at, n.y + n.ny * at + (near ? 3 : 1), 3 + size * 5, (near ? 5 : 3) * (0.5 + size) * k, lean));
  }
  return out;
}

/** The split's fills at its age, back to front. */
export function fissureFills(split: EarthSplit, cracks = cracksOf(split)): FissureFills {
  const dark: Fill[] = [];
  const glow: Fill[] = [];
  const put = (to: Fill[], points: number[] | null, colour: number, alpha: number) => {
    if (points) to.push({ points, colour, alpha });
  };
  for (const c of cracks) {
    // Scorched, crumbling edges.
    put(dark, band(c, split.age, -0.14, 1.14), 0x1c0d08, 0.5);
  }
  for (const c of cracks) put(dark, band(c, split.age, 0, 1), 0x070304, 1);
  // The chasm's far wall, going down into the dark.
  put(dark, band(cracks[0], split.age, 0, 0.46), 0x1f0c07, 1);
  put(dark, band(cracks[0], split.age, 0, 0.26), 0x3a1a10, 1);
  dark.push(...rubble(split, cracks[0]));
  for (const c of cracks) {
    put(glow, ribbon(c, split.age, 0.78), 0x7a1402, 0.8);
    put(glow, ribbon(c, split.age, 0.46), 0xe04408, 0.75);
    put(glow, ribbon(c, split.age, 0.2), 0xffa040, 0.8);
  }
  return { dark, glow };
}

/** How far a chariot has settled into the split, 0–1. */
export function sunk(f: Pick<Fighter, "x" | "held">, split: EarthSplit | null): number {
  if (!split || !f.held) return 0;
  const t = split.age - SPLIT_TIME * (1 - Math.sqrt(Math.max(0, 1 - Math.abs(f.x - split.x) / REACH)));
  const k = Math.min(1, Math.max(0, t / SINK_TIME));
  return k * k * (3 - 2 * k);
}

/**
 * A chariot's placement in the split: its wheels drop into the crack and it
 * tips back about its team, which keeps its feet. World position of its
 * origin, and the turn (applied after mirroring).
 */
export function seatOf(f: Pick<Fighter, "x" | "held" | "facing">, split: EarthSplit | null): { x: number; y: number; turn: number } {
  const k = sunk(f, split);
  if (k === 0) return { x: f.x, y: GROUND_Y, turn: 0 };
  const turn = (-f.facing * SINK * k) / (TEAM_X - LOCAL.wheel.x);
  const arm = f.facing * TEAM_X;
  return { x: f.x + arm * (1 - Math.cos(turn)), y: GROUND_Y - arm * Math.sin(turn), turn };
}

/** The broken lip of ground standing in front of a chariot's sunken wheel, in world px. */
export function lipFills(f: Pick<Fighter, "x" | "held" | "facing">, split: EarthSplit | null): Fill[] {
  const k = sunk(f, split);
  if (!split || k === 0) return [];
  const rng = createRng(split.seed + (f.facing > 0 ? 11 : 23));
  const wheel = f.x + f.facing * LOCAL.wheel.x;
  const out: Fill[] = [];
  // Two rows, the nearer one lower: together they hide the foot of the wheel.
  for (let i = 0; i < 17; i++) {
    const front = i >= 8;
    const t = front ? (i - 8) / 8 - 0.5 : i / 7 - 0.5;
    const x = wheel + t * (front ? 84 : 62) + (rng() - 0.5) * 7;
    const h = (front ? 5 + rng() * 5 : 9 + rng() * 6) * (1 - 1.3 * t * t) * k;
    out.push(...slab(x, GROUND_Y + (front ? 9 : 6) + rng() * 2, 6 + rng() * 5, h, rng() - 0.5));
  }
  return out;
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
