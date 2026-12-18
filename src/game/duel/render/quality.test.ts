import { describe, expect, it } from "vitest";
import { AdaptiveQuality, DEFAULT_GRAPHICS, QUALITY, grainOn, loadGraphics, pixelsPerUnit, type Graphics } from "./quality";

const run = (q: AdaptiveQuality, ms: number, seconds: number) => {
  for (let t = 0; t < seconds * 1000; t += ms) q.frame(ms);
};

describe("adaptive quality", () => {
  it("fixed settings never change", () => {
    const q = new AdaptiveQuality({ ...DEFAULT_GRAPHICS, resolution: "4k", effects: "ultra" });
    run(q, 40, 30);
    expect(q.tier).toBe("ultra");
    expect(q.scale).toBe(1);
  });

  it("a fixed tier at an Auto resolution lowers only the render scale", () => {
    const q = new AdaptiveQuality("ultra");
    run(q, 40, 30);
    expect(q.tier).toBe("ultra");
    expect(q.scale).toBe(0.7);
  });

  it("Auto effects at a fixed resolution lower only the tier", () => {
    const q = new AdaptiveQuality({ ...DEFAULT_GRAPHICS, resolution: "1440p" });
    run(q, 40, 10);
    expect(q.scale).toBe(1);
    expect(q.tier).toBe("low");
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

  const withGraphics = (g: Partial<Graphics>, css: number, dpr: number) =>
    pixelsPerUnit(css, dpr, 960, new AdaptiveQuality({ ...DEFAULT_GRAPHICS, ...g }));

  it("a fixed resolution caps the pixels whatever the tier; Native draws the screen's own", () => {
    expect(withGraphics({ resolution: "1080p", effects: "low" }, 3840, 1) * 540).toBe(1080);
    expect(withGraphics({ resolution: "4k", effects: "low" }, 3840, 1) * 540).toBe(2160);
    expect(withGraphics({ resolution: "4k" }, 1920, 1) * 540).toBe(1080); // not more than the screen has
    expect(withGraphics({ resolution: "native", effects: "medium" }, 2560, 2) * 960).toBe(5120);
  });

  it("the manual render scale lowers it further", () => {
    expect(withGraphics({ resolution: "4k", scale: 0.5 }, 3840, 1) * 540).toBe(1080);
  });
});

describe("graphics settings", () => {
  it("the one quality saved before I9 becomes the effects tier, at an Auto resolution", () => {
    expect(loadGraphics(undefined, "ultra")).toEqual({ ...DEFAULT_GRAPHICS, effects: "ultra" });
    expect(loadGraphics(undefined, "auto")).toEqual(DEFAULT_GRAPHICS);
    expect(loadGraphics(undefined, undefined)).toEqual(DEFAULT_GRAPHICS);
  });

  it("keeps what is saved, and mends what isn't valid", () => {
    expect(loadGraphics({ resolution: "1440p", scale: 0.75, effects: "medium", grain: "off" }, "ultra")).toEqual({
      resolution: "1440p", scale: 0.75, effects: "medium", grain: "off",
    });
    expect(loadGraphics({ resolution: "8k", scale: 3, effects: "max", grain: 1 })).toEqual({ ...DEFAULT_GRAPHICS, scale: 1 });
    expect(loadGraphics({ scale: 0.1 }).scale).toBe(0.5);
  });

  it("film grain: Auto up to 1440p, never without the film effect", () => {
    const g = DEFAULT_GRAPHICS;
    expect(grainOn(g, QUALITY.high, 1440 / 540)).toBe(true);
    expect(grainOn(g, QUALITY.ultra, 2160 / 540)).toBe(false);
    expect(grainOn({ ...g, grain: "on" }, QUALITY.ultra, 4)).toBe(true);
    expect(grainOn({ ...g, grain: "off" }, QUALITY.high, 2)).toBe(false);
    expect(grainOn({ ...g, grain: "on" }, QUALITY.medium, 2)).toBe(false);
  });
});
