import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { DUST, STREAKS, dustX, wrap } from "../background";
import type { Atlas } from "./atlas";

/** A soft round puff (white, fading out), tinted per use. */
function puffTexture(): Texture {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  return Texture.from(c);
}

/**
 * The field behind the duel for rendered-art scenes: a backdrop rendered in
 * Blender for the duel's time of day (sky, hills, armies, ground), with the
 * dust and wind streaks drawn live over it, driven by the gameplay wind as
 * in the canvas look.
 */
export class EnvLayer {
  readonly view = new Container();
  private readonly backdrop: Sprite;
  private readonly dust: Sprite[];
  private readonly streaks = new Graphics();
  private readonly puff = puffTexture();

  constructor(atlas: Atlas) {
    const t = atlas.frame("backdrop");
    this.backdrop = new Sprite(t);
    this.backdrop.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
    this.backdrop.scale.set(1 / atlas.manifest.scale);
    this.dust = DUST.map((d) => {
      const s = new Sprite(this.puff);
      s.anchor.set(0.5);
      s.width = s.height = d.r * 2;
      s.tint = 0xe6b478;
      s.alpha = 0.07; // fainter than on canvas: the rendered ground is darker
      return s;
    });
    this.view.addChild(this.backdrop, ...this.dust, this.streaks);
  }

  update(time: number, drift: number, wind: number): void {
    DUST.forEach((d, i) => this.dust[i].position.set(dustX(d, time, drift), d.y));
    const g = this.streaks.clear();
    const strength = Math.min(1, Math.abs(wind) / 250);
    if (strength <= 0.05) return;
    const dir = Math.sign(wind);
    for (const s of STREAKS) {
      const x = wrap(s.x + drift * s.speed, 120);
      g.moveTo(x, s.y).lineTo(x - dir * s.len * strength, s.y);
    }
    g.stroke({ width: 1.2, color: 0xfff0d7, alpha: 0.18 * strength });
  }

  destroy(): void {
    this.view.destroy({ children: true });
    this.puff.destroy(true);
  }
}
