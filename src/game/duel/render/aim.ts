import GRID from "./aim-grid.json";

/**
 * The rendered archer's aim: his arms, head and bow come as one frame per
 * aim angle × draw stage (aim-grid.json; tools/blender/archer.py). The
 * nearest frame is shown, turned by what is left of the angle about the
 * aim pivot, and the string is drawn live from the frame's anchors.
 */

const DEG = Math.PI / 180;
const ANGLES = GRID.angles.map((d) => d * DEG);
const STAGES = GRID.powers.length;
export const AIM_PIVOT = { x: GRID.pivot[0], y: GRID.pivot[1] };

interface Point {
  x: number;
  y: number;
}

/** A frame's anchors, in game px from the aim pivot, unturned. */
export interface AimAnchors {
  tipA: Point;
  tipB: Point;
  /** Where the nock sits at rest (braced) and at full draw. */
  nock0: Point;
  nock1: Point;
}

/** The frame for an aim (local angle, radians; negative is up) and draw power (0–1), and how far to turn it. */
export function aimFrame(angle: number, power: number): { index: number; rotation: number } {
  let ai = 0;
  for (let i = 1; i < ANGLES.length; i++) if (Math.abs(ANGLES[i] - angle) < Math.abs(ANGLES[ai] - angle)) ai = i;
  const si = Math.round(Math.min(1, Math.max(0, power)) * (STAGES - 1));
  return { index: ai * STAGES + si, rotation: angle - ANGLES[ai] };
}

function turn(p: Point, r: number): Point {
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: AIM_PIVOT.x + p.x * c - p.y * s, y: AIM_PIVOT.y + p.x * s + p.y * c };
}

/** Where the bow tips and the nock are (local px), for a frame turned by `rotation`, drawn to `power`. */
export function aimGeometry(a: AimAnchors, rotation: number, power: number) {
  const k = Math.min(1, Math.max(0, power));
  const nock = { x: a.nock0.x + (a.nock1.x - a.nock0.x) * k, y: a.nock0.y + (a.nock1.y - a.nock0.y) * k };
  return { pivot: AIM_PIVOT, tipA: turn(a.tipA, rotation), tipB: turn(a.tipB, rotation), nock: turn(nock, rotation) };
}
