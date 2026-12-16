import type { Rng } from "../engine/rng";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  gravity: number;
  /** If set, the particle stops at this y and leaves a stain. */
  floor?: number;
}

export interface Stain {
  x: number;
  y: number;
  r: number;
  /** Grows toward r over time (pools spread). */
  grow: number;
  alpha: number;
}

const MAX_STAINS = 120;

/** Small particle system for sparks, splinters and dust. */
export class Fx {
  private parts: Particle[] = [];
  stains: Stain[] = [];

  constructor(private readonly rng: Rng) {}

  burst(
    x: number, y: number, count: number, colors: string[],
    opts: {
      speed?: number; spread?: number; dir?: number; life?: number; size?: number; gravity?: number;
      /** Ground band [top, bottom] where landing drops leave stains. */
      stainBand?: [number, number];
    } = {},
  ): void {
    const { speed = 180, spread = Math.PI * 2, dir = 0, life = 0.5, size = 2.5, gravity = 400, stainBand } = opts;
    for (let i = 0; i < count && this.parts.length < 600; i++) {
      const a = dir + (this.rng() - 0.5) * spread;
      const s = speed * (0.3 + this.rng() * 0.7);
      const l = life * (0.5 + this.rng() * 0.5);
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l,
        size: size * (0.6 + this.rng() * 0.8),
        color: colors[Math.floor(this.rng() * colors.length)],
        gravity,
        floor: stainBand ? stainBand[0] + this.rng() * (stainBand[1] - stainBand[0]) : undefined,
      });
    }
  }

  /** A stain that spreads to radius r (blood pooling, splashes). */
  stain(x: number, y: number, r: number, alpha = 0.55, grow = r): void {
    this.stains.push({ x, y, r, grow, alpha });
    if (this.stains.length > MAX_STAINS) this.stains.shift();
  }

  update(dt: number): void {
    for (const p of this.parts) {
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.floor !== undefined && p.vy > 0 && p.y >= p.floor) {
        this.stain(p.x, p.floor, p.size * (1.2 + this.rng()), 0.5);
        p.life = 0;
      } else {
        // Drops with somewhere to land fall until they get there.
        p.life -= p.floor !== undefined ? dt * 0.2 : dt;
      }
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const s of this.stains) {
      if (s.grow > s.r) s.r = Math.min(s.grow, s.r + dt * 6);
    }
  }

  /** Ground stains: flattened ellipses, drawn under the chariots. */
  renderStains(g: CanvasRenderingContext2D): void {
    for (const s of this.stains) {
      g.fillStyle = `rgba(92,8,10,${s.alpha})`;
      g.beginPath();
      g.ellipse(s.x, s.y, s.r, s.r * 0.35, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  render(g: CanvasRenderingContext2D): void {
    for (const p of this.parts) {
      g.globalAlpha = Math.max(0, p.life / p.max);
      g.fillStyle = p.color;
      g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    g.globalAlpha = 1;
  }

  clear(): void {
    this.parts = [];
    this.stains = [];
  }
}
