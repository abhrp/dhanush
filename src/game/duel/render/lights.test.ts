import { describe, expect, it } from "vitest";
import { LIGHTS, lightAt, type Vec3 } from "./lights";

const luma = ([r, g, b]: readonly number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const FACING: Vec3 = [0, 0, 1];

describe("light rigs", () => {
  it("keep a camera-facing surface near its baked light at dusk (the light the sprites were rendered in)", () => {
    expect(luma(lightAt(LIGHTS.dusk, FACING))).toBeGreaterThan(0.9);
    expect(luma(lightAt(LIGHTS.dusk, FACING))).toBeLessThan(1.1);
  });

  it("light what faces the sun more than what faces away", () => {
    for (const rig of Object.values(LIGHTS)) {
      const toward = lightAt(rig, rig.key.dir);
      const away = lightAt(rig, [-rig.key.dir[0], -rig.key.dir[1], -rig.key.dir[2]]);
      expect(luma(toward)).toBeGreaterThan(luma(away));
    }
  });

  it("make night the darkest and noon the brightest, and keep night's edges lit", () => {
    const facing = Object.fromEntries(Object.entries(LIGHTS).map(([k, r]) => [k, luma(lightAt(r, FACING))]));
    expect(facing.night).toBeLessThan(Math.min(facing.dawn, facing.dusk, facing.noon));
    expect(facing.noon).toBeGreaterThanOrEqual(Math.max(facing.dawn, facing.night));
    const edge = lightAt(LIGHTS.night, [-1, 0, 0]);
    expect(edge[2]).toBeGreaterThan(edge[0]); // a cool rim
  });

  it("use unit directions", () => {
    for (const rig of Object.values(LIGHTS)) expect(Math.hypot(...rig.key.dir)).toBeCloseTo(1);
  });
});
