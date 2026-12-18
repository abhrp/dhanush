import { Color, Container, Graphics, Particle, ParticleContainer, Sprite, Texture } from "pixi.js";
import type { Particle as FxParticle, ParticleKind, Stain } from "../../fx";
import type { Atlas } from "./atlas";

/** Particles drawn on the GPU: one batched quad each, no per-frame allocation. */
export class ParticleLayer {
  readonly view = new Container();
  private readonly squares = new Pool(squareTexture());
  private readonly clouds = new Pool(puffTexture());
  private readonly lights = new Pool(circleTexture(), "add");
  private readonly colors = new Map<string, { tint: number; alpha: number }>();
  /** Rendered sprites for particle kinds, once the fx atlas is in. */
  private kinds: Partial<Record<ParticleKind, Pool[]>> = {};

  constructor() {
    this.view.addChild(this.squares.container, this.clouds.container, this.lights.container);
  }

  /** Draw drops, splinters and dust with the rendered fx sprites (null: back to plain shapes). */
  useAtlas(atlas: Atlas | null): void {
    for (const pools of Object.values(this.kinds)) for (const p of pools) p.container.destroy({ children: true });
    this.kinds = {};
    if (!atlas) return;
    const make = (frame: string) => {
      const pool = new Pool(atlas.frame(frame), undefined, true);
      this.view.addChildAt(pool.container, 0);
      return pool;
    };
    this.kinds = { drop: [make("drop")], chip: [make("chip")], dust: [make("puff_0"), make("puff_1")] };
  }

  update(parts: readonly FxParticle[]): void {
    const all = [this.squares, this.clouds, this.lights, ...Object.values(this.kinds).flat()];
    for (const pool of all) pool.begin();
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const c = this.color(p.color);
      const alpha = c.alpha * Math.max(0, p.life / p.max);
      const sprites = p.kind && this.kinds[p.kind];
      if (sprites) {
        const pool = sprites[i % sprites.length];
        if (p.kind === "drop") {
          // Stretched along its flight, longer the faster it goes.
          // Fine drops are specks; the large ones show their shape.
          const stretch = 1 + Math.min(1.5, Math.hypot(p.vx, p.vy) / 300) * Math.min(1, p.size / 2.5);
          pool.next(p.x, p.y, p.size * 1.6, c.tint, alpha, Math.atan2(p.vy, p.vx), stretch);
        } else if (p.kind === "chip") {
          pool.next(p.x, p.y, p.size * 2.2, c.tint, alpha, p.life * 14 + i);
        } else {
          pool.next(p.x, p.y, p.size * 2.4, c.tint, alpha * 0.9);
        }
        continue;
      }
      const pool = p.glow ? this.lights : p.grow ? this.clouds : this.squares;
      // Puffs fade to nothing at their edge: drawn larger to cover what a disc did.
      pool.next(p.x, p.y, p.grow ? p.size * 1.5 : p.size, c.tint, alpha);
    }
    for (const pool of all) pool.end();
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

/**
 * Ground stains (blood, scorch), redrawn only when they change: flat
 * ellipses, or with the fx atlas, rendered splashes laid on the ground.
 */
export class StainLayer {
  readonly view = new Container();
  private readonly shapes = new Graphics();
  private readonly splats = new Container();
  private frames: Texture[] = [];
  private signature = "";

  constructor() {
    this.view.addChild(this.shapes, this.splats);
  }

  useAtlas(atlas: Atlas | null): void {
    this.frames = atlas ? [0, 1, 2].map((k) => atlas.frame(`splat_${k}`)) : [];
    this.splats.removeChildren().forEach((c) => c.destroy());
    this.signature = "";
  }

  update(stains: readonly Stain[]): void {
    let sum = 0;
    for (const s of stains) sum += s.r + (s.stretch ?? 1);
    const sig = `${stains.length}:${sum.toFixed(1)}`;
    if (sig === this.signature) return;
    this.signature = sig;
    const g = this.shapes.clear();
    if (!this.frames.length) {
      for (const s of stains) {
        const k = s.stretch ?? 1;
        g.ellipse(s.x + (s.dir ?? 1) * s.r * (k - 1) * 0.5, s.y, s.r * k, s.r * 0.35).fill({ color: `rgb(${s.rgb})`, alpha: s.alpha });
      }
      return;
    }
    const sprites = this.splats.children as Sprite[];
    stains.forEach((s, i) => {
      // Each stain keeps its look: the variant and its turn come from where it fell.
      const k = Math.abs(Math.floor(s.x * 7 + s.y * 13));
      let sp = sprites[i];
      if (!sp) {
        sp = new Sprite();
        sp.anchor.set(0.5);
        this.splats.addChild(sp);
      }
      sp.texture = this.frames[k % this.frames.length];
      sp.visible = true;
      const st = s.stretch ?? 1;
      sp.position.set(s.x + (s.dir ?? 1) * s.r * (st - 1) * 0.5, s.y);
      const w = (s.r * 2.3) / sp.texture.width;
      // A slanting drop's splat is drawn out the way it was going.
      sp.scale.set((st > 1.15 ? (s.dir ?? 1) : k % 2 ? 1 : -1) * w * st, w * 0.35);
      sp.tint = new Color(`rgb(${s.rgb})`).toNumber();
      sp.alpha = Math.min(1, s.alpha * 1.25);
    });
    for (let i = stains.length; i < sprites.length; i++) sprites[i].visible = false;
  }
}

/** A growable set of particles sharing one texture; unused ones are hidden. */
class Pool {
  readonly container: ParticleContainer;
  private readonly items: Particle[] = [];
  private used = 0;
  private readonly unit: number;

  constructor(
    private readonly texture: Texture,
    blend?: "add",
    turns = false,
  ) {
    this.container = new ParticleContainer({
      dynamicProperties: { position: true, vertex: true, color: true, rotation: turns, uvs: false },
    });
    if (blend) this.container.blendMode = blend;
    this.unit = texture.width;
  }

  begin(): void {
    this.used = 0;
  }

  next(x: number, y: number, size: number, tint: number, alpha: number, rotation = 0, stretch = 1): void {
    let p = this.items[this.used];
    if (!p) {
      p = new Particle({ texture: this.texture, anchorX: 0.5, anchorY: 0.5 });
      this.items.push(p);
      this.container.addParticle(p);
    }
    this.used++;
    p.x = x;
    p.y = y;
    p.rotation = rotation;
    p.scaleY = size / this.unit;
    p.scaleX = p.scaleY * stretch;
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

/** A soft puff of smoke or dust: dense at the centre, fading to nothing at the edge. */
function puffTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.45, "rgba(255,255,255,0.75)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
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
