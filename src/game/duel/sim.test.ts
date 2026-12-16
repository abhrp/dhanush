import { describe, expect, it } from "vitest";
import { DIFFICULTY } from "../data/difficulty";
import { createRng } from "../engine/rng";
import { AiArcher } from "./ai";
import { aimAngle } from "./ballistics";
import { aimPointOf, shoulderOf, type Side } from "./layout";
import { DuelSim, GRAVITY, HITS_TO_WIN, NOCK_TIME, opponentOf } from "./sim";

const DT = 1 / 60;

function perfectAngle(side: Side, speed: number): number {
  const from = shoulderOf(side);
  const to = aimPointOf(opponentOf(side));
  const a = aimAngle(from.x, from.y, to.x, to.y, speed, GRAVITY);
  if (a === null) throw new Error("unreachable");
  return a;
}

function runUntilQuiet(sim: DuelSim, maxSeconds = 5): void {
  for (let t = 0; t < maxSeconds && sim.arrows.length > 0; t += DT) sim.step(DT);
}

describe("DuelSim", () => {
  it.each([680, 800, 950, 1100])("a perfectly aimed arrow at %i px/s hits the body", (speed) => {
    for (const side of ["player", "enemy"] as const) {
      const sim = new DuelSim();
      sim.fire(side, perfectAngle(side, speed), speed);
      runUntilQuiet(sim);
      expect(sim.fighters[side].score).toBe(1);
    }
  });

  it("first to five body hits wins, and later hits do not score", () => {
    const sim = new DuelSim();
    const angle = perfectAngle("player", 800);
    for (let i = 0; i < HITS_TO_WIN + 2; i++) {
      sim.fighters.player.nock = 0;
      sim.fire("player", angle, 800);
      runUntilQuiet(sim);
    }
    expect(sim.winner).toBe("player");
    expect(sim.fighters.player.score).toBe(HITS_TO_WIN);
    const events = sim.drain().map((e) => e.type);
    expect(events.filter((t) => t === "won")).toHaveLength(1);
  });

  it("enforces nock time between shots", () => {
    const sim = new DuelSim();
    expect(sim.fire("player", -0.5, 800)).toBe(true);
    expect(sim.fire("player", -0.5, 800)).toBe(false);
    for (let t = 0; t < NOCK_TIME + DT; t += DT) sim.step(DT);
    expect(sim.fire("player", -0.5, 800)).toBe(true);
  });

  it("an arrow fired straight up lands in the ground near its own side without scoring", () => {
    const sim = new DuelSim();
    sim.fire("player", -Math.PI / 2 + 0.05, 600);
    runUntilQuiet(sim);
    expect(sim.fighters.player.score).toBe(0);
    expect(sim.fighters.enemy.score).toBe(0);
    expect(sim.arrows).toHaveLength(0);
  });

  it("a low flat shot is stopped by the enemy chariot, not the archer", () => {
    const sim = new DuelSim();
    sim.fire("player", -0.08, 1000);
    runUntilQuiet(sim);
    const hit = sim.drain().find((e) => e.type === "hit");
    expect(hit).toMatchObject({ zone: "chariot" });
    expect(sim.fighters.player.score).toBe(0);
  });

  it("simultaneous hits resolve by arrival order", () => {
    const sim = new DuelSim(1);
    // Enemy shoots slightly faster so its arrow lands first.
    sim.fire("player", perfectAngle("player", 800), 800);
    sim.fire("enemy", perfectAngle("enemy", 1000), 1000);
    runUntilQuiet(sim);
    expect(sim.winner).toBe("enemy");
    expect(sim.fighters.player.score).toBe(0);
  });
});

describe("AI accuracy by slot", () => {
  function hitRate(slot: number, shots = 400): number {
    const rng = createRng(1234 + slot);
    let hits = 0;
    for (let i = 0; i < shots; i++) {
      const sim = new DuelSim(1000);
      const ai = new AiArcher(sim, "enemy", DIFFICULTY[slot - 1], rng);
      const { angle, speed } = ai.chooseShot();
      sim.fire("enemy", angle, speed);
      runUntilQuiet(sim);
      hits += sim.fighters.enemy.score;
    }
    return hits / shots;
  }

  it("slot 1 hits sometimes but not often", () => {
    const r = hitRate(1);
    expect(r).toBeGreaterThan(0.1);
    expect(r).toBeLessThan(0.45);
  });

  it("gets more accurate with each tier", () => {
    const rates = [1, 4, 7, 10].map((s) => hitRate(s));
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThan(rates[i - 1]);
    expect(rates[3]).toBeGreaterThan(0.6);
  });
});
