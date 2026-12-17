import { describe, expect, it } from "vitest";
import { bedLevels, wheelLevels } from "./ambience";

describe("the field's bed of sound", () => {
  it("rises and brightens with the wind, either way it blows", () => {
    const calm = bedLevels("noon", 0);
    const strong = bedLevels("noon", -280);
    expect(strong.wind).toBeGreaterThan(calm.wind * 3);
    expect(strong.windHz).toBeGreaterThan(calm.windHz);
    expect(bedLevels("noon", 280)).toEqual(strong);
    expect(bedLevels("noon", 5000).wind).toBe(bedLevels("noon", 300).wind);
  });

  it("has crickets only at night and rain only in a storm, the armies quieter under both", () => {
    expect(bedLevels("night", 0).insects).toBeGreaterThan(0);
    expect(bedLevels("dusk", 0).insects).toBe(0);
    expect(bedLevels("storm", 0).rain).toBeGreaterThan(0);
    expect(bedLevels("dawn", 0).rain).toBe(0);
    expect(bedLevels("night", 0).army).toBeLessThan(bedLevels("noon", 0).army);
    expect(bedLevels("storm", 0).army).toBeLessThan(bedLevels("noon", 0).army);
  });

  it("rumbles a chariot's wheels only while it moves, louder and deeper-to-fuller as it speeds up", () => {
    expect(wheelLevels(0).gain).toBe(0);
    const slow = wheelLevels(60);
    const fast = wheelLevels(-220);
    expect(fast.gain).toBeGreaterThan(slow.gain);
    expect(fast.hz).toBeGreaterThan(slow.hz);
    expect(wheelLevels(1000)).toEqual(wheelLevels(220));
  });
});
