import type { ArcherDef } from "../data/archers";
import type { DuelScene } from "../data/art";
import type { Fx } from "./fx";
import type { Side } from "./layout";
import type { AstraFx } from "./render/astras";
import type { DuelSim } from "./sim";

/** Where the camera looks this frame: shake offset and a zoom about a focus point. */
export interface Camera {
  dx: number;
  dy: number;
  zoom: number;
  fx: number;
  fy: number;
}

/**
 * Everything a renderer may read to draw one frame of a duel. Renderers only
 * read it; the simulation and the effect systems are updated by the game.
 */
export interface DuelView {
  /** Real seconds since the game began (animation clock). */
  time: number;
  /** Game seconds since the game began: slows with the duel's slow-motion ending, as the effects do. */
  gameTime: number;
  sim: DuelSim;
  looks: Record<Side, ArcherDef>;
  /** The duel's light and pre-rendered art (art is null when the canvas art is used). */
  scene: DuelScene;
  fx: Fx;
  astraFx: AstraFx;
  /** Gameplay wind (px/s²) and how far the dust has drifted with it. */
  wind: number;
  drift: number;
  camera: Camera;
  /** The player's blood setting: wounds are drawn only when not "off". */
  blood: "off" | "low" | "full";
  /** Death flash, 0–1. */
  flash: number;
  width: number;
  height: number;
}

export const IDENTITY_CAMERA: Camera = { dx: 0, dy: 0, zoom: 1, fx: 0, fy: 0 };

/** Apply the camera to a canvas (callers save/restore around it). */
export function applyCamera(g: CanvasRenderingContext2D, c: Camera): void {
  if (c.dx || c.dy) g.translate(c.dx, c.dy);
  if (c.zoom !== 1) {
    g.translate(c.fx, c.fy);
    g.scale(c.zoom, c.zoom);
    g.translate(-c.fx, -c.fy);
  }
}
