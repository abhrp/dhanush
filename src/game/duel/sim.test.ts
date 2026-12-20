import { describe, expect, it } from "vitest";
import { DIFFICULTY } from "../data/difficulty";
import { createRng } from "../engine/rng";
import { AiArcher, INTERCEPT_DRAW_STEPS } from "./ai";
import { solveIntercept } from "./intercept";
import { integrate, solveAim, velocityFromAngle } from "./ballistics";
import { GROUND_Y, LOCAL, START_X, TRACK, aimPointOf, shoulderOf, type Side } from "./layout";
import { COMMON_RULES } from "./rules";
import {
  ARROW_LODGE, CHARIOT_MAX_SPEED, DRAG, DuelSim, GRAVITY, MISS_FADE, MISS_LINGER, NOCK_TIME,
  HORSE_GRACE, HORSE_LURCH, TEAM_DRIVE, TEAM_SIZE, closestApproach, driveChariot, dropTime, fellBounce, lodged, looseArrow, opponentOf, stuckFade,
  type SimEvent,
} from "./sim";
import { createWind, type Wind } from "./wind";

const DT = 1 / 60;

const steady = (push: number): Wind => ({ at: () => push, peak: Math.abs(push) });

function perfectAngle(side: Side, speed: number, sim = new DuelSim()): number {
  const from = shoulderOf(side, START_X[side]);
  const to = aimPointOf(opponentOf(side), START_X[opponentOf(side)]);
  const a = solveAim(from.x, from.y, to.x, to.y, speed, sim.air);
  if (a === null) throw new Error("unreachable");
  return a;
}

function runUntilQuiet(sim: DuelSim, maxSeconds = 5): void {
  for (let t = 0; t < maxSeconds && sim.arrows.length > 0; t += DT) sim.step(DT);
}

/** An angle at `speed` whose arrow, from the player at the start, first strikes `zone` on the enemy (searched). */
function angleInto(zone: string, speed = 700): number {
  for (let a = -1.2; a < 0.2; a += 0.002) {
    const sim = new DuelSim();
    sim.fire("player", a, speed);
    runUntilQuiet(sim);
    const hit = sim.drain().find((e) => e.type === "hit");
    if (hit?.type === "hit" && hit.zone === zone) return a;
  }
  throw new Error(`no angle into ${zone}`);
}

/** Loose one arrow from the player into the middle of the enemy's team; returns the events of its flight. */
function shootHorses(sim: DuelSim): SimEvent[] {
  const me = sim.fighters.player;
  const foe = sim.fighters.enemy;
  const from = shoulderOf("player", me.x);
  const mid = (LOCAL.horses.x0 + LOCAL.horses.x1) / 2;
  const a = solveAim(from.x, from.y, foe.x + foe.facing * mid, GROUND_Y - 40, 900, sim.air);
  if (a === null) throw new Error("unreachable");
  me.nock = 0;
  sim.fire("player", a, 900);
  runUntilQuiet(sim);
  return sim.drain();
}

describe("the team (I4)", () => {
  it("the first HORSE_GRACE arrows wound; each after kills a horse, down to none; then nothing changes", () => {
    const sim = new DuelSim();
    const foe = sim.fighters.enemy;
    const lefts: number[] = [];
    for (let i = 1; i <= HORSE_GRACE + TEAM_SIZE + 1; i++) {
      const events = shootHorses(sim);
      const hits = events.filter((e) => e.type === "hit");
      const horse = events.filter((e) => e.type === "horse");
      if (i > HORSE_GRACE + TEAM_SIZE) {
        // With none left, nothing stands there: the arrow flies on.
        expect(hits.some((e) => e.type === "hit" && e.zone === "horses")).toBe(false);
        expect(horse).toHaveLength(0);
      } else {
        expect(hits.map((e) => e.type === "hit" && e.zone)).toEqual(["horses"]);
        expect(horse).toHaveLength(1);
        const e = horse[0] as Extract<SimEvent, { type: "horse" }>;
        expect(e.side).toBe("enemy");
        expect(e.killed).toBe(i > HORSE_GRACE);
        lefts.push(e.left);
      }
    }
    expect(lefts).toEqual([4, 4, 4, 4, 3, 2, 1, 0]);
    expect(foe.horses).toBe(0);
    expect(foe.score).toBe(0);
    expect(sim.fighters.player.score).toBe(0);
  });

  it("an arrow in the car or the wheel is never a horse hit", () => {
    const sim = new DuelSim();
    sim.fire("player", angleInto("chariot"), 700); // a lob over the team into the car
    runUntilQuiet(sim);
    const events = sim.drain();
    expect(events.some((e) => e.type === "hit" && e.zone === "chariot")).toBe(true);
    expect(events.some((e) => e.type === "horse")).toBe(false);
    expect(sim.fighters.enemy.horseHits).toBe(0);
  });

  it("a stranded chariot does not drive, but a shove still carries it and it stops", () => {
    const sim = new DuelSim();
    const f = sim.fighters.player;
    f.horses = 0;
    const x0 = f.x;
    f.move = 1;
    for (let t = 0; t < 1; t += DT) driveChariot(f, DT);
    expect(f.x).toBe(x0);
    f.move = 0;
    f.vx = -200; // a gale
    for (let t = 0; t < 1; t += DT) driveChariot(f, DT);
    expect(f.x).toBeLessThan(x0);
    expect(f.vx).toBe(0);
  });

  it("fewer horses pull slower and stop sooner; the stopping estimate the AI uses matches (I5)", () => {
    let lastMax = Infinity;
    for (let n = TEAM_SIZE; n >= 1; n--) {
      const sim = new DuelSim();
      const f = sim.fighters.player;
      f.horses = n;
      f.x = (TRACK.player.min + TRACK.player.max) / 2 - 150;
      f.move = 1;
      for (let t = 0; t < 0.6; t += DT) driveChariot(f, DT);
      expect(f.vx).toBeCloseTo(TEAM_DRIVE[n].max, 5);
      expect(f.vx).toBeLessThan(lastMax);
      lastMax = f.vx;
      // Released at top speed: it coasts v²/2·drag (as intercept.ts estimates), within a step's travel.
      f.move = 0;
      const x0 = f.x;
      for (let t = 0; t < 1 && f.vx !== 0; t += DT) driveChariot(f, DT);
      const est = TEAM_DRIVE[n].max ** 2 / (2 * TEAM_DRIVE[n].drag);
      expect(Math.abs(f.x - x0 - est)).toBeLessThan(TEAM_DRIVE[n].max * DT);
    }
  });

  it("a horse falling jolts the chariot, and it can't then go faster than the smaller team pulls", () => {
    const sim = new DuelSim();
    const foe = sim.fighters.enemy;
    foe.horseHits = HORSE_GRACE;
    foe.x = (TRACK.enemy.min + TRACK.enemy.max) / 2;
    foe.vx = foe.facing * 200; // galloping at the full team's top speed
    foe.move = foe.facing;
    const me = sim.fighters.player;
    const from = shoulderOf("player", me.x);
    // Lead the moving team: aim where it will be (a few tries converge).
    let tx = foe.x + foe.facing * 114;
    for (let k = 0; k < 4; k++) {
      const a = solveAim(from.x, from.y, tx, GROUND_Y - 40, 900, sim.air)!;
      const probe = new DuelSim();
      Object.assign(probe.fighters.enemy, { x: foe.x, vx: foe.vx, move: foe.move, horseHits: foe.horseHits });
      probe.fire("player", a, 900);
      for (let t = 0; t < 3 && probe.arrows.length; t += DT) probe.step(DT);
      tx = foe.x + foe.facing * 114 + (probe.fighters.enemy.x - foe.x);
    }
    sim.fire("player", solveAim(from.x, from.y, tx, GROUND_Y - 40, 900, sim.air)!, 900);
    let fell: number | null = null;
    for (let t = 0; t < 3 && fell === null; t += DT) {
      sim.step(DT);
      if (sim.drain().some((e) => e.type === "horse" && e.killed)) fell = Math.abs(foe.vx);
    }
    expect(fell).not.toBeNull();
    expect(fell!).toBeLessThanOrEqual(200 * HORSE_LURCH + 1);
    for (let t = 0; t < 1; t += DT) sim.step(DT);
    expect(Math.abs(foe.vx)).toBeLessThanOrEqual(TEAM_DRIVE[3].max + 1e-9);
  });

  it("every chariot starts with its full team", () => {
    const sim = new DuelSim();
    for (const f of Object.values(sim.fighters)) expect([f.horses, f.horseHits]).toEqual([TEAM_SIZE, 0]);
  });
});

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
    for (let i = 0; i < COMMON_RULES.hitsToWin + 2; i++) {
      sim.fighters.player.nock = 0;
      sim.fire("player", angle, 800);
      runUntilQuiet(sim);
    }
    expect(sim.winner).toBe("player");
    expect(sim.fighters.player.score).toBe(COMMON_RULES.hitsToWin);
    const events = sim.drain().map((e) => e.type);
    expect(events.filter((t) => t === "won")).toHaveLength(1);
  });

  it("the loser is marked fallen when the deciding hit lands, the winner is not", () => {
    const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1 });
    sim.fire("player", perfectAngle("player", 900), 900);
    runUntilQuiet(sim);
    expect(sim.fighters.enemy.fallenAt).not.toBeNull();
    expect(sim.fighters.player.fallenAt).toBeNull();
  });

  it("records where arrows lodge: body wounds, chariot, ground", () => {
    const sim = new DuelSim();
    const lodged: string[] = [];
    const shoot = (angle: number, speed: number) => {
      sim.fighters.player.nock = 0;
      sim.fire("player", angle, speed);
      runUntilQuiet(sim);
      lodged.push(sim.stuck[sim.stuck.length - 1].zone); // read as it lands: misses fade (below)
    };
    shoot(perfectAngle("player", 900), 900);
    shoot(-0.08, 1000); // low and flat: into the team
    shoot(angleInto("chariot"), 700); // a lob over the team: into the car
    shoot(-1.3, 500); // straight up: back into the ground
    expect(lodged).toEqual(["body", "horses", "chariot", "ground"]);
    expect(sim.stuck[0].on).toBe("enemy");
  });

  it("arrows that miss linger, fade and are gone", () => {
    const sim = new DuelSim();
    sim.fire("player", angleInto("chariot"), 700); // into the car
    runUntilQuiet(sim);
    const miss = sim.stuck.find((s) => s.zone === "chariot")!;
    expect(stuckFade(miss, miss.at + MISS_LINGER * 0.9)).toBe(1);
    expect(stuckFade(miss, miss.at + MISS_LINGER + MISS_FADE / 2)).toBeCloseTo(0.5);
    for (let t = 0; t < MISS_LINGER + MISS_FADE + 0.1; t += DT) sim.step(DT);
    expect(sim.stuck).toHaveLength(0);
  });

  it("an arrow in an archer works loose, falls behind the car, lies there and fades; the wound stays", () => {
    const sim = new DuelSim();
    sim.fire("player", perfectAngle("player", 900), 900);
    runUntilQuiet(sim);
    const wound = sim.stuck.find((s) => s.zone === "body")!;
    const enemy = sim.fighters.enemy;
    expect(lodged(wound, enemy, wound.at + ARROW_LODGE * 0.9)).toBe(true);
    expect(lodged(wound, enemy, wound.at + ARROW_LODGE * 1.1)).toBe(false);
    // Falling: from where it was lodged, down and toward the back of the car.
    const mid = looseArrow(wound, enemy, wound.at + ARROW_LODGE + dropTime(wound) * 0.9)!;
    expect(mid.y).toBeGreaterThan(wound.y);
    expect((mid.x - enemy.x) * enemy.facing).toBeLessThan(wound.dx * enemy.facing);
    // Landed: a ground arrow behind the wheel, lying flat, in the shooter's colours.
    for (let t = 0; t < ARROW_LODGE + dropTime(wound) + 0.05; t += DT) sim.step(DT);
    expect(wound.dropped).toBe(true);
    expect(looseArrow(wound, enemy, sim.time)).toBeNull();
    const fell = sim.stuck.find((s) => s.fell)!;
    expect(fell.on).toBe("ground");
    expect(fell.by).toBe("player");
    expect(fell.y).toBeGreaterThanOrEqual(GROUND_Y);
    expect((fell.dx - enemy.x) * enemy.facing).toBeLessThan(LOCAL.wheel.x - LOCAL.wheel.r);
    expect(Math.abs(Math.sin(fell.angle))).toBeLessThan(0.1);
    expect(fellBounce(fell, fell.at + 0.1)).toBeGreaterThan(0);
    // It fades like a miss; the wound record stays (it still bleeds).
    for (let t = 0; t < MISS_LINGER + MISS_FADE + 0.1; t += DT) sim.step(DT);
    expect(sim.stuck.some((s) => s.fell)).toBe(false);
    expect(sim.stuck).toContain(wound);
  });

  it("the arrow that decides the duel stays in the archer it felled", () => {
    const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1 });
    sim.fire("player", perfectAngle("player", 900), 900);
    runUntilQuiet(sim);
    for (let t = 0; t < 3; t += DT) sim.step(DT);
    const last = sim.stuck.find((s) => s.zone === "body")!;
    expect(lodged(last, sim.fighters.enemy, sim.time)).toBe(true);
    expect(last.dropped).toBeFalsy();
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

  it("a low flat shot is stopped by the enemy's team, not the archer", () => {
    const sim = new DuelSim();
    sim.fire("player", -0.08, 1000);
    runUntilQuiet(sim);
    const hit = sim.drain().find((e) => e.type === "hit");
    expect(hit).toMatchObject({ zone: "horses" });
    expect(sim.fighters.player.score).toBe(0);
  });

  it("simultaneous hits resolve by arrival order", () => {
    const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1 });
    // Enemy shoots slightly faster so its arrow lands first.
    sim.fire("player", perfectAngle("player", 800), 800);
    sim.fire("enemy", perfectAngle("enemy", 1000), 1000);
    runUntilQuiet(sim);
    expect(sim.winner).toBe("enemy");
    expect(sim.fighters.player.score).toBe(0);
  });
});

describe("air: drag and wind", () => {
  const still = { gravity: GRAVITY, drag: DRAG, wind: 0 };

  it("drag slows an arrow in flight", () => {
    const p = { x: 0, y: 0, ...velocityFromAngle(-0.3, 1000) };
    const vx0 = p.vx;
    for (let i = 0; i < 40; i++) integrate(p, DT, still);
    expect(p.vx).toBeLessThan(vx0 * 0.97);
  });

  it("a strong headwind is out of reach for a weak draw but not a full one", () => {
    const sim = new DuelSim(COMMON_RULES, steady(-250));
    const from = shoulderOf("player", START_X.player);
    const to = aimPointOf("enemy", START_X.enemy);
    expect(solveAim(from.x, from.y, to.x, to.y, 650, sim.air)).toBeNull();
    expect(solveAim(from.x, from.y, to.x, to.y, 1100, sim.air)).not.toBeNull();
  });

  it("a tailwind carries the same shot further than a headwind", () => {
    const land = (wind: number) => {
      const p = { x: 0, y: 0, ...velocityFromAngle(-0.5, 800) };
      while (p.y <= 0 || p.vy < 0) integrate(p, DT, { ...still, wind });
      return p.x;
    };
    expect(land(140) - land(-140)).toBeGreaterThan(80);
  });

  it.each([-250, -90, 0, 90, 250])("solveAim still hits the body with wind %i", (push) => {
    for (const speed of [900, 1000, 1100]) {
      const sim = new DuelSim(COMMON_RULES, steady(push));
      sim.fire("player", perfectAngle("player", speed, sim), speed);
      runUntilQuiet(sim);
      expect(sim.fighters.player.score).toBe(1);
    }
  });

  it("a lobbed shot that ignores a strong headwind falls short of the body", () => {
    const sim = new DuelSim(COMMON_RULES, steady(-250));
    sim.fire("player", perfectAngle("player", 750), 750); // solved for calm air
    runUntilQuiet(sim);
    expect(sim.fighters.player.score).toBe(0);
  });

  it("gusting wind varies over time but keeps its direction", () => {
    const wind = createWind(140, true, createRng(3));
    const samples = Array.from({ length: 200 }, (_, i) => wind.at(i * 0.25));
    const signs = new Set(samples.map(Math.sign));
    expect(signs.size).toBe(1);
    expect(Math.max(...samples.map(Math.abs)) - Math.min(...samples.map(Math.abs))).toBeGreaterThan(60);
  });

  it("the AI intercepts under strong wind too", () => {
    let met = 0;
    for (const push of [-250, 250]) {
      for (const speed of [800, 1000]) {
        const sim = new DuelSim(COMMON_RULES, steady(push));
        sim.fire("player", perfectAngle("player", speed, sim), speed);
        const shot = solveIntercept(sim, "enemy", sim.arrows[0], INTERCEPT_DRAW_STEPS);
        if (!shot) continue;
        for (let i = 0; i < INTERCEPT_DRAW_STEPS; i++) sim.step(DT);
        sim.fire("enemy", shot.angle, shot.speed);
        runUntilQuiet(sim);
        if (sim.drain().some((e) => e.type === "clash")) met++;
      }
    }
    expect(met).toBe(4);
  });
});

describe("arrows cutting arrows", () => {
  it("closestApproach finds two points crossing paths", () => {
    // a moves right, b moves left along y=0: 20 apart, closing 20 per step, within 2 at t = 0.9.
    expect(closestApproach({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 10, y: 0 }, 2)).toBeCloseTo(0.9);
    expect(closestApproach({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 50 }, { x: 10, y: 50 }, 2)).toBeNull();
  });

  it("mirror-image shots meet in the middle and destroy each other", () => {
    const sim = new DuelSim();
    sim.fire("player", perfectAngle("player", 900), 900);
    sim.fire("enemy", perfectAngle("enemy", 900), 900);
    runUntilQuiet(sim);
    const events = sim.drain();
    expect(events.some((e) => e.type === "clash")).toBe(true);
    expect(events.some((e) => e.type === "hit")).toBe(false);
    expect(sim.fighters.player.score + sim.fighters.enemy.score).toBe(0);
  });

  it("arrows from the same side never clash", () => {
    const sim = new DuelSim();
    sim.fire("player", perfectAngle("player", 900), 900);
    sim.fighters.player.nock = 0;
    sim.fire("player", perfectAngle("player", 900), 900);
    runUntilQuiet(sim);
    expect(sim.drain().some((e) => e.type === "clash")).toBe(false);
  });

  it("solveIntercept produces a shot that meets the incoming arrow", () => {
    let met = 0;
    for (const speed of [700, 800, 900, 1000, 1100]) {
      const sim = new DuelSim();
      sim.fire("player", perfectAngle("player", speed), speed);
      const shot = solveIntercept(sim, "enemy", sim.arrows[0], INTERCEPT_DRAW_STEPS);
      expect(shot).not.toBeNull();
      for (let i = 0; i < INTERCEPT_DRAW_STEPS; i++) sim.step(DT);
      sim.fire("enemy", shot!.angle, shot!.speed);
      runUntilQuiet(sim);
      if (sim.drain().some((e) => e.type === "clash")) met++;
    }
    expect(met).toBe(5);
  });

  it("an AI that always intercepts stops most perfect shots, even while driving", () => {
    let hits = 0;
    for (let i = 0; i < 30; i++) {
      const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1000 });
      const rng = createRng(100 + i);
      const ai = new AiArcher(sim, "enemy", { ...DIFFICULTY[0], interceptChance: 1, dodge: 0, shotInterval: 99 }, rng);
      sim.fighters.enemy.vx = (rng() - 0.5) * 2 * CHARIOT_MAX_SPEED;
      const speed = 750 + rng() * 300;
      sim.fire("player", perfectAngle("player", speed), speed);
      for (let t = 0; t < 3 && sim.arrows.length; t += DT) {
        ai.update(DT);
        sim.step(DT);
      }
      hits += sim.fighters.player.score;
    }
    expect(hits).toBeLessThan(5);
  });
});

describe("chariot movement", () => {
  it("accelerates to top speed and stops at the end of its track", () => {
    const sim = new DuelSim();
    const p = sim.fighters.player;
    p.move = 1;
    for (let t = 0; t < 0.5; t += DT) sim.step(DT);
    expect(p.vx).toBeCloseTo(CHARIOT_MAX_SPEED);
    for (let t = 0; t < 3; t += DT) sim.step(DT);
    expect(p.x).toBe(TRACK.player.max);
    expect(p.vx).toBe(0);
    p.move = -1;
    for (let t = 0; t < 5; t += DT) sim.step(DT);
    expect(p.x).toBe(TRACK.player.min);
  });

  it("brakes to a stop when the reins are released", () => {
    const sim = new DuelSim();
    const p = sim.fighters.player;
    p.move = 1;
    for (let t = 0; t < 0.3; t += DT) sim.step(DT);
    p.move = 0;
    for (let t = 0; t < 0.5; t += DT) sim.step(DT);
    expect(p.vx).toBe(0);
  });

  it("an enemy that drives away makes a perfect shot miss", () => {
    const sim = new DuelSim();
    sim.fire("player", perfectAngle("player", 900), 900);
    sim.fighters.enemy.move = 1; // drive back, away from the arrow
    runUntilQuiet(sim);
    expect(sim.fighters.player.score).toBe(0);
  });
});

describe("AI behaviour", () => {
  it("a dodging AI avoids most perfect shots; a non-dodging one avoids none", () => {
    const trial = (dodge: number) => {
      let hits = 0;
      for (let i = 0; i < 30; i++) {
        const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1000 });
        const ai = new AiArcher(sim, "enemy", { ...DIFFICULTY[0], dodge, shotInterval: 99 }, createRng(i));
        sim.fire("player", perfectAngle("player", 900), 900);
        for (let t = 0; t < 3 && sim.arrows.length; t += DT) {
          ai.update(DT);
          sim.step(DT);
        }
        hits += sim.fighters.player.score;
      }
      return hits;
    };
    expect(trial(1)).toBeLessThan(8);
    expect(trial(0)).toBeGreaterThan(20); // wandering alone sometimes saves it
  });

  it("fewer horses make the AI's dodges fail more often; stranded it cannot dodge (I5)", () => {
    const hitsWith = (horses: number) => {
      let hits = 0;
      for (let i = 0; i < 30; i++) {
        const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1000 });
        sim.fighters.enemy.horses = horses;
        const ai = new AiArcher(sim, "enemy", { ...DIFFICULTY[0], dodge: 1, interceptChance: 0, shotInterval: 99 }, createRng(i));
        sim.fire("player", perfectAngle("player", 900), 900);
        for (let t = 0; t < 3 && sim.arrows.length; t += DT) {
          ai.update(DT);
          sim.step(DT);
        }
        hits += sim.fighters.player.score;
      }
      return hits;
    };
    const [four, one, none] = [hitsWith(4), hitsWith(1), hitsWith(0)];
    expect(four).toBeLessThan(8);
    expect(one).toBeGreaterThanOrEqual(four);
    expect(none).toBe(30);
  });

  it("a leading AI hits a moving target more often than a non-leading one", () => {
    const rate = (leads: boolean) => {
      const rng = createRng(5);
      let hits = 0;
      for (let i = 0; i < 300; i++) {
        const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1000 });
        const p = sim.fighters.player;
        p.x = TRACK.player.min + 40;
        p.vx = CHARIOT_MAX_SPEED;
        p.move = 1;
        const ai = new AiArcher(sim, "enemy", { ...DIFFICULTY[9], leads }, rng);
        const { angle, speed } = ai.chooseShot();
        // the AI draws for a moment before releasing
        for (let t = 0; t < 0.55; t += DT) sim.step(DT);
        sim.fire("enemy", angle, speed);
        runUntilQuiet(sim);
        hits += sim.fighters.enemy.score;
      }
      return hits / 300;
    };
    expect(rate(true)).toBeGreaterThan(rate(false) + 0.2);
  });
});

describe("AI accuracy by slot", () => {
  function hitRate(slot: number, shots = 400): number {
    const rng = createRng(1234 + slot);
    let hits = 0;
    for (let i = 0; i < shots; i++) {
      const sim = new DuelSim({ ...COMMON_RULES, hitsToWin: 1000 });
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

describe("the charioteer's guard", () => {
  it("an arrow landing on the front rail glances off: no score, nothing lodged", () => {
    const sim = new DuelSim();
    const ex = sim.fighters.enemy.x;
    // Falling onto the enemy's front rail, where his charioteer sits (local x +26 faces the player).
    sim.arrows.push({ id: 901, side: "player", x: ex - 26, y: GROUND_Y - 140, vx: 0, vy: 500 });
    const events: SimEvent[] = [];
    for (let i = 0; i < 120 && !events.some((e) => e.type === "hit"); i++) {
      sim.step(1 / 60);
      events.push(...sim.drain());
    }
    expect(events.find((e) => e.type === "hit")).toMatchObject({ zone: "guard" });
    expect(sim.stuck).toHaveLength(0);
    expect(sim.fighters.player.score).toBe(0);
  });
});
