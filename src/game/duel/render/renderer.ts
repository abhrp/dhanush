import type { DuelView } from "../view";

/**
 * Draws the world of a duel: background, chariots, archers, arrows and
 * effects. Aiming guides, titles and the wind gauge are drawn on top by the
 * game on the 2D canvas, the same whichever renderer is in use.
 */
export interface WorldRenderer {
  readonly kind: "canvas" | "webgl";
  /** The world, under the overlays. `g` is the 2D canvas, scaled to logical units. */
  drawWorld(view: DuelView, g: CanvasRenderingContext2D): void;
  /** Full-screen flashes, over everything. */
  drawScreen(view: DuelView, g: CanvasRenderingContext2D): void;
  destroy(): void;
}
