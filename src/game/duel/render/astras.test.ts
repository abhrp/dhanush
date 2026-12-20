import { describe, expect, it } from "vitest";
import { createRng } from "../../engine/rng";
import { Fx } from "../fx";
import type { Arrow } from "../sim";
import { AstraFx, CALM_FLASH, FLASH_GAP, MAX_FLASH } from "./astras";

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

describe("screen flashes", () => {
  /** How much of the screen the flashes cover now (0–1), read off a recording context. */
  function coverage(a: AstraFx): number {
    let covered = 0;
    const g = { globalAlpha: 1, fillStyle: "", fillRect: () => {} };
    g.fillRect = () => {
      covered += g.globalAlpha * (1 - covered);
    };
    a.renderScreen(g as unknown as CanvasRenderingContext2D, 100, 100);
    return covered;
  }

  const target = { side: "enemy", x: 700 } as Parameters<AstraFx["burst"]>[3];

  it("never quite whites out the field, even for Brahmastra's stacked flashes", () => {
    const rng = createRng(1);
    const a = new AstraFx(new Fx(rng), rng);
    a.burst("brahma", 600, 400, target, true);
    a.countered("prajna", "brahma", 600, 300);
    expect(coverage(a)).toBeGreaterThan(0.5);
    expect(coverage(a)).toBeLessThanOrEqual(MAX_FLASH + 1e-9);
  });

  it("never flashes more than three times a second, however fast the astras come", () => {
    const rng = createRng(1);
    const a = new AstraFx(new Fx(rng), rng);
    const onsets: number[] = [];
    let before = 0;
    for (let i = 0; i < 60 * 4; i++) {
      const t = i / 60;
      if (i % 6 === 0) a.flash("#ffffff", 0.7, 2); // ten a second
      if (i % 30 === 0) a.burst("aindra", 600, 400, target, true); // and bolts, with flashes of their own
      const now = coverage(a);
      if (now > before + 0.05) onsets.push(t);
      before = now;
      a.update(1 / 60);
    }
    expect(onsets.length).toBeGreaterThan(3);
    for (const t of onsets) expect(onsets.filter((u) => u >= t && u < t + 1).length).toBeLessThanOrEqual(3);
    for (let i = 1; i < onsets.length; i++) expect(onsets[i] - onsets[i - 1]).toBeGreaterThanOrEqual(FLASH_GAP - 1 / 60);
  });

  it("keeps every flash a soft tint with Reduce flashes on, including ones already showing", () => {
    const rng = createRng(1);
    const a = new AstraFx(new Fx(rng), rng);
    a.burst("brahma", 600, 400, target, true);
    a.setCalm(true);
    expect(coverage(a)).toBeLessThanOrEqual(CALM_FLASH + 1e-9);
    a.split(500, 300);
    expect(coverage(a)).toBeLessThanOrEqual(CALM_FLASH + 1e-9);
    expect(a.calm).toBe(true);
  });

  it("marks a counter's effects with the astra it answered", () => {
    const rng = createRng(1);
    const a = new AstraFx(new Fx(rng), rng);
    a.countered("varuna", "agneya", 600, 300);
    const rings = a.active.filter((e) => e.kind === "ring");
    expect(rings.length).toBe(2);
    expect(rings.every((e) => e.astra === "varuna" && e.phase === "counter" && e.against === "agneya" && e.power === 1)).toBe(true);
  });
});
