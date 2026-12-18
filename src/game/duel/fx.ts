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
  /** Horizontal speed the particles carry from what they leave (a moving chariot), px/s. */
  carry?: number;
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
  /** How much longer than wide, along the way it was going (a drop landing at a slant): 1 round. */
  stretch?: number;
  /** Which way it was going: 1 to +x, -1 to -x. */
  dir?: number;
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
      jitter = 0, kind, carry = 0,
    } = opts;
    for (let i = 0; i < count && this.parts.length < 1200; i++) {
      const a = dir + (this.rng() - 0.5) * spread;
      const s = speed * (0.3 + this.rng() * 0.7);
      const l = life * (0.5 + this.rng() * 0.5);
      // Blood breaks into many fine drops and a few large ones; others vary a little.
      const u = this.rng();
      const scale = kind === "drop" ? 0.3 + 1.7 * u * u * u : 0.6 + u * 0.8;
      this.parts.push({
        x: x + (this.rng() - 0.5) * 2 * jitter,
        y: y + (this.rng() - 0.5) * 2 * jitter,
        vx: Math.cos(a) * s + carry, vy: Math.sin(a) * s, life: l, max: l, glow, grow, kind,
        size: size * scale,
        color: colors[Math.floor(this.rng() * colors.length)],
        gravity,
        floor: stainBand ? stainBand[0] + this.rng() * (stainBand[1] - stainBand[0]) : undefined,
      });
    }
  }

  /** A stain that spreads to radius r (blood pooling, splashes). */
  stain(x: number, y: number, r: number, alpha = 0.55, grow = r, rgb = BLOOD_RGB, stretch = 1, dir = 1): void {
    this.stains.push({ x, y, r, grow, alpha, rgb, stretch, dir });
    if (this.stains.length > MAX_STAINS) this.stains.shift();
  }

  update(dt: number): void {
    for (const p of this.parts) {
      if (p.kind === "drop") {
        // Air drag: the finest drops slow quickly, the large ones barely.
        const k = Math.exp((-1.6 / Math.max(0.5, p.size)) * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grow) p.size *= 1 + p.grow * dt;
      if (p.floor !== undefined && p.vy > 0 && p.y >= p.floor) {
        this.land(p);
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

  /**
   * A drop meets the ground: a splat, longer the flatter it came in, soaking
   * a little wider; a large fast drop throws off fine satellites ahead of it.
   */
  private land(p: Particle): void {
    const speed = Math.hypot(p.vx, p.vy);
    const slant = Math.abs(p.vx) / Math.max(60, Math.abs(p.vy));
    const stretch = 1 + Math.min(2.5, slant) * 0.8;
    const dir = p.vx < 0 ? -1 : 1;
    const r = p.size * (0.9 + 0.5 * this.rng());
    this.stain(p.x, p.floor!, r * 0.7, 0.55, r, BLOOD_RGB, stretch, dir);
    if (p.kind !== "drop" || p.size < 2.4 || speed < 250) return;
    for (let i = 0, n = 1 + Math.floor(this.rng() * 2); i < n; i++) {
      // Ahead of a slanting drop; all round one that falls straight.
      const side = stretch > 1.15 ? dir : this.rng() < 0.5 ? -1 : 1;
      const d = r * stretch * (1.6 + this.rng() * 1.6);
      this.stain(p.x + side * d, p.floor! + (this.rng() - 0.5) * 2, r * 0.25, 0.5, r * 0.3, BLOOD_RGB, Math.min(1.4, stretch), side);
    }
  }

  /** Ground stains: flattened ellipses, drawn under the chariots; a slanting drop's drawn out ahead of where it struck. */
  renderStains(g: CanvasRenderingContext2D): void {
    for (const s of this.stains) {
      const k = s.stretch ?? 1;
      g.fillStyle = `rgba(${s.rgb},${s.alpha})`;
      g.beginPath();
      g.ellipse(s.x + (s.dir ?? 1) * s.r * (k - 1) * 0.5, s.y, s.r * k, s.r * 0.35, 0, 0, Math.PI * 2);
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
      } else if (p.kind === "drop") {
        // A drop in flight: drawn out along its path, the faster the longer.
        const v = Math.hypot(p.vx, p.vy);
        const len = (p.size / 2) * (1 + Math.min(1.5, v / 300));
        g.beginPath();
        g.ellipse(p.x, p.y, len, p.size / 2.4, Math.atan2(p.vy, p.vx), 0, Math.PI * 2);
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
