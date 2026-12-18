import { BlurFilter, Container, Matrix, Sprite, Texture, type RenderTexture } from "pixi.js";
import { GROUND_Y, LOCAL, type Side } from "../../layout";
import type { LightRig } from "../lights";

/**
 * Shadows of the rendered chariots on the ground (G4.3):
 * - a soft contact shadow under each chariot and its team, always;
 * - the cast shadow, where the actors are lit from their normal maps: the
 *   normal buffer's silhouette, flattened onto the ground and sheared away
 *   from the sun (the rig's `shadow`), blurred, and darker the closer to the
 *   ground (it fades with height through the blur and its alpha).
 */

/** A soft ellipse, white, fading to clear at its edge. */
function softEllipse(): Texture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.translate(128, 32);
  g.scale(1, 0.25);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 128);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(-128, -128, 256, 256);
  return Texture.from(c);
}

/** Where a chariot touches the ground, in its local x (facing right): from behind the wheel to the leading hooves. */
const FOOT = { x0: LOCAL.wheel.x - LOCAL.wheel.r - 8, x1: LOCAL.horses.x1 + 8 };

export class ShadowLayer {
  readonly view = new Container();
  private readonly blobTexture = softEllipse();
  private readonly contact: Record<Side, Sprite>;
  private readonly cast = new Sprite();
  /** Soft enough to hide a lower resolution: drawn at half the renderer's (setResolution). */
  private readonly blur = new BlurFilter({ strength: 2.5, quality: 2, resolution: 0.5 });
  private readonly screenShadow = new Matrix();
  private readonly local = new Matrix();

  /** Follow the renderer's resolution (pixels per unit): the blur runs at half of it. */
  setResolution(res: number): void {
    this.blur.resolution = Math.max(0.5, res / 2);
  }

  constructor() {
    const blob = () => {
      const s = new Sprite(this.blobTexture);
      s.anchor.set(0.5);
      s.tint = 0x000000;
      return s;
    };
    this.contact = { enemy: blob(), player: blob() };
    this.cast.tint = 0x000000;
    this.cast.filters = [this.blur];
    this.view.addChild(this.cast, this.contact.enemy, this.contact.player);
    this.view.visible = false;
  }

  /**
   * `fighters` gives each chariot's x and facing; `silhouette` the lighting's
   * normal buffer (screen space) or null; `layerToScreen` the camera.
   */
  update(
    on: boolean,
    rig: LightRig,
    fighters: Record<Side, { x: number; facing: 1 | -1 }>,
    silhouette: { texture: RenderTexture; strength: number } | null,
    layerToScreen: Matrix,
  ): void {
    this.view.visible = on;
    if (!on) return;
    const sh = rig.shadow;
    for (const side of ["enemy", "player"] as const) {
      const f = fighters[side];
      const s = this.contact[side];
      const mid = (FOOT.x0 + FOOT.x1) / 2;
      s.position.set(f.x + f.facing * mid, GROUND_Y + 1);
      s.width = FOOT.x1 - FOOT.x0 + 30;
      s.height = 18;
      s.alpha = sh.contact;
    }

    this.cast.visible = !!silhouette && sh.alpha > 0;
    if (!silhouette) return;
    this.cast.texture = silhouette.texture;
    this.cast.alpha = sh.alpha * silhouette.strength;
    // In screen space: x' = x + (gy - y)·skew, y' = gy - drop·(y - gy) (heights fold onto the ground).
    const gy = layerToScreen.apply({ x: 0, y: GROUND_Y }).y;
    this.screenShadow.set(1, 0, -sh.skew, -sh.drop, sh.skew * gy, gy * (1 + sh.drop));
    // The sprite lives in the world (under the actors): undo the camera, then project.
    this.local.copyFrom(layerToScreen).invert().append(this.screenShadow);
    this.cast.setFromMatrix(this.local);
  }

  destroy(): void {
    this.view.destroy({ children: true });
    this.blobTexture.destroy(true);
  }
}
