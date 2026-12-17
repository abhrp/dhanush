import type { Rng } from "../engine/rng";

/** What a particle is, for renderers that draw each kind with its own sprite. */
export type ParticleKind = "drop" | "chip" | "dust" | "spark";

export interface Particle {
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
  /** Drawn as light (additive): fire, sparks, divine glow. */
  glow?: boolean;
  /** Grows (or shrinks) by this factor per second: smoke billows. */
  grow?: number;
  kind?: ParticleKind;
}

export interface BurstOptions {
  speed?: number;
  spread?: number;
  dir?: number;
  life?: number;
  size?: number;
  gravity?: number;
  /** Ground band [top, bottom] where landing drops leave stains. */
  stainBand?: [number, number];
  glow?: boolean;
  grow?: number;
  /** Spawn spread around (x, y), px. */
  jitter?: number;
  kind?: ParticleKind;
}

export interface Stain {
  x: number;
  y: number;
  r: number;
  /** Grows toward r over time (pools spread). */
  grow: number;
  alpha: number;
  /** RGB, e.g. "92,8,10" for blood, "20,14,10" for scorch. */
  rgb: string;
}

export const BLOOD_RGB = "92,8,10";
export const SCORCH_RGB = "24,16,12";

const MAX_STAINS = 120;

/** Small particle system for sparks, splinters and dust. */
export class Fx {
  private parts: Particle[] = [];
  stains: Stain[] = [];

  /** Live particles, for renderers (read only). */
  get particles(): readonly Particle[] {
    return this.parts;
  }

  constructor(private readonly rng: Rng) {}

  burst(x: number, y: number, count: number, colors: string[], opts: BurstOptions = {}): void {
    const {
      speed = 180, spread = Math.PI * 2, dir = 0, life = 0.5, size = 2.5, gravity = 400, stainBand, glow, grow,
      jitter = 0, kind,
    } = opts;
    for (let i = 0; i < count && this.parts.length < 1200; i++) {
      const a = dir + (this.rng() - 0.5) * spread;
      const s = speed * (0.3 + this.rng() * 0.7);
      const l = life * (0.5 + this.rng() * 0.5);
      this.parts.push({
        x: x + (this.rng() - 0.5) * 2 * jitter,
        y: y + (this.rng() - 0.5) * 2 * jitter,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l, glow, grow, kind,
        size: size * (0.6 + this.rng() * 0.8),
        color: colors[Math.floor(this.rng() * colors.length)],
        gravity,
        floor: stainBand ? stainBand[0] + this.rng() * (stainBand[1] - stainBand[0]) : undefined,
      });
    }
  }

  /** A stain that spreads to radius r (blood pooling, splashes). */
  stain(x: number, y: number, r: number, alpha = 0.55, grow = r, rgb = BLOOD_RGB): void {
    this.stains.push({ x, y, r, grow, alpha, rgb });
    if (this.stains.length > MAX_STAINS) this.stains.shift();
  }

  update(dt: number): void {
    for (const p of this.parts) {
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grow) p.size *= 1 + p.grow * dt;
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
      g.fillStyle = `rgba(${s.rgb},${s.alpha})`;
      g.beginPath();
      g.ellipse(s.x, s.y, s.r, s.r * 0.35, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  render(g: CanvasRenderingContext2D): void {
    for (const p of this.parts) {
      if (p.glow) continue;
      g.globalAlpha = Math.max(0, p.life / p.max);
      g.fillStyle = p.color;
      if (p.grow) {
        // Smoke and dust clouds are soft and round.
        g.beginPath();
        g.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    // Light last, added on top: fire and sparks glow against everything.
    g.globalCompositeOperation = "lighter";
    for (const p of this.parts) {
      if (!p.glow) continue;
      g.globalAlpha = Math.max(0, p.life / p.max);
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
  }

  clear(): void {
    this.parts = [];
    this.stains = [];
  }
}
