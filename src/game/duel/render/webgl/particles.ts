import { Color, Container, Graphics, Particle, ParticleContainer, Texture } from "pixi.js";
import type { Particle as FxParticle, Stain } from "../../fx";

/** Particles drawn on the GPU: one batched quad each, no per-frame allocation. */
export class ParticleLayer {
  readonly view = new Container();
  private readonly squares = new Pool(squareTexture());
  private readonly clouds = new Pool(circleTexture());
  private readonly lights = new Pool(circleTexture(), "add");
  private readonly colors = new Map<string, { tint: number; alpha: number }>();

  constructor() {
    this.view.addChild(this.squares.container, this.clouds.container, this.lights.container);
  }

  update(parts: readonly FxParticle[]): void {
    this.squares.begin();
    this.clouds.begin();
    this.lights.begin();
    for (const p of parts) {
      const pool = p.glow ? this.lights : p.grow ? this.clouds : this.squares;
      const c = this.color(p.color);
      pool.next(p.x, p.y, p.size, c.tint, c.alpha * Math.max(0, p.life / p.max));
    }
    this.squares.end();
    this.clouds.end();
    this.lights.end();
  }

  private color(css: string): { tint: number; alpha: number } {
    let c = this.colors.get(css);
    if (!c) {
      const k = new Color(css);
      c = { tint: k.toNumber(), alpha: k.alpha };
      this.colors.set(css, c);
    }
    return c;
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}

/** Ground stains (blood, scorch), redrawn only when they change. */
export class StainLayer {
  readonly view = new Graphics();
  private signature = "";

  update(stains: readonly Stain[]): void {
    let sum = 0;
    for (const s of stains) sum += s.r;
    const sig = `${stains.length}:${sum.toFixed(1)}`;
    if (sig === this.signature) return;
    this.signature = sig;
    const g = this.view.clear();
    for (const s of stains) g.ellipse(s.x, s.y, s.r, s.r * 0.35).fill({ color: `rgb(${s.rgb})`, alpha: s.alpha });
  }
}

/** A growable set of particles sharing one texture; unused ones are hidden. */
class Pool {
  readonly container: ParticleContainer;
  private readonly items: Particle[] = [];
  private used = 0;
  private readonly unit: number;

  constructor(private readonly texture: Texture, blend?: "add") {
    this.container = new ParticleContainer({
      dynamicProperties: { position: true, vertex: true, color: true, rotation: false, uvs: false },
    });
    if (blend) this.container.blendMode = blend;
    this.unit = texture.width;
  }

  begin(): void {
    this.used = 0;
  }

  next(x: number, y: number, size: number, tint: number, alpha: number): void {
    let p = this.items[this.used];
    if (!p) {
      p = new Particle({ texture: this.texture, anchorX: 0.5, anchorY: 0.5 });
      this.items.push(p);
      this.container.addParticle(p);
    }
    this.used++;
    p.x = x;
    p.y = y;
    p.scaleX = p.scaleY = size / this.unit;
    p.tint = tint;
    p.alpha = alpha;
  }

  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].alpha = 0;
  }
}

function squareTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 4;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 4, 4);
  return Texture.from(c);
}

function circleTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(16, 16, 15.5, 0, Math.PI * 2);
  g.fill();
  return Texture.from(c);
}
