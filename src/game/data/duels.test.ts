import { describe, expect, it } from "vitest";
import { ARCHERS, HEROES, type ArcherId } from "./archers";
import { JOURNEYS } from "./duels";

describe("journeys", () => {
  it("every hero faces ten different opponents from the other army", () => {
    for (const hero of HEROES) {
      const duels = JOURNEYS[hero];
      expect(duels).toHaveLength(10);
      expect(duels.map((d) => d.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(new Set(duels.map((d) => d.opponent)).size).toBe(10);
      for (const d of duels) {
        expect(d.player).toBe(hero);
        expect(ARCHERS[d.opponent].army).not.toBe(ARCHERS[hero].army);
        expect(d.narration.startsWith("O King")).toBe(true);
        if (d.day !== undefined) expect(d.day).toBeGreaterThanOrEqual(1);
        if (d.day !== undefined) expect(d.day).toBeLessThanOrEqual(18);
      }
    }
  });

  it("every archer who is not a hero is somebody's opponent", () => {
    const faced = new Set(HEROES.flatMap((h) => JOURNEYS[h].map((d) => d.opponent)));
    for (const id of Object.keys(ARCHERS) as ArcherId[]) {
      if (!(HEROES as readonly string[]).includes(id)) expect(faced.has(id), id).toBe(true);
    }
  });

  it("both armies field more than ten archers", () => {
    const count = (army: string) => Object.values(ARCHERS).filter((a) => a.army === army).length;
    expect(count("pandava")).toBeGreaterThanOrEqual(10);
    expect(count("kaurava")).toBeGreaterThanOrEqual(10);
  });
});
