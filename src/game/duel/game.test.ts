import { describe, expect, it } from "vitest";
import type { KitEntry } from "../data/astras";
import { FIRST_DUEL, JOURNEYS } from "../data/duels";
import { Input } from "../engine/input";
import type { GameContext } from "../engine/types";
import { createDuelGame, endSlowMo, type BloodLevel, type DuelEvent } from "./game";
import { solveAim } from "./ballistics";
import { START_X, STAGE_H, STAGE_W, aimPointOf, shoulderOf } from "./layout";
import { CALM_FLASH } from "./render/astras";
import type { SoundName } from "./sfx";
import { MAX_SPEED } from "./sim";

describe("duel sounds", () => {
  it("after the death call only the conch and the horses sound, through the slow-motion ending", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const played: SoundName[] = [];
      const events: DuelEvent[] = [];
      const game = createDuelGame({
        duel: FIRST_DUEL,
        slot: 10, // a quick, busy duel: arrows are still flying when it ends
        seed,
        sound: { play: (name) => played.push(name) },
      });
      const ctx: GameContext<DuelEvent> = {
        width: STAGE_W,
        height: STAGE_H,
        input: new Input(() => ({ x: 0, y: 0 })),
        emit: (e) => events.push(e),
      };
      game.reset(ctx);
      // The player looses arrows as fast as the bow allows (hold through the
      // reload and a full draw), alternating flat shots with high lobs, so
      // some are always in the air when the duel ends.
      const p = ctx.input.pointer;
      for (let i = 0; i < 60 * 120 && !events.some((e) => e.type === "end"); i++) {
        const k = i % 68;
        const lob = Math.floor(i / 68) % 2 === 1;
        p.down = k < 66;
        p.x = k === 0 ? 400 : lob ? 330 : 270;
        p.y = k === 0 ? 300 : lob ? 375 : 330;
        game.update(1 / 60, ctx);
      }

      expect(events.at(-1)).toMatchObject({ type: "end" });
      const death = played.findIndex((n) => n === "defeat" || n === "victory");
      expect(death).toBeGreaterThan(-1);
      // Only the winner's conch, then the fallen archer's horses.
      expect(played.slice(death + 1)).toEqual([played[death] === "victory" ? "conch" : "conchFar", "neigh"]);
      expect(played).toContain("draw");
      expect(played).toContain("shoot");
      expect(played).toContain("hitBody");
      expect(played).toContain("grunt");
      // The opening: both armies' conches, then a horse.
      const opening = played.filter((n) => n === "conch" || n === "conchFar" || n === "neigh").slice(0, 3);
      expect(opening).toEqual(["conch", "conchFar", "neigh"]);
    }
  });

  it("flicking the bow without drawing it is no match for a strong opponent", () => {
    for (const seed of [1, 2, 3, 4]) {
      const events: DuelEvent[] = [];
      const game = createDuelGame({ duel: FIRST_DUEL, slot: 10, seed });
      const ctx: GameContext<DuelEvent> = {
        width: STAGE_W,
        height: STAGE_H,
        input: new Input(() => ({ x: 0, y: 0 })),
        emit: (e) => events.push(e),
      };
      game.reset(ctx);
      const p = ctx.input.pointer;
      for (let i = 0; i < 60 * 120 && !events.some((e) => e.type === "end"); i++) {
        const k = i % 40; // press, drag, release within 0.2 s, over and over
        p.down = k < 12;
        p.x = k === 0 ? 400 : 270;
        p.y = k === 0 ? 300 : 330;
        game.update(1 / 60, ctx);
      }
      expect(events.at(-1)).toMatchObject({ type: "end", winner: "enemy" });
    }
  });

  it("the blood setting: stains only at full", () => {
    const stains = (blood: BloodLevel) => {
      // A passive player at the last level is struck five times.
      const events: DuelEvent[] = [];
      const game = createDuelGame({ duel: FIRST_DUEL, slot: 10, seed: 2, blood });
      const ctx: GameContext<DuelEvent> = {
        width: STAGE_W,
        height: STAGE_H,
        input: new Input(() => ({ x: 0, y: 0 })),
        emit: (e) => events.push(e),
      };
      game.reset(ctx);
      for (let i = 0; i < 60 * 120 && !events.some((e) => e.type === "end"); i++) game.update(1 / 60, ctx);
      expect(events.at(-1)).toMatchObject({ type: "end", winner: "enemy" });
      return game.debug().bloodStains;
    };
    expect(stains("full")).toBeGreaterThan(0);
    expect(stains("low")).toBe(0);
    expect(stains("off")).toBe(0);
  });

  it("the killing blow's flash is no brighter than an astra's with Reduce flashes", () => {
    const brightest = (reduceFlashes: boolean) => {
      const events: DuelEvent[] = [];
      const game = createDuelGame({ duel: FIRST_DUEL, slot: 10, seed: 2, reduceFlashes });
      const ctx: GameContext<DuelEvent> = {
        width: STAGE_W,
        height: STAGE_H,
        input: new Input(() => ({ x: 0, y: 0 })),
        emit: (e) => events.push(e),
      };
      game.reset(ctx);
      let most = 0;
      for (let i = 0; i < 60 * 120 && !events.some((e) => e.type === "end"); i++) {
        game.update(1 / 60, ctx);
        most = Math.max(most, game.debug().flash);
      }
      return most * 0.6; // as the renderers draw it
    };
    expect(brightest(false)).toBeGreaterThan(0.5); // 0.6, less the frame's fade
    expect(brightest(true)).toBeLessThanOrEqual(CALM_FLASH + 1e-9);
  });
});

describe("two Brahmastras meeting", () => {
  it("has a sound of its own, throws the chariots back, and is gone on a new round", () => {
    const played: SoundName[] = [];
    const game = createDuelGame({ duel: FIRST_DUEL, slot: 10, seed: 1, sound: { play: (name) => played.push(name) } });
    const ctx: GameContext<DuelEvent> = {
      width: STAGE_W,
      height: STAGE_H,
      input: new Input(() => ({ x: 0, y: 0 })),
      emit: () => {},
    };
    game.reset(ctx);
    const { sim } = game.debug();
    for (const side of ["player", "enemy"] as const) {
      const from = shoulderOf(side, sim.fighters[side].x);
      const to = aimPointOf(side === "player" ? "enemy" : "player", sim.fighters[side === "player" ? "enemy" : "player"].x);
      sim.fire(side, solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, sim.air)!, MAX_SPEED, "brahma");
    }
    for (let i = 0; i < 60; i++) game.update(1 / 60, ctx);
    expect(played.filter((n) => n === "cataclysm")).toHaveLength(1);
    expect(played).not.toContain("brahma"); // not the sound of one landing, nor of a lesser clash
    expect(played).not.toContain("thunder");
    expect(sim.fighters.player.x).toBeLessThan(START_X.player - 40);
    expect(sim.fighters.enemy.x).toBeGreaterThan(START_X.enemy + 40);
    game.reset(ctx);
    expect(game.debug().sim.fighters.player.x).toBe(START_X.player);
    expect(game.debug().sim.earthSplitAt).toBeNull();
  });
});

describe("Arjuna's duel with Karna", () => {
  it("puts the Anjalikastra in his hand when the earth splits, at Krishna's word, until the next round", () => {
    const played: SoundName[] = [];
    const kits: KitEntry[][] = [];
    const duel = JOURNEYS.arjuna[9];
    const game = createDuelGame({ duel, seed: 1, sound: { play: (name) => played.push(name) } });
    const ctx: GameContext<DuelEvent> = {
      width: STAGE_W,
      height: STAGE_H,
      input: new Input(() => ({ x: 0, y: 0 })),
      emit: (e) => e.type === "astras" && kits.push(e.kit),
    };
    game.reset(ctx);
    const { sim } = game.debug();
    game.update(1 / 60, ctx);
    expect(kits.at(-1)!.at(-1)).toMatchObject({ id: "brahma", reason: "after 15 hits" });
    for (let i = 0; i < 60 * 2; i++) game.update(1 / 60, ctx); // past the opening conches
    for (const side of ["player", "enemy"] as const) {
      const other = side === "player" ? "enemy" : "player";
      const from = shoulderOf(side, sim.fighters[side].x);
      const to = aimPointOf(other, sim.fighters[other].x);
      Object.assign(sim.fighters[side], { nock: 0, stun: 0, disarm: 0 });
      sim.fire(side, solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, sim.air)!, MAX_SPEED, "brahma");
    }
    const conches = () => played.filter((n) => n === "conch").length;
    const before = conches();
    for (let i = 0; i < 60; i++) game.update(1 / 60, ctx);
    expect(sim.earthSplitAt).not.toBeNull();
    expect(kits.at(-1)!.at(-1)).toEqual({ id: "anjalika", left: 1, ready: true, gift: true });
    expect(conches()).toBe(before);
    for (let i = 0; i < 60 * 4; i++) game.update(1 / 60, ctx);
    expect(conches()).toBe(before + 1);
    game.reset(ctx);
    game.update(1 / 60, ctx);
    expect(kits.at(-1)!.at(-1)).toMatchObject({ id: "brahma" });
  });

  it("gives a lost Brahmastra back after 5 more strikes", () => {
    const kits: KitEntry[][] = [];
    const game = createDuelGame({ duel: JOURNEYS.arjuna[9], seed: 1 });
    const ctx: GameContext<DuelEvent> = {
      width: STAGE_W,
      height: STAGE_H,
      input: new Input(() => ({ x: 0, y: 0 })),
      emit: (e) => e.type === "astras" && kits.push(e.kit),
    };
    game.reset(ctx);
    const { sim } = game.debug();
    sim.fighters.player.score = 20;
    const brahma = () => kits.at(-1)!.at(-1);
    const loose = (angle: number, speed: number, astra?: "brahma") => {
      Object.assign(sim.fighters.player, { nock: 0, stun: 0, disarm: 0 });
      sim.fire("player", angle, speed, astra);
    };
    sim.fighters.enemy.disarm = 10; // or he would answer it with his own
    loose(-Math.PI / 3, MAX_SPEED * 0.5, "brahma"); // falls short
    for (let i = 0; i < 60 * 4 && sim.brahmaOwed === null; i++) game.update(1 / 60, ctx);
    game.update(1 / 60, ctx);
    expect(brahma()).toMatchObject({ id: "brahma", ready: false, reason: "5 more hits" });
    for (let i = 0; i < 60 * 60 && sim.brahmaOwed !== null && !sim.winner; i++) {
      if (i % 60 === 0) {
        const from = shoulderOf("player", sim.fighters.player.x);
        const to = aimPointOf("enemy", sim.fighters.enemy.x);
        loose(solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, sim.air)!, MAX_SPEED);
      }
      game.update(1 / 60, ctx);
    }
    game.update(1 / 60, ctx);
    expect(sim.winner).toBeNull();
    expect(brahma()).toMatchObject({ id: "brahma", left: 1, ready: true });
  });
});

describe("the ending (I7)", () => {
  it("holds the impact in slow motion, then eases up so the whole fall is seen", () => {
    expect(endSlowMo(0)).toBe(0.3);
    expect(endSlowMo(0.6)).toBe(0.3);
    expect(endSlowMo(0.8)).toBeCloseTo(0.5);
    expect(endSlowMo(1.0)).toBeCloseTo(0.7);
    expect(endSlowMo(3)).toBeCloseTo(0.7);
    // By the result screen (3 s) the 1.3 s fall has played out.
    let sim = 0;
    for (let t = 0; t < 3; t += 0.01) sim += 0.01 * endSlowMo(t);
    expect(sim).toBeGreaterThan(1.33 + 0.2);
  });
});
