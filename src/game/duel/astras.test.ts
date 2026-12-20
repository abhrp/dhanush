import { describe, expect, it } from "vitest";
import { ASTRA, ASTRAS, astrasAt, clashPower, counters, kitState, opponentKit, powerOf, type AstraId } from "../data/astras";
import { difficultyFor } from "../data/difficulty";
import { createRng } from "../engine/rng";
import { AiArcher } from "./ai";
import { COMMON_RULES, KARNA_RULES } from "./rules";
import {
  ASTRA_FATIGUE,
  ASTRA_STEADY,
  aimError,
  canLoose,
  createInvocation,
  stepInvocation,
} from "./astras";
import { solveAim } from "./ballistics";
import { CHASM_HALF, CHASM_X, GROUND_Y, LOCAL, SPLIT_TRACK, START_X, TRACK, aimPointOf, shoulderOf } from "./layout";
import {
  DuelSim,
  MAX_SPEED,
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
    // (Onto the front rail, before his charioteer: it glances off, but the flames still reach him.)
    expect(evs.some((e) => e.type === "hit" && (e.zone === "chariot" || e.zone === "guard"))).toBe(true);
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

  it("Narayanastra: discs rain on one who holds his bow drawn", () => {
    const sim = new DuelSim();
    sim.fire("player", heartAngle(sim), MAX_SPEED, "narayana");
    runUntil(sim, burst);
    const evs: SimEvent[] = [];
    for (let t = 0; t < 4; t += STEP) {
      sim.fighters.enemy.draw = { angle: Math.PI + 0.2, power: 0.8 }; // he resists
      sim.step(STEP);
      evs.push(...sim.drain());
    }
    const discs = evs.filter((e) => e.type === "hit" && e.from === "narayana");
    expect(discs.length).toBeGreaterThanOrEqual(10);
    // The astra itself, plus at most 3 discs.
    expect(sim.fighters.player.score).toBeGreaterThanOrEqual(2);
    expect(sim.fighters.player.score).toBeLessThanOrEqual(4);
  });

  it("Narayanastra spares one who lays down his bow", () => {
    const sim = new DuelSim();
    sim.fire("player", heartAngle(sim), MAX_SPEED, "narayana");
    runUntil(sim, burst);
    const after = sim.fighters.player.score;
    runUntil(sim, () => false, 4); // he never draws
    expect(sim.fighters.player.score).toBe(after);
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

/** The angle that sends a full-power enemy arrow into the player's heart. */
function enemyHeartAngle(sim: DuelSim): number {
  const s = shoulderOf("enemy", sim.fighters.enemy.x);
  const h = aimPointOf("player", sim.fighters.player.x);
  return solveAim(s.x, s.y, h.x, h.y, MAX_SPEED, sim.air)!;
}

describe("counter-astras", () => {
  it("every counter pairing follows the epic", () => {
    expect(counters("varuna", "agneya")).toBe(true);
    expect(counters("vayavya", "varuna")).toBe(true);
    expect(counters("agneya", "vayavya")).toBe(true);
    expect(counters("prajna", "sammohana")).toBe(true);
    expect(counters("sauparna", "naga")).toBe(true);
    expect(counters("brahma", "brahma")).toBe(true);
    // Nothing answers the Narayanastra or the Aindrastra.
    for (const a of ASTRAS) {
      expect(counters(a.id, "narayana")).toBe(false);
      expect(counters(a.id, "aindra")).toBe(false);
    }
  });

  it("counter-only astras wait for the astra they answer", () => {
    const idle = kitState(6, {}, 0).find((k) => k.id === "sauparna")!;
    expect(idle.ready).toBe(false);
    expect(idle.reason).toBe("counter only");
    const threatened = kitState(6, {}, 0, "naga").find((k) => k.id === "sauparna")!;
    expect(threatened.ready).toBe(true);
    expect(threatened.answers).toBe(true);
  });

  it("a Brahmastra may answer a Brahmastra before 3 hits", () => {
    expect(kitState(10, {}, 0).find((k) => k.id === "brahma")!.ready).toBe(false);
    expect(kitState(10, {}, 0, "brahma").find((k) => k.id === "brahma")!.ready).toBe(true);
  });

  it.each([
    ["varuna", "agneya"],
    ["vayavya", "varuna"],
    ["agneya", "vayavya"],
    ["prajna", "sammohana"],
    ["sauparna", "naga"],
    ["brahma", "brahma"],
  ] as [AstraId, AstraId][])("%s loosed after it seeks out and destroys %s", (answer, astra) => {
    const sim = new DuelSim();
    sim.fire("enemy", enemyHeartAngle(sim), MAX_SPEED, astra);
    sim.step(0.25); // the counter goes a moment later, aimed at his heart, not at the astra
    sim.drain();
    sim.fire("player", heartAngle(sim), MAX_SPEED, answer);
    const evs = runUntil(sim, (e) => e.type === "countered");
    const c = evs.find((e) => e.type === "countered");
    expect(c).toMatchObject({ side: "player", by: answer, astra });
    expect(sim.arrows.some((a) => a.astra)).toBe(false);
    runUntil(sim, () => false, 3);
    expect(sim.fighters.player.score + sim.fighters.enemy.score).toBe(0);
    expect(sim.winner).toBeNull();
  });

});

describe("two astras meeting in the air", () => {
  const met = (e: SimEvent) => e.type === "astraClash" || e.type === "countered";
  const attacks = ASTRAS.filter((a) => !a.counterOnly).map((a) => a.id);

  it("any two destroy each other, and no one is struck; the Narayanastra flies on", () => {
    for (const mine of [...attacks, "anjalika" as const]) {
      for (const his of attacks) {
        const sim = new DuelSim();
        sim.fire("enemy", enemyHeartAngle(sim), MAX_SPEED, his);
        sim.fire("player", heartAngle(sim), MAX_SPEED, mine);
        const evs = runUntil(sim, () => false, 3);
        const pair = `${mine} and ${his}`;
        if (mine === "narayana" || his === "narayana") {
          expect(evs.some(met), pair).toBe(false);
          expect(evs.some(burst), pair).toBe(true);
          continue;
        }
        expect(evs.filter(met), pair).toHaveLength(1);
        expect(evs.some(burst), pair).toBe(false);
        expect(sim.fighters.player.score + sim.fighters.enemy.score, pair).toBe(0); // Aindrastra's shards perish with it
        expect(sim.winner, pair).toBeNull();
        if (!counters(mine, his) && !counters(his, mine)) expect(evs.find(met)).toMatchObject({ type: "astraClash", player: mine, enemy: his });
      }
    }
  });

  it("is as great as the mightier of the two", () => {
    expect(ASTRAS.map((a) => powerOf(a.id))).toEqual([1, 1, 1, 2, 2, 2, 2, 2, 3, 3]);
    expect(powerOf("anjalika")).toBe(3);
    expect(clashPower("agneya", "vayavya")).toBe(1);
    expect(clashPower("naga", "agneya")).toBe(2);
    expect(clashPower("naga", "brahma")).toBe(3);
  });

  /** How often the AI stops an astra the player invokes and looses at him, and what he stops it with. */
  function blocks(astra: AstraId, rules = COMMON_RULES, level = 10, n = 60): { rate: number; by: Set<AstraId> } {
    const d = difficultyFor(level);
    let stopped = 0;
    const by = new Set<AstraId>();
    for (let seed = 1; seed <= n; seed++) {
      const sim = new DuelSim(rules);
      const { attacks } = opponentKit(level, d.astras);
      const ai = new AiArcher(sim, "enemy", d, createRng(seed), { attacks, counters: [] });
      const { player } = sim.fighters;
      const mantra = ASTRA[astra].mantra;
      for (let t = 0; t < mantra; t += STEP) {
        player.invoking = { astra, progress: t / mantra };
        ai.update(STEP);
        sim.step(STEP);
      }
      player.invoking = null;
      Object.assign(player, { nock: 0, stun: 0, disarm: 0 });
      sim.arrows.length = 0; // only the astra matters here
      sim.drain();
      sim.fire("player", heartAngle(sim), MAX_SPEED, astra);
      for (let t = 0; t < 2; t += STEP) {
        ai.update(STEP);
        sim.step(STEP);
      }
      const clash = sim.drain().find((e) => e.type === "astraClash");
      if (clash?.type === "astraClash") {
        stopped++;
        by.add(clash.enemy);
      }
    }
    return { rate: stopped / n, by };
  }

  it("the AI sometimes spends an attack astra to stop a mighty one, never his Brahmastra", () => {
    for (const astra of ["naga", "aindra", "anjalika"] as const) {
      const { rate, by } = blocks(astra);
      expect(rate, astra).toBeGreaterThan(0.1);
      expect(rate, astra).toBeLessThan(0.5);
      expect(by.has("brahma")).toBe(false);
    }
  });

  it("but not for a lesser one, nor to stop the one thing that can fell Karna", () => {
    const plain = blocks("agneya").rate;
    expect(plain).toBeLessThan(0.1); // (one he was loosing anyway may still meet it)
    expect(blocks("brahma", KARNA_RULES).rate).toBeLessThan(0.1);
  });
});

describe("Brahmastra meets Brahmastra", () => {
  /** Both loose one at once; run until they meet. */
  function split(px = START_X.player, ex = START_X.enemy, horses = 4): { sim: DuelSim; evs: SimEvent[] } {
    const sim = new DuelSim();
    Object.assign(sim.fighters.player, { x: px, horses });
    Object.assign(sim.fighters.enemy, { x: ex, horses });
    sim.fire("enemy", enemyHeartAngle(sim), MAX_SPEED, "brahma");
    sim.fire("player", heartAngle(sim), MAX_SPEED, "brahma");
    const evs = runUntil(sim, (e) => e.type === "cataclysm");
    return { sim, evs };
  }

  it("splits the earth, once, and nobody is struck", () => {
    const { sim, evs } = split();
    expect(evs.filter((e) => e.type === "cataclysm")).toHaveLength(1);
    expect(evs.some((e) => e.type === "countered")).toBe(true);
    expect(sim.earthSplitAt).toBe(sim.time);
    runUntil(sim, () => false, 3);
    expect(sim.winner).toBeNull();
    expect(sim.fighters.player.score + sim.fighters.enemy.score).toBe(0);
  });

  it("throws both chariots back a few steps, wherever they stood and whatever their team", () => {
    for (const horses of [4, 2, 0]) {
      for (const [p, e] of [[START_X.player, START_X.enemy], [TRACK.player.max, TRACK.enemy.min]]) {
        const { sim } = split(p, e, horses);
        const { player, enemy } = sim.fighters;
        const at = [player.x, enemy.x];
        player.move = 1; // even urging the horses forward
        enemy.move = -1;
        let t = 0;
        let back = 0;
        for (; t < 1; t += STEP) {
          sim.step(STEP);
          back = Math.max(back, at[0] - player.x);
        }
        expect(back).toBeGreaterThan(50);
        expect(player.x).toBeLessThanOrEqual(SPLIT_TRACK.player.max);
        expect(enemy.x).toBeGreaterThanOrEqual(SPLIT_TRACK.enemy.min);
      }
    }
  });

  it("then both can drive, but neither past the chasm, for the rest of the duel", () => {
    const { sim } = split();
    const { player, enemy } = sim.fighters;
    const drive = (dir: number) => {
      for (let t = 0; t < 4; t += STEP) {
        player.move = dir;
        enemy.move = -dir;
        sim.step(STEP);
      }
    };
    drive(1);
    expect([player.x, enemy.x]).toEqual([SPLIT_TRACK.player.max, SPLIT_TRACK.enemy.min]);
    const gap = enemy.x - player.x - 2 * LOCAL.horses.x1;
    expect(gap).toBeGreaterThan(2 * CHASM_HALF); // the horses stop short of its edges
    drive(-1);
    expect([player.x, enemy.x]).toEqual([SPLIT_TRACK.player.min, SPLIT_TRACK.enemy.max]);
  });

  it("swallows arrows that fall there, and those already standing there", () => {
    const sim = new DuelSim();
    const drop = (x: number) => {
      sim.fire("player", -0.5, MAX_SPEED);
      Object.assign(sim.arrows[sim.arrows.length - 1], { x, y: GROUND_Y - 30, vx: 0, vy: 200 });
      sim.fighters.player.nock = 0;
      return runUntil(sim, () => false, 0.4);
    };
    const onGround = () => sim.stuck.filter((s) => s.on === "ground").length;
    drop(CHASM_X);
    drop(CHASM_X + 80);
    expect(onGround()).toBe(2);
    sim.fighters.player.nock = 0;
    sim.fire("enemy", enemyHeartAngle(sim), MAX_SPEED, "brahma");
    sim.fire("player", heartAngle(sim), MAX_SPEED, "brahma");
    runUntil(sim, (e) => e.type === "cataclysm");
    expect(onGround()).toBe(1);
    sim.fighters.player.nock = 0;
    expect(drop(CHASM_X).some((e) => e.type === "hit")).toBe(false);
    expect(sim.arrows).toHaveLength(0);
    expect(onGround()).toBe(1);
  });

  it("they can still shoot, and arrows still count", () => {
    const { sim } = split();
    runUntil(sim, () => false, 1);
    expect(sim.fire("player", heartAngle(sim), MAX_SPEED)).toBe(true);
    runUntil(sim, (e) => e.type === "score");
    expect(sim.fighters.player.score).toBe(1);
  });

  it("no other astras split it, even a counter meeting its mark", () => {
    const sim = new DuelSim();
    sim.fire("enemy", enemyHeartAngle(sim), MAX_SPEED, "agneya");
    sim.step(0.25);
    sim.fire("player", heartAngle(sim), MAX_SPEED, "varuna");
    const evs = runUntil(sim, (e) => e.type === "countered");
    expect(evs.some((e) => e.type === "countered")).toBe(true);
    expect(evs.some((e) => e.type === "cataclysm")).toBe(false);
    expect(sim.earthSplitAt).toBeNull();
  });

  it("the opponent of the last duel answers a Brahmastra with his own, so it happens in play", () => {
    let splits = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const d = difficultyFor(10);
      const rng = createRng(seed);
      const sim = new DuelSim(undefined, createWind(0, false, rng));
      const ai = new AiArcher(sim, "enemy", d, rng, opponentKit(10, d.astras));
      let loosed = false;
      for (let t = 0; t < 12 && !sim.winner && sim.earthSplitAt === null; t += STEP) {
        const me = sim.fighters.player;
        if (!loosed) me.invoking = { astra: "brahma", progress: Math.min(1, t / 1.5) };
        ai.update(STEP);
        if (!loosed && t > 1.6) {
          me.invoking = null;
          loosed = sim.fire("player", heartAngle(sim), MAX_SPEED, "brahma");
        }
        sim.step(STEP);
      }
      if (sim.earthSplitAt !== null) splits++;
    }
    expect(splits).toBeGreaterThanOrEqual(3);
  });
});

describe("the opponent's astras", () => {
  it("he has none before level 5, and never more than the difficulty allows", () => {
    for (let l = 1; l <= 4; l++) expect(opponentKit(l, difficultyFor(l).astras).attacks).toEqual([]);
    for (let l = 5; l <= 10; l++) {
      const kit = opponentKit(l, difficultyFor(l).astras);
      expect(kit.attacks.length).toBe(difficultyFor(l).astras);
      for (const id of kit.attacks) expect(ASTRA[id].unlock).toBeLessThanOrEqual(l);
      expect(kit.attacks).not.toContain("prajna");
    }
    expect(opponentKit(10, 4).attacks).toContain("brahma");
  });

  /** Run a whole duel with the AI against a passive player. */
  function aiDuel(level: number, seed: number, player?: (sim: DuelSim, t: number) => void) {
    const d = difficultyFor(level);
    const rng = createRng(seed);
    const sim = new DuelSim(undefined, createWind(0, false, rng));
    const ai = new AiArcher(sim, "enemy", d, rng, opponentKit(level, d.astras));
    const evs: SimEvent[] = [];
    const tells: AstraId[] = [];
    for (let t = 0; t < 40 && !sim.winner; t += STEP) {
      player?.(sim, t);
      ai.update(STEP);
      if (sim.fighters.enemy.invoking && tells.at(-1) !== sim.fighters.enemy.invoking.astra) tells.push(sim.fighters.enemy.invoking.astra);
      sim.step(STEP);
      evs.push(...sim.drain());
    }
    return { sim, evs, tells };
  }

  it("invokes astras with a visible tell before loosing them", () => {
    let loosed = 0;
    let told = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { evs, tells } = aiDuel(9, seed);
      loosed += evs.filter((e) => e.type === "shot" && e.side === "enemy" && e.astra).length;
      told += tells.length;
    }
    expect(loosed).toBeGreaterThan(0);
    expect(told).toBeGreaterThanOrEqual(loosed);
  });

  it("a hit while he invokes breaks his mantra", () => {
    const d = difficultyFor(9);
    const rng = createRng(3);
    const sim = new DuelSim(undefined, createWind(0, false, rng));
    const ai = new AiArcher(sim, "enemy", { ...d }, rng, { attacks: ["agneya"], counters: [] });
    // Run until he starts invoking.
    for (let t = 0; t < 30 && !sim.fighters.enemy.invoking; t += STEP) {
      ai.update(STEP);
      sim.step(STEP);
      sim.drain();
    }
    expect(sim.fighters.enemy.invoking).not.toBeNull();
    sim.fighters.enemy.recoil = 0.35; // as if struck
    ai.update(STEP);
    expect(sim.fighters.enemy.invoking).toBeNull();
    expect(sim.fighters.enemy.draw).toBeNull();
  });

  it("answers the player's astra with its counter", () => {
    let countered = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { evs } = aiDuel(10, seed, (sim, t) => {
        // The player invokes Agneyastra for a second, then looses it.
        if (t > 2 && t < 3.2) sim.fighters.player.invoking = { astra: "agneya", progress: (t - 2) / 1.2 };
        if (Math.abs(t - 3.2) < STEP / 2) {
          sim.fighters.player.invoking = null;
          sim.fire("player", heartAngle(sim), MAX_SPEED, "agneya");
        }
      });
      if (evs.some((e) => e.type === "countered" && e.side === "enemy")) countered++;
    }
    // At level 10 he answers 70% of the time; a counter can still miss.
    expect(countered).toBeGreaterThanOrEqual(2);
  });
});
