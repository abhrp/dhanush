import { describe, expect, it } from "vitest";
import { ASTRA, ASTRAS, astrasAt, counters, kitState, opponentKit, type AstraId } from "../data/astras";
import { difficultyFor } from "../data/difficulty";
import { HEROES } from "../data/archers";
import { JOURNEYS } from "../data/duels";
import { createRng } from "../engine/rng";
import { AiArcher } from "./ai";
import { solveAim } from "./ballistics";
import { aimPointOf, shoulderOf, type Side } from "./layout";
import { COMMON_RULES, KARNA_RULES, powerUnder, rulesFor } from "./rules";
import { DuelSim, MAX_SPEED, opponentOf, type SimEvent } from "./sim";

const STEP = 1 / 60;

/** Loose at the middle of the other's body, and run until it has landed (and its rain, if any, has fallen). */
function strike(sim: DuelSim, side: Side, astra?: AstraId, beside = false): SimEvent[] {
  const me = sim.fighters[side];
  const foe = sim.fighters[opponentOf(side)];
  Object.assign(me, { nock: 0, stun: 0, disarm: 0 });
  foe.draw = { angle: 0, power: 1 }; // (the Narayanastra spares one who isn't drawing)
  const from = shoulderOf(side, me.x);
  const to = aimPointOf(foe.side, foe.x);
  sim.fire(side, solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, sim.air)!, MAX_SPEED, astra);
  // Or let it fall on the back of his car.
  if (beside) Object.assign(sim.arrows.at(-1)!, { x: foe.x - foe.facing * 35, y: to.y, vx: 0, vy: 300 });
  const out: SimEvent[] = [];
  for (let t = 0; t < (astra === "narayana" ? 5 : 1.6); t += STEP) {
    if (astra === "narayana" && !sim.winner) foe.draw = { angle: 0, power: 1 };
    sim.step(STEP);
    out.push(...sim.drain());
  }
  return out;
}

const hits = (evs: SimEvent[]) => evs.filter((e) => e.type === "hit" && e.zone === "body");

describe("the rules of a duel", () => {
  it("are the common ones everywhere but in Arjuna's own duel with Karna", () => {
    const long = HEROES.flatMap((h) => JOURNEYS[h]).filter((d) => rulesFor(d) !== COMMON_RULES);
    expect(long.map((d) => [d.player, d.opponent, d.slot])).toEqual([["arjuna", "karna", 10]]);
    expect(rulesFor({ player: "karna", opponent: "arjuna" })).toBe(COMMON_RULES);
  });

  it("tell the player how long the Brahmastra waits", () => {
    expect(powerUnder(COMMON_RULES, ASTRA.brahma)).toBe(ASTRA.brahma.power);
    expect(powerUnder(KARNA_RULES, ASTRA.brahma)).toContain("after 15 of your arrows");
    expect(powerUnder(KARNA_RULES, ASTRA.agneya)).toBe(ASTRA.agneya.power);
  });
});

describe("Arjuna against Karna", () => {
  it("draws blood once in five strikes: the others break on the armour and leave no arrow", () => {
    const sim = new DuelSim(KARNA_RULES);
    for (let n = 1; n <= 10; n++) {
      const body = hits(strike(sim, "player"));
      expect(body).toHaveLength(1);
      expect(body[0], `strike ${n}`).toMatchObject(n % 5 ? { glance: true } : { zone: "body" });
      expect("glance" in body[0]).toBe(n % 5 !== 0);
      expect(sim.fighters.player.score).toBe(n);
    }
    expect(sim.stuck.filter((s) => s.on === "enemy" && s.zone === "body").length).toBeLessThanOrEqual(2);
  });

  it("Karna wins with 25 strikes", () => {
    const sim = new DuelSim(KARNA_RULES);
    sim.fighters.enemy.score = 23;
    strike(sim, "enemy");
    expect(sim.winner).toBeNull();
    strike(sim, "enemy");
    expect(sim.winner).toBe("enemy");
    expect(sim.felledBy).toBeNull();
    expect(sim.fighters.player.fallenAt).not.toBeNull();
  });

  it("no arrow fells Karna, and no lesser astra: the count stops at 24", () => {
    const sim = new DuelSim(KARNA_RULES);
    sim.fighters.player.score = 23;
    expect(strike(sim, "player").some((e) => e.type === "warded")).toBe(false);
    for (const astra of [undefined, "naga", "agneya", undefined] as const) {
      const evs = strike(sim, "player", astra);
      expect(evs.some((e) => e.type === "warded")).toBe(true);
      expect(hits(evs)[0]).toMatchObject({ glance: true });
    }
    expect(sim.fighters.player.score).toBe(24);
    expect(sim.winner).toBeNull();
  });

  it("the Brahmastra fells either of them, at any count", () => {
    for (const side of ["player", "enemy"] as const) {
      const sim = new DuelSim(KARNA_RULES);
      sim.fighters[side].score = 15;
      const evs = strike(sim, side, "brahma");
      expect(sim.winner).toBe(side);
      expect(sim.felledBy).toBe("brahma");
      expect(sim.fighters[side].score).toBe(15); // it was not the count that did it
      expect(evs.filter((e) => e.type === "won")).toHaveLength(1);
      expect(hits(evs).some((e) => "glance" in e)).toBe(false);
    }
  });

  it("an astra that strikes counts once, whatever its power", () => {
    for (const astra of ["agneya", "varuna", "vayavya", "sammohana", "naga", "aindra", "narayana"] as const) {
      const sim = new DuelSim(KARNA_RULES);
      strike(sim, "player", astra);
      expect(sim.fighters.player.score, astra).toBe(1);
    }
    // Landing beside him, its power still takes him.
    const sim = new DuelSim(KARNA_RULES);
    const evs = strike(sim, "player", "varuna", true);
    expect(hits(evs)).toHaveLength(0);
    expect(evs.some((e) => e.type === "astra" && e.struck)).toBe(true);
    expect(sim.fighters.player.score).toBe(1);
  });

  /** Loose a Brahmastra that comes down far from Karna. */
  function miss(sim: DuelSim): SimEvent[] {
    Object.assign(sim.fighters.player, { nock: 0, stun: 0, disarm: 0 });
    sim.fire("player", -Math.PI / 3, MAX_SPEED * 0.5, "brahma");
    const out: SimEvent[] = [];
    for (let t = 0; t < 4; t += STEP) {
      sim.step(STEP);
      out.push(...sim.drain());
    }
    return out;
  }

  it("a Brahmastra that misses comes back after 5 more strikes, though the count has stopped, as often as it is lost", () => {
    const sim = new DuelSim(KARNA_RULES);
    sim.fighters.player.score = 23;
    for (let round = 0; round < 2; round++) {
      expect(miss(sim).filter((e) => e.type === "brahmaLost")).toEqual([{ type: "brahmaLost", side: "player", strikes: 5 }]);
      strike(sim, "enemy"); // his strikes don't count toward it
      for (let n = 1; n <= 5; n++) {
        expect(sim.brahmaOwed).toBe(6 - n);
        expect(strike(sim, "player").some((e) => e.type === "brahmaBack"), `strike ${n}`).toBe(n === 5);
      }
      expect(sim.brahmaOwed).toBeNull();
    }
    strike(sim, "player", "brahma");
    expect(sim.felledBy).toBe("brahma");
    expect(sim.brahmaOwed).toBeNull();
  });

  it("so does one destroyed by a lesser astra; loosed early, no sooner than it would have opened", () => {
    const sim = new DuelSim(KARNA_RULES);
    sim.fighters.player.score = 4;
    for (const [side, astra] of [["enemy", "naga"], ["player", "brahma"]] as const) {
      const from = shoulderOf(side, sim.fighters[side].x);
      const to = aimPointOf(opponentOf(side), sim.fighters[opponentOf(side)].x);
      sim.fire(side, solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, sim.air)!, MAX_SPEED, astra);
    }
    for (let t = 0; t < 2; t += STEP) sim.step(STEP);
    const evs = sim.drain();
    expect(evs.some((e) => e.type === "astraClash")).toBe(true);
    expect(evs.find((e) => e.type === "brahmaLost")).toMatchObject({ strikes: 11 });
  });

  it("but not Karna's, nor one lost in any other duel", () => {
    const common = new DuelSim();
    expect(miss(common).some((e) => e.type === "brahmaLost")).toBe(false);
    const sim = new DuelSim(KARNA_RULES);
    sim.fire("enemy", -Math.PI / 2, MAX_SPEED * 0.4, "brahma");
    for (let t = 0; t < 4; t += STEP) sim.step(STEP);
    expect(sim.arrows).toHaveLength(0);
    expect(sim.brahmaOwed).toBeNull();
  });

  it("the Brahmastra waits for 15 strikes, or comes at once to answer another", () => {
    const brahma = (hits: number, threat: AstraId | null = null) =>
      kitState(10, {}, hits, threat, KARNA_RULES.brahmaAfter).find((k) => k.id === "brahma")!;
    expect(brahma(14)).toMatchObject({ ready: false, reason: "after 15 hits" });
    expect(brahma(15).ready).toBe(true);
    expect(brahma(0, "brahma")).toMatchObject({ ready: true, answers: true });
  });

  it("nor does Karna loose his before his own 15", () => {
    const d = difficultyFor(10);
    for (let seed = 1; seed <= 6; seed++) {
      const rng = createRng(seed);
      const sim = new DuelSim(KARNA_RULES);
      const ai = new AiArcher(sim, "enemy", d, rng, opponentKit(10, d.astras));
      for (let t = 0; t < 40 && !sim.winner; t += STEP) {
        ai.update(STEP);
        sim.step(STEP);
        if (sim.drain().some((e) => e.type === "shot" && e.side === "enemy" && e.astra === "brahma")) {
          expect(sim.fighters.enemy.score).toBeGreaterThanOrEqual(15);
        }
      }
    }
  });
});

describe("Karna, once the earth has split", () => {
  /** Two Brahmastras meet, and the dust settles. */
  function split(rules = KARNA_RULES): DuelSim {
    const sim = new DuelSim(rules);
    for (const side of ["enemy", "player"] as const) {
      const from = shoulderOf(side, sim.fighters[side].x);
      const to = aimPointOf(opponentOf(side), sim.fighters[opponentOf(side)].x);
      sim.fire(side, solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, sim.air)!, MAX_SPEED, "brahma");
    }
    for (let t = 0; t < 2; t += STEP) sim.step(STEP);
    expect(sim.earthSplitAt).not.toBeNull();
    expect(sim.brahmaOwed).toBeNull(); // spent on the split, not lost
    expect(sim.winner).toBeNull();
    sim.drain();
    return sim;
  }

  it("falls to any astra that takes him", () => {
    for (const astra of ["agneya", "varuna", "vayavya", "sammohana", "naga", "aindra", "narayana", "anjalika"] as const) {
      const sim = split();
      const evs = strike(sim, "player", astra);
      expect(sim.winner, astra).toBe("player");
      expect(sim.felledBy).toBe(astra);
      expect(evs.filter((e) => e.type === "won")).toHaveLength(1);
    }
    const sim = split();
    strike(sim, "player", "varuna", true); // beside him, within its power
    expect(sim.felledBy).toBe("varuna");
  });

  it("but still to no arrow, and Arjuna to no astra but the Brahmastra", () => {
    const sim = split();
    sim.fighters.player.score = 24;
    for (let i = 0; i < 4; i++) expect(strike(sim, "player").some((e) => e.type === "warded")).toBe(true);
    expect(sim.winner).toBeNull();
    strike(sim, "enemy", "naga");
    expect(sim.winner).toBeNull();
    expect(sim.fighters.enemy.score).toBe(1);
  });

  it("in other final duels the split makes no one mortal", () => {
    const sim = split(COMMON_RULES);
    strike(sim, "player", "varuna");
    expect(sim.winner).toBeNull();
  });

  it("the Anjalikastra takes the spent Brahmastra's place, once, and is in no other list", () => {
    const used = { brahma: 1 };
    const kit = kitState(10, used, 3, null, 15, "anjalika");
    expect(kit).toHaveLength(astrasAt(10).length);
    expect(kit.at(-1)).toEqual({ id: "anjalika", left: 1, ready: true, gift: true });
    expect(kitState(10, { ...used, anjalika: 1 }, 3, null, 15, "anjalika").at(-1)).toMatchObject({ id: "anjalika", ready: false, reason: "spent" });
    for (let l = 1; l <= 10; l++) expect(astrasAt(l).some((a) => a.id === "anjalika")).toBe(false);
    expect(opponentKit(10, 9).attacks).not.toContain("anjalika");
    expect(ASTRAS.some((a) => counters(a.id, "anjalika"))).toBe(false);
  });

  it("the Anjalikastra finds him though he dodges", () => {
    const d = difficultyFor(10);
    let felled = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const rng = createRng(seed);
      const sim = split();
      const ai = new AiArcher(sim, "enemy", d, rng, opponentKit(10, d.astras));
      for (let t = 0; t < 1 + rng() * 2; t += STEP) {
        ai.update(STEP);
        sim.step(STEP);
      }
      const { player, enemy } = sim.fighters;
      Object.assign(player, { nock: 0, stun: 0, disarm: 0 });
      const from = shoulderOf("player", player.x);
      const to = aimPointOf("enemy", enemy.x);
      expect(sim.fire("player", solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, sim.air)!, MAX_SPEED, "anjalika")).toBe(true);
      for (let t = 0; t < 2 && !sim.winner; t += STEP) {
        ai.update(STEP);
        sim.step(STEP);
      }
      if (sim.felledBy === "anjalika") felled++;
    }
    expect(felled).toBeGreaterThanOrEqual(34);
  });
});
