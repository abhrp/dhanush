import { describe, expect, it } from "vitest";
import { ASTRA, kitState, opponentKit, type AstraId } from "../data/astras";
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
