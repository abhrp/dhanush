import { describe, expect, it } from "vitest";
import { GRACE, MAX_SWAY, POWER_SWAY, createSway, swayAmplitude, swayOffset, updateSway } from "./sway";

const DT = 1 / 60;

function hold(seconds: number, power: number) {
  const s = createSway();
  for (let t = 0; t < seconds; t += DT) updateSway(s, DT, true, power);
  return s;
}

describe("aim sway", () => {
  it("a light draw is almost steady", () => {
    expect(swayAmplitude(hold(2, 0.3), 0.3)).toBeLessThan(0.15 * POWER_SWAY + 1e-9);
  });

  it("a fresh full draw sways a little; held past the grace period it sways a lot", () => {
    const fresh = swayAmplitude(hold(0.3, 1), 1);
    expect(fresh).toBeCloseTo(POWER_SWAY);
    const tired = swayAmplitude(hold(GRACE + 0.8, 1), 1);
    expect(tired).toBeGreaterThan(fresh * 3);
  });

  it("is capped", () => {
    expect(swayAmplitude(hold(20, 1), 1)).toBe(MAX_SWAY);
  });

  it("recovers after release", () => {
    const s = hold(3, 1);
    for (let t = 0; t < 3; t += DT) updateSway(s, DT, false, 0);
    expect(s.fatigue).toBe(0);
  });

  it("the offset never exceeds the amplitude", () => {
    const s = hold(GRACE + 0.5, 1);
    const amp = swayAmplitude(s, 1);
    for (let t = 0; t < 5; t += 0.01) expect(Math.abs(swayOffset(s, 1, t))).toBeLessThanOrEqual(amp + 1e-12);
  });
});
