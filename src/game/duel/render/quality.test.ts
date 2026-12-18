import { describe, expect, it } from "vitest";
import { AdaptiveQuality, QUALITY, pixelsPerUnit } from "./quality";

const run = (q: AdaptiveQuality, ms: number, seconds: number) => {
  for (let t = 0; t < seconds * 1000; t += ms) q.frame(ms);
};

describe("adaptive quality", () => {
  it("manual settings never change", () => {
    const q = new AdaptiveQuality("ultra");
    run(q, 40, 30);
    expect(q.tier).toBe("ultra");
    expect(q.scale).toBe(1);
  });

  it("auto lowers the render scale first, then the tier, when frames are slow", () => {
    const q = new AdaptiveQuality("auto");
    expect(q.tier).toBe("high");
    run(q, 25, 2.1);
    expect(q.tier).toBe("high");
    expect(q.scale).toBe(0.85);
    run(q, 25, 4.1);
    expect(q.scale).toBe(1);
    expect(q.tier).toBe("medium");
    run(q, 25, 60);
    expect(q.tier).toBe("low");
  });

  it("climbs back after a stretch of fast frames, but not above High", () => {
    const q = new AdaptiveQuality("auto");
    run(q, 25, 6.1);
    expect(q.tier).toBe("medium");
    run(q, 10, 60);
    expect(q.tier).toBe("high");
    expect(q.scale).toBe(1);
  });

  it("ignores pauses (hidden tab, long gaps)", () => {
    const q = new AdaptiveQuality("auto");
    for (let i = 0; i < 50; i++) q.frame(500);
    expect(q.tier).toBe("high");
    expect(q.scale).toBe(1);
  });
});

describe("pixels per unit", () => {
  const at = (setting: "low" | "medium" | "high" | "ultra", css: number, dpr: number) =>
    pixelsPerUnit(css, dpr, 960, new AdaptiveQuality(setting));

  it("follows the screen's own pixels under the tier's cap", () => {
    expect(at("ultra", 960, 1)).toBe(1);
    expect(at("ultra", 1920, 1)).toBe(2);
    expect(at("high", 1920, 1)).toBe(2);
  });

  it("reaches 4K at Ultra and 1440p at High", () => {
    expect(at("ultra", 1920, 2) * 960).toBe(3840); // a 4K screen at 200%
    expect(at("ultra", 3840, 1) * 540).toBe(2160);
    expect(Math.round(at("high", 3840, 1) * 540)).toBe(1440);
    expect(QUALITY.medium.maxRes * 540).toBe(810);
  });

  it("never drops below half a pixel per unit", () => {
    expect(at("low", 200, 1)).toBe(0.5);
  });
});
