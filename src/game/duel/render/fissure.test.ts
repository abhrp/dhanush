import { describe, expect, it } from "vitest";
import { createRng } from "../../engine/rng";
import { Fx } from "../fx";
import { CHASM_HALF, CHASM_X, GROUND_Y, LOCAL, SPLIT_TRACK, STAGE_H } from "../layout";
import { AstraFx, CALM_FLASH, MAX_FLASH } from "./astras";
import { EMBER_TIME, emberGrade, emberRig, mixColour } from "./ember";
import { SPLIT_TIME, along, cracksOf, depthAt, fissureFills, openAt, reachOf, yAtDepth } from "./fissure";
import { GRADES, applyGrade } from "./grade";
import { LIGHTS } from "./lights";

const split = { age: 10, seed: 5 };
const HORIZON = yAtDepth(0);
/** How far each side's horses reach when it stands at the chasm's edge. */
const NOSE = { player: SPLIT_TRACK.player.max + LOCAL.horses.x1, enemy: SPLIT_TRACK.enemy.min - LOCAL.horses.x1 };

describe("the split earth", () => {
  it("is the same every frame: a chasm from the horizon to the viewer, between the chariots, with cracks to both sides", () => {
    expect(cracksOf(split)).toEqual(cracksOf(split));
    for (let seed = 1; seed <= 40; seed++) {
      const [main, ...branches] = cracksOf({ seed });
      expect(depthAt(main[0].y)).toBeLessThan(0.05);
      expect(main.at(-1)!.y).toBeGreaterThan(STAGE_H);
      for (const n of main.filter((n) => Math.abs(n.y - GROUND_Y) < 12)) {
        // Where the chariots stand, neither team's horses can reach over its edge.
        expect(n.x - n.near).toBeGreaterThan(NOSE.player);
        expect(n.x + n.far).toBeLessThan(NOSE.enemy);
        expect(n.far + n.near).toBeGreaterThan(CHASM_HALF);
      }
      expect(branches.some((b) => b.at(-1)!.x < CHASM_X)).toBe(true);
      expect(branches.some((b) => b.at(-1)!.x > CHASM_X)).toBe(true);
    }
  });

  it("narrows toward the horizon", () => {
    const [main] = cracksOf(split);
    const width = (y: number) => {
      const n = main.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
      return n.far + n.near;
    };
    expect(width(390)).toBeLessThan(width(GROUND_Y) * 0.5);
    expect(width(STAGE_H)).toBeGreaterThan(width(GROUND_Y));
    expect(depthAt(yAtDepth(0.4))).toBeCloseTo(0.4);
  });

  it("tears both ways from under the blast, and is open throughout in time", () => {
    expect(reachOf(0)).toBe(0);
    expect(openAt(along(HORIZON), 0.1)).toBe(0);
    expect(openAt(0, 0.3)).toBe(1);
    expect(openAt(along(HORIZON), SPLIT_TIME)).toBe(1);
    expect(fissureFills({ ...split, age: 0 }).dark).toEqual([]);
    for (const f of [...fissureFills(split).dark, ...fissureFills(split).glow]) expect(f.points.every(Number.isFinite)).toBe(true);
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
