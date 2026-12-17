import { describe, expect, it } from "vitest";
import { LIGHTS, lightAt, type Vec3 } from "./lights";

const luma = ([r, g, b]: readonly number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const FACING: Vec3 = [0, 0, 1];

describe("light rigs", () => {
  it("show a camera-facing surface near its albedo at noon, and warmer than that at dusk", () => {
    const noon = lightAt(LIGHTS.noon, FACING);
    expect(luma(noon)).toBeGreaterThan(0.9);
    expect(luma(noon)).toBeLessThan(1.15);
    const dusk = lightAt(LIGHTS.dusk, FACING);
    expect(dusk[0]).toBeGreaterThan(dusk[2]);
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

  it("cast shadows away from the key light", () => {
    for (const rig of Object.values(LIGHTS)) {
      expect(Math.sign(rig.shadow.skew)).toBe(-Math.sign(rig.key.dir[0]));
      expect(Math.sign(rig.shadow.drop)).toBe(-Math.sign(rig.key.dir[2]));
    }
  });
});
