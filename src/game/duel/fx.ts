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
}

/** Small particle system for sparks, splinters and dust. */
export class Fx {
  private parts: Particle[] = [];

  constructor(private readonly rng: Rng) {}

  burst(
    x: number, y: number, count: number, colors: string[],
    opts: { speed?: number; spread?: number; dir?: number; life?: number; size?: number; gravity?: number } = {},
  ): void {
    const { speed = 180, spread = Math.PI * 2, dir = 0, life = 0.5, size = 2.5, gravity = 400 } = opts;
    for (let i = 0; i < count && this.parts.length < 600; i++) {
      const a = dir + (this.rng() - 0.5) * spread;
      const s = speed * (0.3 + this.rng() * 0.7);
      const l = life * (0.5 + this.rng() * 0.5);
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l,
        size: size * (0.6 + this.rng() * 0.8),
        color: colors[Math.floor(this.rng() * colors.length)],
        gravity,
      });
    }
  }

  update(dt: number): void {
    for (const p of this.parts) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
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
  }
}
