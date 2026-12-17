import { describe, expect, it } from "vitest";
import { createRng } from "../../engine/rng";
import { Fx } from "../fx";
import type { Arrow } from "../sim";
import { AstraFx } from "./astras";

const arrow = (over: Partial<Arrow>): Arrow => ({ id: 1, side: "player", x: 100, y: 300, vx: 0, vy: 0, ...over }) as Arrow;

describe("astra lights", () => {
  it("makes every astra arrow in flight a light in its colour, and plain arrows none", () => {
    const rng = createRng(1);
    const a = new AstraFx(new Fx(rng), rng);
    const lights = a.lights([arrow({ astra: "agneya" }), arrow({ id: 2, from: "narayana" }), arrow({ id: 3 })]);
    expect(lights).toHaveLength(2);
    expect(lights[0].x).toBe(100);
    expect(lights[0].colour[0]).toBeGreaterThan(lights[0].colour[2]); // fire is warm
    expect(lights[0].intensity).toBeGreaterThan(lights[1].intensity); // the astra outshines its shards
  });

  it("lights an Agneya burst brightly, fading as it burns out", () => {
    const rng = createRng(1);
    const a = new AstraFx(new Fx(rng), rng);
    const target = { side: "enemy", x: 700 } as Parameters<AstraFx["burst"]>[3];
    a.burst("agneya", 600, 400, target, true);
    const start = a.lights([]);
    expect(start.length).toBeGreaterThan(0);
    const bright = Math.max(...start.map((l) => l.intensity));
    expect(bright).toBeGreaterThan(1);
    a.update(0.8);
    expect(Math.max(...a.lights([]).map((l) => l.intensity))).toBeLessThan(bright);
    a.update(5);
    expect(a.lights([])).toEqual([]);
  });
});
