import { describe, expect, it } from "vitest";
import { applyGrade, GRADES, lutStrip, NEUTRAL } from "./grade";

describe("grades", () => {
  it("leaves colours alone when neutral", () => {
    expect(applyGrade(NEUTRAL, 0.2, 0.5, 0.9).map((v) => +v.toFixed(6))).toEqual([0.2, 0.5, 0.9]);
  });

  it("gives dusk violet shadows and amber highlights", () => {
    const [r, g, b] = applyGrade(GRADES.dusk, 0.05, 0.05, 0.05);
    expect(b).toBeGreaterThan(g);
    const [hr, , hb] = applyGrade(GRADES.dusk, 0.9, 0.9, 0.9);
    expect(hr).toBeGreaterThan(hb);
    expect(r).toBeGreaterThan(g);
  });

  it("keeps night cooler and greyer than noon", () => {
    const [nr, , nb] = applyGrade(GRADES.night, 0.6, 0.5, 0.4);
    const [dr, , db] = applyGrade(GRADES.noon, 0.6, 0.5, 0.4);
    expect(nb - nr).toBeGreaterThan(db - dr);
  });
});

describe("lutStrip", () => {
  it("lays out size slices of size × size, blue by slice, red across, green down", () => {
    const size = 4;
    const { data, width, height } = lutStrip(NEUTRAL, size);
    expect([width, height]).toEqual([16, 4]);
    const at = (x: number, y: number) => Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 3));
    expect(at(0, 0)).toEqual([0, 0, 0]);
    expect(at(3, 0)).toEqual([255, 0, 0]); // red across the first slice
    expect(at(0, 3)).toEqual([0, 255, 0]); // green down
    expect(at(12, 0)).toEqual([0, 0, 255]); // the last slice is full blue
  });
});
