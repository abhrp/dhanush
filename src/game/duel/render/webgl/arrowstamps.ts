import { CanvasSource, Rectangle, Texture } from "pixi.js";
import type { AstraId } from "../../../data/astras";
import type { Arrow } from "../../sim";
import { drawAstraArrow } from "../astraArrows";

/*
 * Astra arrows on the GPU: each astra's hand-drawn look in flight
 * (astraArrows.ts, the same drawing the 2D renderer uses) painted once, a
 * strip of frames through its animation, into a texture the arrow's sprite
 * cycles through. The look stays one design across renderers, and the
 * WebGL scene needs no 2D overlay for it.
 */

/** Frame size in stage px, and where the arrow's tip sits in it (flying right). */
export const STAMP_W = 220;
export const STAMP_H = 160;
export const STAMP_TIP = { x: 140, y: 80 };
/** Frames through one loop of the animation, and how long the loop lasts (s). */
export const STAMP_FRAMES = 8;
export const STAMP_LOOP = 0.5;
/**
 * Painted sharper than stage px, so thin shafts stay crisp when the stage is
 * scaled up: as sharp as the 4096 px texture limit allows for the strip.
 */
const RESOLUTION = Math.min(4, Math.floor((4096 / (STAMP_W * STAMP_FRAMES)) * 100) / 100);

/** The looks a stamp can show: each astra, and Aindrastra's lesser arrows after it splits. */
export type StampKey = AstraId | "aindra-split";

export function stampKeyOf(a: Arrow): StampKey | null {
  if (a.astra) return a.astra;
  if (a.from === "aindra") return "aindra-split";
  return null;
}

/** Paint one look's frames into a strip; frame i is `frames[i]`. */
export function paintStamp(key: StampKey): { frames: Texture[]; source: CanvasSource } | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = Math.ceil(STAMP_W * STAMP_FRAMES * RESOLUTION);
  c.height = Math.ceil(STAMP_H * RESOLUTION);
  const g = c.getContext("2d");
  if (!g) return null;
  const astra: AstraId = key === "aindra-split" ? "aindra" : key;
  const arrow = {
    id: 0,
    side: "player",
    x: STAMP_TIP.x,
    y: STAMP_TIP.y,
    vx: 1,
    vy: 0,
    astra: key === "aindra-split" ? undefined : astra,
    from: astra,
  } satisfies Arrow;
  for (let i = 0; i < STAMP_FRAMES; i++) {
    g.save();
    g.scale(RESOLUTION, RESOLUTION);
    g.translate(i * STAMP_W, 0);
    g.beginPath();
    g.rect(0, 0, STAMP_W, STAMP_H);
    g.clip();
    drawAstraArrow(g, arrow, (i / STAMP_FRAMES) * STAMP_LOOP);
    g.restore();
  }
  const source = new CanvasSource({ resource: c, resolution: RESOLUTION });
  const frames = Array.from(
    { length: STAMP_FRAMES },
    (_, i) => new Texture({ source, frame: new Rectangle(i * STAMP_W, 0, STAMP_W, STAMP_H) }),
  );
  return { frames, source };
}
