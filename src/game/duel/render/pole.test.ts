import { describe, expect, it } from "vitest";
import { POLE, poleAngle, poleEnd, poleRest } from "./pole";

describe("the pole of a stranded chariot", () => {
  it("rests with the yoke's underside on the ground, in front of the car", () => {
    const yoke = poleEnd(poleRest());
    expect(yoke.y).toBeCloseTo(0, 6);
    expect(yoke.x).toBeGreaterThan(POLE.root.x + 60);
  });

  it("is level until the last horse falls, then drops, bounces a little and settles", () => {
    expect(poleAngle(0)).toBe(0);
    const rest = poleRest();
    expect(poleAngle(POLE.time * 0.4)).toBeGreaterThan(0);
    expect(poleAngle(POLE.time * 0.4)).toBeLessThan(rest);
    const bounce = Math.min(...[0.8, 0.85, 0.9, 0.95].map((k) => poleAngle(POLE.time * k)));
    expect(bounce).toBeLessThan(rest);
    expect(bounce).toBeGreaterThan(rest * 0.9);
    expect(poleAngle(POLE.time + 5)).toBeCloseTo(rest, 9);
  });
});
