import { describe, expect, it } from "vitest";
import { dripsBy, woundBlood, woundSeed, woundTip } from "./wound";

const seed = woundSeed(3.21, 12, 610);

describe("a wound's blood", () => {
  it("soaks outward with the square root of time, then stops", () => {
    const r = (t: number) => woundBlood(seed, t).blots[0].r;
    expect(r(0)).toBeCloseTo(1.2);
    const quarter = r(2.5 / 4) - r(0);
    const full = r(2.5) - r(0);
    expect(quarter / full).toBeCloseTo(0.5, 5); // sqrt(1/4)
    expect(r(10)).toBe(r(2.5));
  });

  it("runs downward, slowing as it goes, with a bead at its front", () => {
    expect(woundBlood(seed, 0.1).run).toEqual([]);
    const len = (t: number) => woundTip(seed, t).y;
    const a = len(0.5);
    const b = len(1);
    const c = len(1.5);
    expect(a).toBeGreaterThan(0);
    expect(b - a).toBeGreaterThan(c - b); // it slows
    expect(len(30)).toBeLessThan(22); // and stops
    const w = woundBlood(seed, 2);
    expect(w.bead).not.toBeNull();
    expect(w.run[0].w).toBeGreaterThan(w.run[w.run.length - 1].w); // thinning
  });

  it("runs toward the ground however the body leans", () => {
    const upright = woundTip(seed, 3, 0);
    const leaning = woundTip(seed, 3, -0.6); // body leant back 0.6 rad: the ground is toward +x of it
    expect(upright.y).toBeGreaterThan(Math.abs(upright.x) * 2);
    expect(leaning.x).toBeGreaterThan(upright.x + 3);
  });

  it("darkens as it meets the air", () => {
    const red = (c: number) => (c >> 16) & 255;
    expect(red(woundBlood(seed, 0).color)).toBeGreaterThan(red(woundBlood(seed, 4).color));
    expect(woundBlood(seed, 8).color).toBe(woundBlood(seed, 20).color);
  });

  it("keeps each wound its own look, and the same one every frame", () => {
    expect(woundBlood(seed, 1)).toEqual(woundBlood(seed, 1));
    expect(woundBlood(seed, 2).blots[1]).not.toEqual(woundBlood(woundSeed(3.4, 12, 590), 2).blots[1]);
  });

  it("drips quickly at first, then further apart", () => {
    expect(dripsBy(seed, 0.3)).toBe(0);
    const first = dripsBy(seed, 3) - dripsBy(seed, 1);
    const later = dripsBy(seed, 9) - dripsBy(seed, 7);
    expect(first).toBeGreaterThan(later);
    for (let t = 0, n = 0; t < 12; t += 0.05) {
      const m = dripsBy(seed, t);
      expect(m).toBeGreaterThanOrEqual(n);
      n = m;
    }
  });
});
