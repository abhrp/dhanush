import { describe, expect, it } from "vitest";
import { TIMES_OF_DAY } from "@/game/data/art";
import { ATMOSPHERE } from "./atmosphere";

describe("atmosphere", () => {
  it("covers every time of day with sane values", () => {
    for (const t of TIMES_OF_DAY) {
      const a = ATMOSPHERE[t];
      for (const alpha of [a.fog.alpha, a.dust.alpha, a.motes.alpha, a.rays]) {
        expect(alpha).toBeGreaterThanOrEqual(0);
        expect(alpha).toBeLessThanOrEqual(1);
      }
      expect(a.fog.depth).toBeGreaterThan(0);
      expect(a.motes.count).toBeLessThanOrEqual(32);
    }
  });

  it("puts god rays only where the sun is low in the sky ahead", () => {
    expect(ATMOSPHERE.dawn.rays).toBeGreaterThan(0);
    expect(ATMOSPHERE.dusk.rays).toBeGreaterThan(0);
    expect(ATMOSPHERE.noon.rays + ATMOSPHERE.night.rays + ATMOSPHERE.storm.rays).toBe(0);
  });

  it("makes the storm the haziest and dustiest", () => {
    for (const t of TIMES_OF_DAY) {
      expect(ATMOSPHERE.storm.fog.alpha).toBeGreaterThanOrEqual(ATMOSPHERE[t].fog.alpha);
      expect(ATMOSPHERE.storm.dust.alpha).toBeGreaterThanOrEqual(ATMOSPHERE[t].dust.alpha);
    }
  });
});
