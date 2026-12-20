import type { Shape } from "./collision";

/** Logical stage size (matches the engine's resolution). */
export const STAGE_W = 960;
export const STAGE_H = 540;
export const GROUND_Y = 470;

export type Side = "player" | "enemy";

/** Where each chariot starts. */
export const START_X: Record<Side, number> = { player: 170, enemy: 790 };
/**
 * How far each chariot can drive. The inner limits keep the two teams of
 * horses from overlapping (horses reach 170 px ahead of the chariot centre).
 */
export const TRACK: Record<Side, { min: number; max: number }> = {
  player: { min: 80, max: 300 },
  enemy: { min: 660, max: 880 },
};
/**
 * The chasm two Brahmastras open between the chariots (DuelSim.earthSplitAt):
 * its middle, and half its width where the chariots stand.
 */
export const CHASM_X = STAGE_W / 2;
export const CHASM_HALF = 42;
/**
 * How far each chariot can drive once the earth has split: its horses stop
 * short of the chasm's edge, and there is a little more room behind.
 */
export const SPLIT_TRACK: typeof TRACK = {
  player: { min: 60, max: 250 },
  enemy: { min: 710, max: 900 },
};
export function trackOf(side: Side, split: boolean): { min: number; max: number } {
  return (split ? SPLIT_TRACK : TRACK)[side];
}
export const FACING: Record<Side, 1 | -1> = { player: 1, enemy: -1 };

/*
 * Body plan in local space: origin at (chariot centre, ground), facing +x,
 * y up is negative. Mirrored for the enemy.
 */
export const LOCAL = {
  shoulder: { x: -6, y: -118 },
  head: { x: -6, y: -138, r: 11 },
  torso: { ax: -6, ay: -120, bx: -6, by: -80, r: 12 },
  chariot: { x0: -44, y0: -74, x1: 34, y1: -30 },
  wheel: { x: -8, y: -28, r: 28 },
  horses: { x0: 58, y0: -100, x1: 170, y1: -4 },
  /**
   * The top of the front rail, where the charioteer sits: an arrow landing
   * here would lodge with its shaft through him, so it glances off in a
   * spark instead (he is never struck). Arrows flying above it pass him by.
   */
  guard: { x0: 10, y0: -80, x1: 44, y1: -73 },
} as const;

/** Local → world, for a chariot of `side` centred at `cx`. */
export function toWorld(side: Side, cx: number, lx: number, ly: number): { x: number; y: number } {
  return { x: cx + FACING[side] * lx, y: GROUND_Y + ly };
}

export function shoulderOf(side: Side, cx: number): { x: number; y: number } {
  return toWorld(side, cx, LOCAL.shoulder.x, LOCAL.shoulder.y);
}

/** Point the AI aims for: middle of the torso. */
export function aimPointOf(side: Side, cx: number): { x: number; y: number } {
  return toWorld(side, cx, LOCAL.torso.ax, (LOCAL.torso.ay + LOCAL.torso.by) / 2 - 6);
}

/**
 * body: scores; chariot: sticks; horses: sticks and wounds the team (sim.ts
 * HORSE_GRACE); guard: glances off the rail before the charioteer in a spark.
 */
export type HitZone = "body" | "chariot" | "horses" | "guard";

export interface HitShape {
  zone: HitZone;
  shape: Shape;
}

function box(side: Side, cx: number, b: { x0: number; y0: number; x1: number; y1: number }): Shape {
  const a = toWorld(side, cx, b.x0, b.y0);
  const c = toWorld(side, cx, b.x1, b.y1);
  return {
    kind: "box",
    x0: Math.min(a.x, c.x),
    y0: Math.min(a.y, c.y),
    x1: Math.max(a.x, c.x),
    y1: Math.max(a.y, c.y),
  };
}

/** Everything an arrow can strike on one side, in world space. */
/** `horses`: how many are left in the team; with none, nothing stands where they were. */
export function hitShapesOf(side: Side, cx: number, horses = 4): HitShape[] {
  const head = toWorld(side, cx, LOCAL.head.x, LOCAL.head.y);
  const ta = toWorld(side, cx, LOCAL.torso.ax, LOCAL.torso.ay);
  const tb = toWorld(side, cx, LOCAL.torso.bx, LOCAL.torso.by);
  const wheel = toWorld(side, cx, LOCAL.wheel.x, LOCAL.wheel.y);
  return [
    { zone: "body", shape: { kind: "circle", x: head.x, y: head.y, r: LOCAL.head.r } },
    { zone: "body", shape: { kind: "capsule", ax: ta.x, ay: ta.y, bx: tb.x, by: tb.y, r: LOCAL.torso.r } },
    { zone: "chariot", shape: box(side, cx, LOCAL.chariot) },
    { zone: "chariot", shape: { kind: "circle", x: wheel.x, y: wheel.y, r: LOCAL.wheel.r } },
    ...(horses > 0 ? [{ zone: "horses" as const, shape: box(side, cx, LOCAL.horses) }] : []),
    { zone: "guard", shape: box(side, cx, LOCAL.guard) },
  ];
}
