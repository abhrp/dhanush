import { describe, expect, it } from "vitest";
import { ASTRA, ASTRAS, astrasAt, kitState, type AstraId } from "../data/astras";
import { difficultyFor } from "../data/difficulty";
import { createRng } from "../engine/rng";
import { AiArcher } from "./ai";
import {
  ASTRA_FATIGUE,
  ASTRA_STEADY,
  aimError,
  canLoose,
  createInvocation,
  stepInvocation,
} from "./astras";
import { solveAim } from "./ballistics";
import { aimPointOf, shoulderOf } from "./layout";
import {
  DuelSim,
  MAX_SPEED,
  NARAYANA_DISARM,
  SAMMOHANA_TRANCE,
  VARUNA_SOAK,
  speedForPower,
  type SimEvent,
} from "./sim";
import { createSway, swayOffset, updateSway } from "./sway";
import { createWind } from "./wind";

const STEP = 1 / 60;

/** The exact angle that sends a full-power arrow from the player into point (x, y). */
function angleAt(sim: DuelSim, x: number, y: number, speed = MAX_SPEED): number {
  const s = shoulderOf("player", sim.fighters.player.x);
  return solveAim(s.x, s.y, x, y, speed, sim.air)!;
}

function heartAngle(sim: DuelSim): number {
  const h = aimPointOf("enemy", sim.fighters.enemy.x);
  return angleAt(sim, h.x, h.y);
}

/** Step until an event matches (or time runs out); returns all events seen. */
function runUntil(sim: DuelSim, done: (e: SimEvent) => boolean, seconds = 4): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let t = 0; t < seconds; t += STEP) {
    sim.step(STEP);
    const evs = sim.drain();
    seen.push(...evs);
    if (evs.some(done)) break;
  }
  return seen;
}

const burst = (e: SimEvent) => e.type === "astra" && e.phase === "burst";

describe("astra unlocks", () => {
  it("opens astras level by level, never all at once", () => {
    expect(astrasAt(1).map((a) => a.id)).toEqual(["agneya"]);
    expect(astrasAt(3).map((a) => a.id)).toEqual(["agneya", "varuna", "vayavya"]);
    for (let l = 1; l < 10; l++) {
      expect(astrasAt(l).length).toBeLessThan(ASTRAS.length);
      expect(astrasAt(l + 1).length).toBeGreaterThanOrEqual(astrasAt(l).length);
    }
    expect(astrasAt(10).length).toBe(ASTRAS.length);
  });

  it("Brahmastra: only in the last duel, once, after 3 hits", () => {
    for (let l = 1; l < 10; l++) expect(astrasAt(l).some((a) => a.id === "brahma")).toBe(false);
    const brahma = (used: Partial<Record<AstraId, number>>, hits: number) =>
      kitState(10, used, hits).find((k) => k.id === "brahma")!;
    expect(brahma({}, 2)).toMatchObject({ ready: false, reason: "after 3 hits" });
    expect(brahma({}, 3)).toMatchObject({ ready: true, left: 1 });
    expect(brahma({ brahma: 1 }, 4)).toMatchObject({ ready: false, left: 0 });
  });

  it("each astra has limited uses", () => {
    expect(kitState(1, { agneya: 1 }, 0)[0]).toMatchObject({ left: 1, ready: true });
    expect(kitState(1, { agneya: 2 }, 0)[0]).toMatchObject({ left: 0, ready: false });
  });
});

describe("invoking", () => {
  const def = ASTRA.agneya;

  it("gathers the mantra only at full draw with the aim true", () => {
    const inv = createInvocation("agneya");
    for (let t = 0; t < 2; t += STEP) stepInvocation(inv, def, STEP, 0.8, 0); // not fully drawn
    expect(inv.mantra).toBe(0);
    for (let t = 0; t < 2; t += STEP) stepInvocation(inv, def, STEP, 1, def.tolerance + 1); // just off
    expect(inv.mantra).toBe(0);
    let invoked = false;
    for (let t = 0; t < def.mantra + 0.05; t += STEP) invoked ||= stepInvocation(inv, def, STEP, 1, 0) === "invoked";
    expect(invoked).toBe(true);
    expect(canLoose(inv)).toBe(true);
  });

  it("drains when the aim strays, and the invocation lapses if not released", () => {
    const inv = createInvocation("agneya");
    for (let t = 0; t < def.mantra * 0.8; t += STEP) stepInvocation(inv, def, STEP, 1, 0);
    const gathered = inv.mantra;
    stepInvocation(inv, def, 0.1, 1, 50);
    expect(inv.mantra).toBeLessThan(gathered - 0.2);

    for (let t = 0; t < 2 && inv.window === 0; t += STEP) stepInvocation(inv, def, STEP, 1, 0);
    expect(inv.window).toBeGreaterThan(0);
    stepInvocation(inv, def, STEP, 1, 50); // invoked, but aimed off at the moment of release
    expect(canLoose(inv)).toBe(false);
    let lost = false;
    for (let t = 0; t < 1; t += STEP) lost ||= stepInvocation(inv, def, STEP, 1, 0) === "lost";
    expect(lost).toBe(true);
    expect(inv.mantra).toBeLessThan(def.mantra);
  });

  it("aimError is near zero for the exact shot and grows as the aim moves off", () => {
    const sim = new DuelSim();
    const a = heartAngle(sim);
    expect(aimError(sim, "player", a, MAX_SPEED).error).toBeLessThan(3);
    expect(aimError(sim, "player", a + 0.01, MAX_SPEED).error).toBeGreaterThan(4);
  });

  it("is hard but possible: a perfect hand holding against the sway", () => {
    // Upper bound on success: a bot that knows the exact angle every frame,
    // with sway (steadied, as when invoking) and fatigue, against a live AI.
    const rate = (id: AstraId, trials = 24) => {
      const def = ASTRA[id];
      let ok = 0;
      for (let seed = 1; seed <= trials; seed++) {
        const rng = createRng(seed * 7919);
        const diff = difficultyFor(Math.max(def.unlock, 1));
        const sim = new DuelSim(undefined, createWind(diff.wind, diff.gusting, rng));
        const ai = new AiArcher(sim, "enemy", diff, rng);
        for (let i = 0; i < 60; i++) {
          ai.update(STEP);
          sim.step(STEP);
        }
        const sway = createSway(rng() * Math.PI * 2);
        const inv = createInvocation(id);
        let drawn = 0;
        for (let t = 0; t < 3.5; t += STEP) {
          drawn = Math.min(1, drawn + STEP / 0.5);
          updateSway(sway, STEP, true, drawn, ASTRA_FATIGUE);
          const angle = heartAngle(sim) + ASTRA_STEADY * swayOffset(sway, drawn, t + seed);
          stepInvocation(inv, def, STEP, drawn, aimError(sim, "player", angle, speedForPower(drawn)).error);
          if (canLoose(inv)) {
            ok++;
            break;
          }
          ai.update(STEP);
          sim.step(STEP);
        }
      }
      return ok / trials;
    };
    for (const a of ASTRAS) {
      if (a.id === "brahma") continue;
      expect(rate(a.id), a.name).toBeGreaterThanOrEqual(0.75);
    }
    // Even a perfect hand fails the Brahmastra's mantra a good part of the time.
    const brahma = rate("brahma", 40);
    expect(brahma).toBeGreaterThan(0.3);
    expect(brahma).toBeLessThan(0.9);
  });
});

describe("astra powers", () => {
  it("Agneyastra: landing near him counts, and the flames stop him drawing", () => {
    const sim = new DuelSim();
    const ex = sim.fighters.enemy.x;
    // Plunging into the chariot just beside him (missing his body).
    sim.arrows.push({ id: 900, side: "player", x: ex - 10, y: 380, vx: 0, vy: 600, astra: "agneya", from: "agneya", divine: true });
    const evs = runUntil(sim, burst);
    expect(evs.find(burst)).toMatchObject({ astra: "agneya", struck: true });
    expect(evs.some((e) => e.type === "hit" && e.zone === "chariot")).toBe(true);
    expect(sim.fighters.player.score).toBe(1);
    expect(sim.canFire("enemy")).toBe(false);
  });

  it("an astra that lands far away does nothing", () => {
    const sim = new DuelSim();
    sim.fire("player", -0.05, 600, "agneya"); // falls short
    const evs = runUntil(sim, burst);
    expect(evs.find(burst)).toMatchObject({ struck: false });
    expect(sim.fighters.player.score).toBe(0);
    expect(sim.canFire("enemy")).toBe(true);
  });

  it("Varunastra: washes his arrows away and soaks his bowstring", () => {
    const sim = new DuelSim();
    const a = heartAngle(sim);
    sim.fighters.enemy.nock = 0;
    sim.fire("enemy", Math.PI + 0.9, 600); // a high lob still climbing when the deluge comes
    sim.fire("player", a, MAX_SPEED, "varuna");
    runUntil(sim, burst);
    expect(sim.arrows.filter((x) => x.side === "enemy")).toHaveLength(0);
    expect(sim.fighters.enemy.disarm).toBeGreaterThan(VARUNA_SOAK - 0.5);
  });

  it("Vayavyastra: hurls his chariot back, stuns him, and turns the wind", () => {
    const sim = new DuelSim();
    const x0 = sim.fighters.enemy.x;
    sim.fire("player", heartAngle(sim), MAX_SPEED, "vayavya");
    runUntil(sim, burst);
    expect(sim.fighters.enemy.stun).toBeGreaterThan(0);
    expect(sim.air.wind).toBeGreaterThan(200);
    for (let i = 0; i < 30; i++) sim.step(STEP);
    expect(sim.fighters.enemy.x).toBeGreaterThan(x0 + 40);
  });

  it("Sammohanastra: a trance in which he can't shoot or move", () => {
    const rng = createRng(3);
    const sim = new DuelSim();
    const ai = new AiArcher(sim, "enemy", difficultyFor(10), rng);
    sim.fire("player", heartAngle(sim), MAX_SPEED, "sammohana");
    runUntil(sim, burst);
    expect(sim.fighters.enemy.stun).toBeGreaterThan(SAMMOHANA_TRANCE - 0.5);
    const shots = sim.fighters.enemy.shots;
    const x = sim.fighters.enemy.x;
    for (let t = 0; t < SAMMOHANA_TRANCE - 0.5; t += STEP) {
      ai.update(STEP);
      sim.step(STEP);
    }
    expect(sim.fighters.enemy.shots).toBe(shots);
    expect(sim.fighters.enemy.x).toBeCloseTo(x, 0);
  });

  it("Nagastra: burns through arrows in its way and a direct hit counts twice", () => {
    const sim = new DuelSim();
    sim.fire("player", heartAngle(sim), MAX_SPEED, "naga");
    const naga = sim.arrows[0];
    // An enemy arrow meeting it head on.
    sim.arrows.push({ id: 999, side: "enemy", x: naga.x + 12, y: naga.y, vx: -naga.vx, vy: -naga.vy });
    const evs = runUntil(sim, burst);
    expect(evs.some((e) => e.type === "clash" && e.burn)).toBe(true);
    expect(evs.find(burst)).toMatchObject({ astra: "naga", struck: true });
    expect(sim.fighters.player.score).toBe(2);
  });

  it("Aindrastra: splits into seven divine arrows", () => {
    const sim = new DuelSim();
    sim.fire("player", heartAngle(sim), MAX_SPEED, "aindra");
    const evs = runUntil(sim, (e) => e.type === "astra" && e.phase === "split");
    expect(evs.some((e) => e.type === "astra" && e.phase === "split")).toBe(true);
    for (let i = 0; i < 2; i++) sim.step(STEP); // shards join after the step they're born
    expect(sim.arrows.filter((a) => a.side === "player" && a.divine)).toHaveLength(7);
    runUntil(sim, () => false, 3);
    // The main arrow plus at most 2 shards.
    expect(sim.fighters.player.score).toBeGreaterThanOrEqual(2);
    expect(sim.fighters.player.score).toBeLessThanOrEqual(3);
  });

  it("Narayanastra: discs rain on him while he lays down his bow", () => {
    const sim = new DuelSim();
    sim.fire("player", heartAngle(sim), MAX_SPEED, "narayana");
    runUntil(sim, burst);
    expect(sim.fighters.enemy.disarm).toBeGreaterThan(NARAYANA_DISARM - 0.5);
    const evs = runUntil(sim, () => false, 4);
    const discs = evs.filter((e) => e.type === "hit" && e.from === "narayana");
    expect(discs.length).toBeGreaterThanOrEqual(10);
    // The astra itself, plus at most 3 discs.
    expect(sim.fighters.player.score).toBeGreaterThanOrEqual(2);
    expect(sim.fighters.player.score).toBeLessThanOrEqual(4);
  });

  it("Brahmastra: ends the duel", () => {
    const sim = new DuelSim();
    sim.fighters.player.score = 3;
    sim.fire("player", heartAngle(sim), MAX_SPEED, "brahma");
    const evs = runUntil(sim, burst);
    expect(sim.winner).toBe("player");
    expect(evs.some((e) => e.type === "won")).toBe(true);
  });
});
