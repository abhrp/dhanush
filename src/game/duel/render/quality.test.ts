import { describe, expect, it } from "vitest";
import { AdaptiveQuality } from "./quality";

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
