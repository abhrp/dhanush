import { describe, expect, it } from "vitest";
import { createRng } from "../engine/rng";
import { Fx } from "./fx";

describe("Fx.burst", () => {
  it("gives each particle the burst's kind, so renderers can draw it with its sprite", () => {
    const fx = new Fx(createRng(1));
    fx.burst(0, 0, 5, ["#9b111e"], { kind: "drop" });
    fx.burst(0, 0, 3, ["#fff"]);
    expect(fx.particles.filter((p) => p.kind === "drop")).toHaveLength(5);
    expect(fx.particles.filter((p) => p.kind === undefined)).toHaveLength(3);
  });
});

describe("blood drops", () => {
  const land = (dir: number, speed: number) => {
    const fx = new Fx(createRng(7));
    fx.burst(0, 0, 40, ["#7c0a10"], { kind: "drop", dir, spread: 0.05, speed, gravity: 900, life: 3, size: 3, stainBand: [100, 100] });
    for (let i = 0; i < 400 && fx.particles.length; i++) fx.update(1 / 60);
    return fx;
  };

  it("are mostly fine, with a few large ones", () => {
    const fx = new Fx(createRng(3));
    fx.burst(0, 0, 400, ["#7c0a10"], { kind: "drop", size: 3 });
    const sizes = fx.particles.map((p) => p.size).sort((a, b) => a - b);
    const median = sizes[200];
    expect(median).toBeLessThan(3 * 0.7);
    expect(sizes[399]).toBeGreaterThan(median * 3);
  });

  it("slow in the air, the finest the most", () => {
    const fx = new Fx(createRng(5));
    fx.burst(0, 0, 200, ["#7c0a10"], { kind: "drop", dir: 0, spread: 0, speed: 300, gravity: 0, size: 3 });
    const before = new Map(fx.particles.map((p) => [p, p.vx]));
    fx.update(0.2);
    const kept = fx.particles.map((p) => ({ size: p.size, k: p.vx / before.get(p)! }));
    const fine = kept.filter((p) => p.size < 1.5);
    const large = kept.filter((p) => p.size > 4);
    expect(Math.max(...fine.map((p) => p.k))).toBeLessThan(Math.min(...large.map((p) => p.k)));
  });

  it("land as splats drawn out the way they were going, round when they fall straight", () => {
    const slanting = land(0.25, 500).stains;
    const falling = land(Math.PI / 2, 200).stains;
    const mean = (s: { stretch?: number }[]) => s.reduce((a, x) => a + (x.stretch ?? 1), 0) / s.length;
    expect(mean(falling)).toBeLessThan(1.15);
    expect(mean(slanting)).toBeGreaterThan(1.3);
    expect(slanting.every((s) => s.dir === 1)).toBe(true);
    expect(land(Math.PI - 0.25, 500).stains.every((s) => s.dir === -1)).toBe(true);
  });

  it("carry the speed of what they fall from", () => {
    const fx = new Fx(createRng(9));
    fx.burst(0, 0, 10, ["#7c0a10"], { kind: "drop", dir: Math.PI / 2, spread: 0, speed: 1, carry: 150 });
    expect(fx.particles.every((p) => Math.abs(p.vx - 150) < 1)).toBe(true);
  });
});
