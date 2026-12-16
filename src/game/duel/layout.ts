import type { Shape } from "./collision";

/** Logical stage size (matches the engine's resolution). */
export const STAGE_W = 960;
export const STAGE_H = 540;
export const GROUND_Y = 470;

export type Side = "player" | "enemy";

/** Chariot centre x for each side. Fixed in M1; chariots move from M2. */
export const CHARIOT_X: Record<Side, number> = { player: 170, enemy: 790 };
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
} as const;

export function toWorld(side: Side, lx: number, ly: number): { x: number; y: number } {
  return { x: CHARIOT_X[side] + FACING[side] * lx, y: GROUND_Y + ly };
}

export function shoulderOf(side: Side): { x: number; y: number } {
  return toWorld(side, LOCAL.shoulder.x, LOCAL.shoulder.y);
}

/** Point the AI aims for: middle of the torso. */
export function aimPointOf(side: Side): { x: number; y: number } {
  return toWorld(side, LOCAL.torso.ax, (LOCAL.torso.ay + LOCAL.torso.by) / 2 - 6);
}

export type HitZone = "body" | "chariot";

export interface HitShape {
  zone: HitZone;
  shape: Shape;
}

function box(side: Side, b: { x0: number; y0: number; x1: number; y1: number }): Shape {
  const a = toWorld(side, b.x0, b.y0);
  const c = toWorld(side, b.x1, b.y1);
  return {
    kind: "box",
    x0: Math.min(a.x, c.x),
    y0: Math.min(a.y, c.y),
    x1: Math.max(a.x, c.x),
    y1: Math.max(a.y, c.y),
  };
}

/** Everything an arrow can strike on one side, in world space. */
export function hitShapesOf(side: Side): HitShape[] {
  const head = toWorld(side, LOCAL.head.x, LOCAL.head.y);
  const ta = toWorld(side, LOCAL.torso.ax, LOCAL.torso.ay);
  const tb = toWorld(side, LOCAL.torso.bx, LOCAL.torso.by);
  const wheel = toWorld(side, LOCAL.wheel.x, LOCAL.wheel.y);
  return [
    { zone: "body", shape: { kind: "circle", x: head.x, y: head.y, r: LOCAL.head.r } },
    { zone: "body", shape: { kind: "capsule", ax: ta.x, ay: ta.y, bx: tb.x, by: tb.y, r: LOCAL.torso.r } },
    { zone: "chariot", shape: box(side, LOCAL.chariot) },
    { zone: "chariot", shape: { kind: "circle", x: wheel.x, y: wheel.y, r: LOCAL.wheel.r } },
    { zone: "chariot", shape: box(side, LOCAL.horses) },
  ];
}
