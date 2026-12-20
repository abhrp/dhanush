import { describe, expect, it } from "vitest";
import { createRng } from "../../engine/rng";
import { Fx } from "../fx";
import { GROUND_Y, STAGE_W } from "../layout";
import { AstraFx, CALM_FLASH, MAX_FLASH } from "./astras";
import { EMBER_TIME, emberGrade, emberRig, mixColour } from "./ember";
import { SINK, SPLIT_TIME, cracksOf, fissureFills, lipFills, openAt, reachOf, seatOf } from "./fissure";
import { GRADES, applyGrade } from "./grade";
import { LIGHTS } from "./lights";

const split = { x: 480, age: 10, seed: 5 };
const chariot = { x: 170, facing: 1 as const, held: true };

describe("the split earth", () => {
  it("is the same crack every frame, across the whole field, near the chariots' wheels", () => {
    expect(cracksOf(split)).toEqual(cracksOf(split));
    const [main, ...branches] = cracksOf(split);
    expect(main[0].x).toBeLessThan(0);
    expect(main.at(-1)!.x).toBeGreaterThan(STAGE_W);
    for (const n of main) expect(Math.abs(n.y - GROUND_Y - 10)).toBeLessThan(25);
    expect(branches.length).toBeGreaterThan(6);
  });

  it("runs outward from under the meeting point and reaches both edges in time", () => {
    expect(reachOf(0)).toBe(0);
    expect(openAt(400, 0.1)).toBe(0);
    expect(openAt(0, 0.3)).toBe(1);
    expect(openAt(STAGE_W, SPLIT_TIME)).toBe(1);
    expect(fissureFills({ ...split, age: 0 }).dark).toEqual([]);
    for (const f of [...fissureFills(split).dark, ...fissureFills(split).glow]) expect(f.points.every(Number.isFinite)).toBe(true);
  });

  it("sinks a held chariot's wheels, and leaves one that is not where it was", () => {
    expect(seatOf(chariot, null)).toEqual({ x: 170, y: GROUND_Y, turn: 0 });
    expect(seatOf({ ...chariot, held: false }, split).turn).toBe(0);
    expect(lipFills(chariot, null)).toEqual([]);
    for (const facing of [1, -1] as const) {
      const s = seatOf({ ...chariot, facing }, split);
      const wheel = facing * -8;
      expect(s.y + wheel * Math.sin(s.turn) - GROUND_Y).toBeCloseTo(SINK, 1);
      const team = facing * 110;
      expect(s.y + team * Math.sin(s.turn) - GROUND_Y).toBeCloseTo(0, 5); // the horses keep their feet
    }
  });
});

describe("the cataclysm", () => {
  const start = (calm = false) => {
    const rng = createRng(1);
    const a = new AstraFx(new Fx(rng), rng);
    a.setCalm(calm);
    a.cataclysm(480, 200);
    return a;
  };
  const flashOf = (a: AstraFx) => {
    let covered = 0;
    const g = { globalAlpha: 1, fillStyle: "", fillRect: () => void (covered += g.globalAlpha * (1 - covered)) };
    a.renderScreen(g as unknown as CanvasRenderingContext2D, 1, 1);
    return covered;
  };
  const run = (a: AstraFx, s: number) => {
    for (let t = 0; t < s; t += 1 / 60) a.update(1 / 60);
  };

  it("blinds for half a second, or with Reduce flashes only tints", () => {
    const a = start();
    expect(flashOf(a)).toBeCloseTo(MAX_FLASH);
    run(a, 0.4);
    expect(flashOf(a)).toBeCloseTo(MAX_FLASH);
    expect(flashOf(start(true))).toBeLessThanOrEqual(CALM_FLASH + 1e-9);
  });

  it("turns the sky ember red and keeps it so, with the ground quaking only at first", () => {
    const a = start();
    expect(a.ember).toBe(0);
    run(a, 1);
    expect(a.ember).toBeGreaterThan(0);
    expect(a.shake).toBeGreaterThan(5);
    run(a, EMBER_TIME + 60);
    expect(a.ember).toBe(1);
    expect(a.shake).toBe(0);
    expect(a.earthSplit).not.toBeNull();
    expect(a.lights([]).some((l) => l.colour[0] > 2 * l.colour[2])).toBe(true); // firelight from the crack
  });

  it("reddens the grade, the light and the air of every time of day", () => {
    for (const light of ["dawn", "noon", "dusk", "night", "storm"] as const) {
      expect(emberGrade(GRADES[light], 0)).toEqual(GRADES[light]);
      const [r, , b] = applyGrade(emberGrade(GRADES[light], 1), 0.6, 0.6, 0.6);
      expect(r).toBeGreaterThan(b * 1.2);
      const { sky, ground } = emberRig(LIGHTS[light], 1);
      expect(sky[0]).toBeGreaterThan(sky[2]);
      expect(ground[0]).toBeGreaterThan(ground[2]);
    }
    expect(mixColour(0x102030, 0xf0e0d0, 0)).toBe(0x102030);
    expect(mixColour(0x102030, 0xf0e0d0, 1)).toBe(0xf0e0d0);
  });
});
