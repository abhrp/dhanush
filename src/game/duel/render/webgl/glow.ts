import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { GROUND_Y, type Side } from "../../layout";
import { MAX_POINT_LIGHTS, flicker, type PointLight } from "../lights";

/** Where a torch's flame sits on a chariot, in its local frame (facing right): on a pole at the rear of the box. */
const TORCH = { base: { x: -42, y: -72 }, flame: { x: -46, y: -100 } };
/** Torch light: warm, a modest reach. */
const TORCH_LIGHT = { radius: 260, colour: [1, 0.62, 0.3] as [number, number, number], intensity: 1.4 };

/** A soft round glow (white, fading out), tinted per use. */
function glowTexture(): Texture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.35, "rgba(255,255,255,0.4)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  return Texture.from(c);
}

const hex = ([r, g, b]: readonly number[]) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);

/**
 * What the point lights (render/lights.ts) do outside the actors (G4.6):
 * a glow on the field under each one (`ground`, drawn over the backdrop and
 * behind the chariots) and, at night, the torches on the chariots, whose
 * flames are drawn in `flames` over the actors and whose light joins the
 * astras' in the actor lighting.
 */
export class GlowLayer {
  readonly ground = new Container();
  readonly flames = new Container();
  private readonly texture = glowTexture();
  private readonly pool: Sprite[] = [];
  private readonly poles = new Graphics();
  private readonly flameSprites: Sprite[];

  constructor() {
    for (let i = 0; i < MAX_POINT_LIGHTS + 2; i++) {
      const s = new Sprite(this.texture);
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.visible = false;
      this.pool.push(s);
    }
    this.ground.addChild(...this.pool);
    this.flameSprites = [0, 1, 2, 3].map(() => {
      const s = new Sprite(this.texture);
      s.anchor.set(0.5, 0.6);
      s.blendMode = "add";
      return s;
    });
    this.flames.addChild(this.poles, ...this.flameSprites);
  }

  /** The torches' lights this frame (none unless `torches`), for the actor lighting. */
  torches(torches: boolean, fighters: Record<Side, { x: number; facing: 1 | -1 }>, time: number): PointLight[] {
    this.flames.visible = torches;
    if (!torches) return [];
    const g = this.poles.clear();
    const out: PointLight[] = [];
    (["enemy", "player"] as const).forEach((side, i) => {
      const f = fighters[side];
      const bx = f.x + f.facing * TORCH.base.x;
      const fx = f.x + f.facing * TORCH.flame.x;
      const fy = GROUND_Y + TORCH.flame.y;
      g.moveTo(bx, GROUND_Y + TORCH.base.y).lineTo(fx, fy + 4);
      const k = flicker(time, i * 7.3);
      const [outer, inner] = [this.flameSprites[i * 2], this.flameSprites[i * 2 + 1]];
      outer.position.set(fx, fy);
      outer.tint = 0xff7a20;
      outer.width = 22 * k;
      outer.height = 30 * k;
      outer.alpha = 0.9;
      inner.position.set(fx, fy + 2);
      inner.tint = 0xffe0a0;
      inner.width = 9 * k;
      inner.height = 14 * k;
      inner.alpha = 0.95;
      out.push({ x: fx, y: fy, ...TORCH_LIGHT, intensity: TORCH_LIGHT.intensity * k });
    });
    g.stroke({ width: 2.5, color: 0x2a1c12 });
    return out;
  }

  /** Glows on the field for this frame's lights (already the strongest few). */
  update(lights: readonly PointLight[]): void {
    this.pool.forEach((s, i) => {
      const l = lights[i];
      s.visible = !!l;
      if (!l) return;
      s.position.set(l.x, Math.min(l.y, GROUND_Y + 10));
      s.width = s.height = l.radius * 1.1;
      s.tint = hex(l.colour);
      s.alpha = Math.min(0.55, l.intensity * 0.28);
    });
  }

  destroy(): void {
    this.ground.destroy({ children: true });
    this.flames.destroy({ children: true });
    this.texture.destroy(true);
  }
}
