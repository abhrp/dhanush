import type { AtlasFrame } from "./manifest.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How a packed frame becomes a texture: page rectangle, untrimmed bounds, trim, and anchor (0–1) at the pivot. */
export function frameGeometry(f: AtlasFrame): { frame: Rect; orig: Rect; trim: Rect; anchor: { x: number; y: number } } {
  return {
    frame: { x: f.x, y: f.y, w: f.w, h: f.h },
    orig: { x: 0, y: 0, w: f.sw, h: f.sh },
    trim: { x: f.ox, y: f.oy, w: f.w, h: f.h },
    anchor: { x: f.pivot[0] / f.sw, y: f.pivot[1] / f.sh },
  };
}

/** A named anchor relative to the pivot, in world units (render px ÷ scale), mirrored when facing left. */
export function anchorOffset(f: AtlasFrame, name: string, scale: number, facing: 1 | -1 = 1): { x: number; y: number } | null {
  const p = f.anchors?.[name];
  if (!p) return null;
  return { x: ((p[0] - f.pivot[0]) / scale) * facing, y: (p[1] - f.pivot[1]) / scale };
}
