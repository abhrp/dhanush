import { ARCHERS, type ArcherDef } from "../data/archers";
import { ASTRA, clashPower, kitState, opponentKit, powerOf, type AstraId, type AstraPower, type KitEntry } from "../data/astras";
import { difficultyFor, type Difficulty } from "../data/difficulty";
import { sceneOf, type DuelScene, type TimeOfDay } from "../data/art";
import type { DuelDef } from "../data/duels";
import { KEYS } from "../engine/input";
import { createRng, randomSeed } from "../engine/rng";
import type { Game, GameContext } from "../engine/types";
import { AiArcher } from "./ai";
import {
  ASTRA_FATIGUE,
  ASTRA_STEADY,
  FULL_DRAW_POWER,
  aimError, canLoose, createInvocation, stepInvocation, type Invocation } from "./astras";
import { solveAim, tracePath } from "./ballistics";
import { BLOOD_RGB, Fx, type BurstOptions } from "./fx";
import type { SoundName, SoundSink } from "./sfx";
import { GROUND_Y, LOCAL, STAGE_W, aimPointOf, shoulderOf, type Side } from "./layout";
import { AstraFx, CALM_FLASH, drawAstraTitle, drawFoeInvocation, drawInvocation } from "./render/astras";
import { archerLean, bodyPointToWorld } from "./render/fighter";
import { dripsBy, woundSeed, woundTip } from "./render/wound";
import { FallbackRenderer } from "./render/fallback";
import { drawHitboxes } from "./render/hitboxes";
import type { WorldRenderer } from "./render/renderer";
import { rulesFor } from "./rules";
import { DuelSim, MAX_SPEED, NOCK_TIME, opponentOf, speedForPower } from "./sim";
import { createSway, swayOffset, tremor, updateSway, type SwayState } from "./sway";
import { createWind } from "./wind";
import { applyCamera, type Camera, type DuelView } from "./view";

export interface DuelStats {
  shots: number;
  hits: number;
  taken: number;
  seconds: number;
}

/** Events the duel sends to the React UI. */
export type DuelEvent =
  | { type: "score"; player: number; enemy: number }
  /** An arrow into `side`'s team: `killed` if a horse fell, and how many are `left`. */
  | { type: "horse"; side: Side; killed: boolean; left: number }
  /** `felledBy`: the astra that ended it by its own power, if one did. */
  | { type: "end"; winner: Side; felledBy: AstraId | null; stats: DuelStats }
  /** The player's astras changed: uses, readiness or selection. */
  | { type: "astras"; kit: KitEntry[]; selected: AstraId | null };

/** How much blood is shown: a player setting. */
export type BloodLevel = "off" | "low" | "full";

export interface DuelOptions {
  duel: DuelDef;
  /** Default "full". */
  blood?: BloodLevel;
  /** Override the duel's difficulty slot (dev / testing). */
  slot?: number;
  seed?: number;
  sound?: SoundSink;
  /** Debug: outline every hit shape (?hitboxes). */
  showHitboxes?: boolean;
  /** Use pre-rendered art where both archers have it (off until the vertical slice is done; ?art). */
  realArt?: boolean;
  /** Preview another time of day (?light=). */
  light?: TimeOfDay;
  /** Soften screen flashes and shaking (a player setting; on by default for prefers-reduced-motion). */
  reduceFlashes?: boolean;
}

/** Drag this far (logical px) for a full draw. */
const FULL_DRAW = 170;
/** Shorter drags are treated as a cancelled shot. */
const MIN_DRAW = 14;
/** Allowed launch angles for the player (world radians). */
const MIN_ANGLE = (-85 * Math.PI) / 180;
const MAX_ANGLE = (25 * Math.PI) / 180;
/** Keyboard draw: seconds to reach full power, aim speed in rad/s. */
const KEY_DRAW_TIME = 0.9;
/**
 * Seconds to bring the string to full draw with the mouse/touch. Power
 * can't build faster than this, and only once an arrow is nocked, so a
 * quick flick gives a weak shot (the AI obeys the same rule).
 */
const DRAW_TIME = 0.5;
const KEY_AIM_SPEED = 1.2;
/** Keyboard aim slows to a crawl for fine alignment while an astra is chosen. */
const KEY_FINE_AIM = 0.25;
/** Seconds the loosed astra's name and power stay on screen. */
const TITLE_TIME = 3;
/** The same for the earth splitting: the light must clear before it can be read. */
const SPLIT_TITLE_TIME = 6;
/** Two astras meeting in the air, by the power of the mightier. */
const CLASH_SOUND: Record<AstraPower, SoundName> = { 1: "astraClash1", 2: "astraClash2", 3: "astraClash3" };
/** Seconds after the earth splits until Krishna gives the word: the blast has cleared, and the notice of it been read. */
const WORD_AFTER = 4;
/** Seconds before the player is told again that no arrow can fell his foe. */
const WARD_AGAIN = 12;
/** A struck archer's mantra breaks while his recoil is above this (s). */
const BREAKS_MANTRA = 0.3;
const SLOW_MO = 0.3;
/**
 * After the impact the slow motion eases toward this, so the whole fall
 * (render/webgl/actor.ts, I7: about 1.3 sim s) is seen, not just its start.
 */
const SLOW_MO_FALL = 0.7;
const END_DELAY = 3; // real seconds after the deciding hit before the result screen: until the body has settled

/** The duel's speed `t` real seconds after the deciding hit: 0.3 for the impact, easing to 0.7 for the fall. */
export function endSlowMo(t: number): number {
  const k = Math.min(1, Math.max(0, (t - 0.6) / 0.4));
  return SLOW_MO + (SLOW_MO_FALL - SLOW_MO) * k * k * (3 - 2 * k);
}
const BRAHMA_END_DELAY = 3.6; // the world-ending light deserves a longer look

type Aim =
  | { mode: "pointer"; ax: number; ay: number }
  | { mode: "keys" };

export interface DuelGame extends Game<DuelEvent> {
  configure(options: Partial<DuelOptions>): void;
  /** Driving input from on-screen buttons: -1 left, 0 stop, 1 right. */
  setMove(dir: number): void;
  /** Choose an astra for the next arrow (again, or null, to put it away). */
  selectAstra(id: AstraId | null): void;
  /** For automated checks: the exact full-draw angle onto his heart, and the invocation. */
  /** Swap the world renderer (the old one is destroyed). */
  setRenderer(renderer: WorldRenderer): void;
  readonly rendererKind: WorldRenderer["kind"];
  debug(): {
    heartAngle: number | null;
    invocation: Invocation | null;
    foeInvoking: { astra: AstraId; progress: number } | null;
    score: [number, number];
    /** Blood stains on the ground (tests of the blood setting). */
    bloodStains: number;
    /** The whole-screen flash of the killing blow (drawn at 0.6 of it). */
    flash: number;
    particles: number;
    arrows: number;
    draw: { angle: number; power: number } | null;
    pointer: { x: number; y: number; down: boolean };
    /** The live simulation, for dev-only scripted checks (?astratest). */
    sim: DuelSim;
  };
}

export function createDuelGame(initial: DuelOptions): DuelGame {
  let options = initial;
  let difficulty: Difficulty;
  let looks: Record<Side, ArcherDef>;
  let scene: DuelScene;
  let sim: DuelSim;
  let ai: AiArcher;
  let fx: Fx;
  let aim: Aim | null = null;
  let keyAngle = -0.45;
  let keyPower = 0;
  /** How far the string has been drawn by time (0–1), for the current draw. */
  let drawn = 0;
  let queued: { angle: number; speed: number } | null = null;
  /** Sounds due later in this duel (seconds since it began), at a side's chariot. */
  let cues: { at: number; name: SoundName; side: Side }[] = [];
  let clock = 0;
  let prevPointerDown = false;
  let touchMove = 0;
  let sway: SwayState = createSway();
  /** Intended aim before sway, for the current draw. */
  let intended: { angle: number; power: number } | null = null;
  let dustTimer = 0;
  /** Drops each wound has let fall (render/wound.ts dripsBy). */
  let dripped = new WeakMap<object, number>();
  let shake = 0;
  let flash = 0;
  let endTimer = 0;
  let endDelay = END_DELAY;
  let ended = false;
  let time = 0;
  let gameTime = 0;
  let drift = 0;
  const wasDrawing: Record<Side, boolean> = { player: false, enemy: false };
  /** After the death call, the slow-motion ending plays in silence. */
  let silenced = false;
  let astraFx: AstraFx;
  let renderer: WorldRenderer = new FallbackRenderer();
  let used: Partial<Record<AstraId, number>> = {};
  let selected: AstraId | null = null;
  let inv: Invocation | null = null;
  /** Where the drawn arrow would pass closest to his heart. */
  let closest: { x: number; y: number } | null = null;
  let kitDirty = true;
  let lastPointer = { x: 0, y: 0, down: false };
  /** The astra just loosed: its name and power, shown for a while. */
  let loosed: { id: AstraId; left: number } | null = null;
  /** A counter-astra just met its mark: shown for a while. */
  let notice: { id: AstraId; text: string; left: number } | null = null;
  /** When (clock) Krishna gives the word for the gift of the split earth, or null. */
  let wordAt: number | null = null;
  /** The opponent's astra being invoked or in flight, as of the last frame. */
  let lastThreat: AstraId | null = null;
  let foeWasInvoking = false;
  /** When (clock) the player was last told that no arrow can fell this foe. */
  let wardTold = -Infinity;

  function level(): number {
    return options.slot ?? options.duel.slot;
  }

  function kit(): KitEntry[] {
    const entries = kitState(level(), used, sim.fighters.player.score, threat()?.astra ?? null, sim.rules.brahmaAfter, gift());
    const owed = sim.brahmaOwed;
    return owed === null ? entries : entries.map((k) => (k.id === "brahma" ? { id: k.id, left: 0, ready: false, reason: `${owed} more hits` } : k));
  }

  /** The astra the split earth has put in the player's hand, if this duel gives one (rules.ts). */
  function gift(): AstraId | null {
    return sim.earthSplitAt !== null ? sim.rules.splitGift : null;
  }

  /** The opponent's astra in flight, or being invoked. */
  function threat(): { astra: AstraId; flying: boolean } | null {
    const flying = sim.arrows.find((a) => a.side === "enemy" && a.astra);
    if (flying?.astra) return { astra: flying.astra, flying: true };
    const inv = sim.fighters.enemy.invoking;
    return inv ? { astra: inv.astra, flying: false } : null;
  }

  /** Notice the opponent's astras: warn as he starts, and offer counters. */
  function watchFoe(): void {
    const foe = sim.fighters.enemy;
    if (foe.invoking && !foeWasInvoking) play("invoke", foe.x);
    foeWasInvoking = foe.invoking !== null;
    const t = threat()?.astra ?? null;
    if (t !== lastThreat) {
      lastThreat = t;
      kitDirty = true;
      // A counter (or answering Brahmastra) chosen for a threat that has passed goes back.
      if (selected && !kit().find((k) => k.id === selected)?.ready) {
        select(null);
      }
    }
  }

  /** Krishna's conch, and his word to Arjuna: the moment has come. */
  function giveWord(): void {
    wordAt = null;
    const id = gift();
    const i = kit().findIndex((k) => k.id === id && k.ready);
    if (!id || i < 0 || sim.winner) return; // already loosed, or the duel is over
    play("conch", sim.fighters.player.x);
    if (selected !== id) notice = { id, text: `Krishna tells Arjuna: now. Any astra can fell ${looks.enemy.name}; take up this one [${(i + 1) % 10}]`, left: SPLIT_TITLE_TIME };
  }

  function select(id: AstraId | null): void {
    if (id && !kit().find((k) => k.id === id)?.ready) return;
    selected = id === selected ? null : id;
    if (selected && notice?.id === selected) notice = null; // told of it and taken up: how to invoke it comes next
    if (!selected) sim.fighters.player.invoking = null;
    inv = selected ? createInvocation(selected) : null;
    closest = null;
    kitDirty = true;
  }

  /** Stereo position for a world x: left speaker for Arjuna's side. `cue`: a scheduled call, heard even after the duel is won. */
  function play(name: SoundName, x: number = STAGE_W / 2, cue = false): void {
    if (silenced && !cue) return;
    options.sound?.play(name, ((x / STAGE_W) * 2 - 1) * 0.7);
  }

  /** Creak when either archer starts drawing. */
  function listenForDraws(): void {
    for (const f of Object.values(sim.fighters)) {
      const drawing = f.draw !== null && f.draw.power > 0.05;
      if (drawing && !wasDrawing[f.side]) play("draw", f.x);
      wasDrawing[f.side] = drawing;
    }
  }

  function clampAngle(a: number): number {
    return Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, a));
  }

  /** Current draw from the pointer: pull back from where you pressed. */
  function pointerDraw(ax: number, ay: number, px: number, py: number) {
    const dx = ax - px;
    const dy = ay - py;
    const len = Math.hypot(dx, dy);
    let angle = Math.atan2(dy, dx);
    if (dx < 0) angle = dy < 0 ? MIN_ANGLE : MAX_ANGLE; // pulled forward: pin to the nearest limit
    return { angle: clampAngle(angle), power: Math.min(1, len / FULL_DRAW), len };
  }

  function release(angle: number, power: number): void {
    const speed = speedForPower(power);
    if (!sim.fire("player", angle, speed)) queued = { angle, speed };
  }

  function updatePlayer(dt: number, ctx: GameContext<DuelEvent>): void {
    const { input } = ctx;
    const me = sim.fighters.player;
    const p = input.pointer;
    lastPointer = { x: p.x, y: p.y, down: p.down };
    const pressed = p.down && !prevPointerDown;
    const released = !p.down && prevPointerDown;
    prevPointerDown = p.down;

    if (queued && sim.fire("player", queued.angle, queued.speed)) queued = null;

    // Drive: keyboard or on-screen buttons.
    me.move = input.axis(KEYS.LEFT, KEYS.RIGHT) || touchMove;

    // Number keys choose an astra (press again to put it away).
    kit().forEach((k, i) => {
      if (input.wasPressed(`Digit${(i + 1) % 10}`)) select(k.id); // the tenth is 0
    });

    // Start a draw: pointer on the left part of the field, or Space.
    if (!aim && pressed && p.x < STAGE_W * 0.6) aim = { mode: "pointer", ax: p.x, ay: p.y };
    if (!aim && input.wasPressed("Space")) {
      aim = { mode: "keys" };
      keyPower = 0;
    }

    let letGo = false;
    if (aim?.mode === "pointer") {
      const d = pointerDraw(aim.ax, aim.ay, p.x, p.y);
      if (me.nock <= 0 && d.len >= MIN_DRAW) drawn = Math.min(1, drawn + dt / DRAW_TIME);
      intended = d.len >= MIN_DRAW ? { angle: d.angle, power: Math.min(d.power, drawn) } : null;
      letGo = released;
    } else if (aim?.mode === "keys") {
      const aimSpeed = selected ? KEY_FINE_AIM : KEY_AIM_SPEED;
      keyAngle = clampAngle(keyAngle + input.axis(KEYS.DOWN, KEYS.UP) * -aimSpeed * dt);
      if (me.nock <= 0) keyPower = Math.min(1, keyPower + dt / KEY_DRAW_TIME);
      intended = { angle: keyAngle, power: keyPower };
      letGo = !input.isDown("Space");
    } else {
      intended = null;
    }

    // The arm tires while drawing; the bow, preview and arrow use the swayed aim.
    const steady = selected ? ASTRA_STEADY : 1;
    updateSway(sway, dt, intended !== null, intended?.power ?? 0, selected ? ASTRA_FATIGUE : 1);
    me.draw = intended
      ? { angle: clampAngle(intended.angle + steady * swayOffset(sway, intended.power, time)), power: intended.power }
      : null;

    // Invoking: hold the arrow's path true on his heart until the mantra completes.
    if (selected && inv && me.draw && me.recoil > BREAKS_MANTRA) {
      inv.mantra = 0; // struck: the mantra breaks
      inv.window = 0;
      inv.aligned = false;
    } else if (selected && inv && me.draw) {
      const e = aimError(sim, "player", me.draw.angle, speedForPower(me.draw.power));
      closest = { x: e.x, y: e.y };
      if (stepInvocation(inv, ASTRA[selected], dt, me.draw.power, e.error) === "invoked") play("invoke", me.x);
    } else if (inv) {
      inv.mantra = 0;
      inv.window = 0;
      inv.aligned = false;
      closest = null;
    }

    me.invoking = selected && inv && me.draw && inv.mantra > 0 ? { astra: selected, progress: inv.mantra / ASTRA[selected].mantra } : null;

    if (letGo) {
      if (selected && inv && me.draw && canLoose(inv) && sim.fire("player", me.draw.angle, speedForPower(me.draw.power), selected)) {
        used[selected] = (used[selected] ?? 0) + 1;
        loosed = { id: selected, left: TITLE_TIME };
        me.invoking = null;
        selected = null;
        inv = null;
        closest = null;
        kitDirty = true;
      } else if (me.draw && me.draw.power > 0.05) {
        release(me.draw.angle, me.draw.power); // an ordinary arrow; barely drawn: no shot
      }
      if (inv) {
        inv.mantra = 0;
        inv.window = 0;
      }
      drawn = 0;
      aim = null;
      intended = null;
      me.draw = null;
    }
  }

  function onSimEvents(ctx: GameContext<DuelEvent>): void {
    let silenceAfter = false;
    // The death call comes last in its step, after the sounds of what struck him.
    const events = sim.drain().sort((a, b) => Number(a.type === "won") - Number(b.type === "won"));
    for (const e of events) {
      if (e.type === "score") {
        ctx.emit(e);
        kitDirty = true; // Brahmastra waits on hits
      }
      if (e.type === "horse") {
        ctx.emit(e);
        const f = sim.fighters[e.side];
        // A wounded horse cries out; one that falls, louder, and the team stumbles.
        play("neigh", f.x + f.facing * 110);
        if (e.killed) {
          play("hitGround", f.x + f.facing * 110); // the heavy fall
          fx.burst(f.x + f.facing * 120, GROUND_Y - 4, 16, ["rgba(200,160,110,0.8)", "rgba(160,120,80,0.7)"], {
            dir: -Math.PI / 2, spread: 2.2, speed: 110, gravity: 200, size: 5, kind: "dust",
          });
          shake = Math.max(shake, 4);
        }
      }
      if (e.type === "shot") {
        const f = sim.fighters[e.side];
        play(e.astra ? "astra" : "shoot", f.x);
        if (e.astra) {
          const s = shoulderOf(e.side, f.x);
          astraFx.loose(e.astra, s.x, s.y);
          const extra = LOOSE_SOUND[e.astra];
          if (extra) play(extra, f.x);
        }
      }
      if (e.type === "astra") {
        if (e.phase === "split") {
          astraFx.split(e.x, e.y);
          play("thunder", e.x);
        } else {
          astraFx.burst(e.astra, e.x, e.y, sim.fighters[opponentOf(e.side)], e.struck);
          if (e.astra === "brahma" && e.struck) endDelay = BRAHMA_END_DELAY;
          const sound = BURST_SOUND[e.astra];
          if (sound) play(sound, e.x);
        }
      }
      if (e.type === "countered") {
        astraFx.countered(e.by, e.astra, e.x, e.y);
        // Two Brahmastras have their own sound (the cataclysm, below).
        if (!(e.by === "brahma" && e.astra === "brahma")) play(CLASH_SOUND[clashPower(e.by, e.astra)], e.x);
        const who = e.side === "player" ? "Your" : `${looks.enemy.name}'s`;
        notice = { id: e.by, text: `${who} ${ASTRA[e.by].name} meets the ${ASTRA[e.astra].name}: both are destroyed`, left: TITLE_TIME };
        kitDirty = true;
      }
      if (e.type === "astraClash") {
        astraFx.countered(e.player, e.enemy, e.x, e.y);
        play(CLASH_SOUND[clashPower(e.player, e.enemy)], e.x);
        const id = powerOf(e.enemy) > powerOf(e.player) ? e.enemy : e.player;
        notice = { id, text: `Your ${ASTRA[e.player].name} meets ${looks.enemy.name}'s ${ASTRA[e.enemy].name}: both are destroyed`, left: TITLE_TIME };
        kitDirty = true;
      }
      if (e.type === "cataclysm") {
        astraFx.cataclysm(e.x, e.y);
        play("cataclysm", e.x);
        cues = [...cues, ...(["player", "enemy"] as const).map((side, i) => ({ at: clock + 1.1 + i * 0.5, name: "neigh" as const, side }))].sort((a, b) => a.at - b.at);
        notice = { id: "brahma", text: "The Brahmastras meet, and the earth splits between the chariots", left: SPLIT_TITLE_TIME };
        if (sim.rules.splitGift) wordAt = clock + WORD_AFTER;
        kitDirty = true;
        // Dust from under the wheels and hooves as the blast throws the chariots back.
        for (const f of Object.values(sim.fighters)) {
          for (const at of [-8, 80, 150]) {
            fx.burst(f.x + f.facing * at, GROUND_Y - 2, 12, ["rgba(190,160,125,0.5)", "rgba(150,118,90,0.5)"], {
              speed: 190, dir: f.facing > 0 ? Math.PI : 0, spread: 0.8, life: 1.5, size: 12, gravity: -22, grow: 0.9, kind: "dust", jitter: 14,
            });
          }
        }
      }
      if (e.type === "clash" && e.burn) {
        play("burn", e.x);
        fx.burst(e.x, e.y, 16, ["#ffd36b", "#ff9a2a", "#fff3b0"], { speed: 160, life: 0.4, size: 3, gravity: -60, glow: true });
      } else if (e.type === "clash") {
        play("clash", e.x);
        fx.burst(e.x, e.y, 26, ["#fff6d8", "#ffd36b", "#ffffff"], { speed: 260, life: 0.35, size: 2.2, gravity: 150, kind: "spark" });
        fx.burst(e.x, e.y, 6, ["#d9c7a3", "#8a5a32"], { speed: 120, life: 0.9, size: 3.5, gravity: 600, kind: "chip" });
        shake = Math.max(shake, 3);
      }
      if (e.type === "warded") kitDirty = true; // it counts toward a lost Brahmastra's return
      if (e.type === "brahmaLost") {
        kitDirty = true;
        const returns = `strike ${looks.enemy.name} ${e.strikes} more times, and it returns`;
        // Destroyed by another astra, it has just been told of; else it missed him.
        const met = events.some((o) => o.type === "astraClash" && o.player === "brahma");
        notice = { id: "brahma", text: met && notice ? `${notice.text}. ${returns[0].toUpperCase()}${returns.slice(1)}` : `The Brahmastra is lost: ${returns}`, left: SPLIT_TITLE_TIME };
      }
      if (e.type === "brahmaBack") {
        used = { ...used, brahma: 0 };
        kitDirty = true;
        play("conch", sim.fighters.player.x);
        notice = { id: "brahma", text: "The Brahmastra returns to your hand", left: SPLIT_TITLE_TIME };
      }
      if (e.type === "warded" && !notice && clock - wardTold > WARD_AGAIN) {
        wardTold = clock;
        notice = { id: "brahma", text: `${looks[e.side].name} stands. No arrow can fell him: ${sim.earthSplitAt === null ? "only the Brahmastra" : "loose an astra"}`, left: TITLE_TIME };
      }
      if (e.type === "won") {
        play(e.winner === "player" ? "victory" : "defeat");
        // The winner's shankha, and the fallen archer's horses crying out.
        play(e.winner === "player" ? "conch" : "conchFar", sim.fighters[e.winner].x);
        cues = [...cues, { at: clock + 0.8, name: "neigh" as const, side: opponentOf(e.winner) }].sort((a, b) => a.at - b.at);
        silenceAfter = true; // stray arrows landing in slow motion stay quiet (this step's astra still sounds)
        // The fallen archer: a heavier spray, and a pool spreading under the chariot.
        const loser = sim.fighters[opponentOf(e.winner)];
        const chest = aimPointOf(loser.side, loser.x);
        spill(chest.x, chest.y, 20, {
          // Up and back, never forward over his charioteer.
          dir: -Math.PI / 2 - loser.facing * 0.75, spread: 0.7, speed: 220, gravity: 900, life: 3, size: 3,
          stainBand: [GROUND_Y + 2, GROUND_Y + 40],
        });
        if (bloodLevel() === "full") fx.stain(loser.x - loser.facing * 30, GROUND_Y + 10, 4, 0.6, 34);
        // Drawn at 0.6 of this; with Reduce flashes, no brighter than an astra's (CALM_FLASH).
        flash = options.reduceFlashes ? CALM_FLASH / 0.6 : 1;
        shake = 10;
      }
      if (e.type === "hit") {
        const back = e.angle + Math.PI;
        if (e.from === "narayana") astraFx.discLands(e.x, e.y);
        if (e.from === "narayana" && e.zone !== "body") play("burn", e.x);
        else if (e.glance) play("clash", e.x);
        else play(e.zone === "body" || e.zone === "horses" ? "hitBody" : e.zone === "chariot" ? "hitWood" : e.zone === "guard" ? "clash" : "hitGround", e.x);
        if (e.glance) {
          // It breaks on his armour: sparks off the metal and a splintered shaft, no blood.
          fx.burst(e.x, e.y, 18, ["#fff6d8", "#ffd77a", "#f0a838"], { dir: back, spread: 2, speed: 280, gravity: 500, life: 0.35, size: 2.4, kind: "spark" });
          fx.burst(e.x, e.y, 5, ["#8a5a32", "#c08a58"], { dir: back, spread: 1.4, speed: 170, life: 0.9, size: 3.2, gravity: 700, kind: "chip" });
          shake = Math.max(shake, 3);
        } else if (e.zone === "body") {
          play("grunt", e.x);
          // Blood: most carries on along the arrow's path, some splashes up. All of it
          // goes behind the archer: none ever falls on the charioteer before him.
          const facing = sim.fighters[opponentOf(e.shooter)].facing;
          const stainBand: [number, number] = [GROUND_Y - 2, GROUND_Y + 45];
          const on = Math.cos(e.angle) * facing > 0 ? Math.PI - e.angle : e.angle;
          // A tight jet along the arrow's path (few large drops, many fine ones), a little
          // fine spatter thrown back up, and blood welling out that falls almost at once.
          spill(e.x, e.y, 14, { dir: on, spread: 0.45, speed: 300, gravity: 900, life: 3, size: 2.6, stainBand });
          spill(e.x, e.y, 6, { dir: -Math.PI / 2 - facing * 0.7, spread: 0.8, speed: 140, gravity: 900, life: 3, size: 1.6, stainBand });
          spill(e.x, e.y, 5, { dir: Math.PI / 2 - facing * 0.4, spread: 0.6, speed: 50, gravity: 900, life: 3, size: 3, stainBand });
          fx.burst(e.x, e.y, 6, ["#fff1c1"], { dir: back, spread: 1.8, speed: 200, life: 0.15, size: 2, kind: "spark" });
          shake = Math.max(shake, 6);
        } else if (e.zone === "guard") {
          // Glances off the rail in a spark, up and away from the charioteer: he is never struck.
          const off = -Math.PI / 2 - Math.cos(e.angle) * 0.9;
          fx.burst(e.x, e.y, 14, ["#fff6d8", "#ffd77a", "#f0a838"], { dir: off, spread: 1.2, speed: 260, gravity: 500, life: 0.35, size: 2.2, kind: "spark" });
          fx.burst(e.x, e.y, 3, ["#8a5a32", "#c08a58"], { dir: off, spread: 0.8, speed: 180, kind: "chip" });
        } else if (e.zone === "horses") {
          // A horse struck: a little blood (by the blood setting), no splash onto the car.
          spill(e.x, e.y, 8, { dir: Math.PI / 2, spread: 0.8, speed: 90, gravity: 900, life: 2, size: 2.5, stainBand: [GROUND_Y - 2, GROUND_Y + 30] });
          shake = Math.max(shake, 2);
        } else if (e.zone === "chariot") {
          fx.burst(e.x, e.y, 10, ["#8a5a32", "#c08a58", "#e3b53c"], { dir: back, spread: 1.4, speed: 150, kind: "chip" });
          shake = Math.max(shake, 2);
        } else {
          fx.burst(e.x, e.y, 12, ["rgba(200,160,110,0.8)", "rgba(160,120,80,0.7)"], {
            dir: -Math.PI / 2, spread: 1.6, speed: 90, gravity: 200, size: 4, kind: "dust",
          });
        }
      }
    }
    if (silenceAfter) silenced = true;
  }

  function bloodLevel(): BloodLevel {
    return options.blood ?? "full";
  }

  /**
   * Blood from a wound, as much as the player's setting allows: full sprays
   * and stains, a little dark spray, or (off) dust and glints from armour.
   */
  function spill(x: number, y: number, count: number, opts: BurstOptions): void {
    const level = bloodLevel();
    if (level === "full") fx.burst(x, y, count, BLOOD, { ...opts, kind: "drop" });
    else if (level === "low") {
      fx.burst(x, y, Math.ceil(count * 0.35), BLOOD_LOW, { ...opts, size: (opts.size ?? 3) * 0.8, stainBand: undefined, life: 1.2, kind: "drop" });
    } else {
      fx.burst(x, y, Math.ceil(count * 0.4), NO_BLOOD, { ...opts, gravity: 300, stainBand: undefined, life: 0.5, size: 2.5, kind: "spark" });
    }
  }

  /**
   * Fresh wounds drip: each drop gathers at the front of the wound's trickle
   * and falls from there, quickly at first, then further apart. Not once he
   * has fallen (the rendered fall moves him where the sim cannot follow; the
   * pool under the car takes over).
   */
  function bleed(): void {
    if (bloodLevel() !== "full") return;
    for (const s of sim.stuck) {
      if (s.zone !== "body" || s.on === "ground") continue;
      const f = sim.fighters[s.on];
      if (f.fallenAt !== null) continue;
      const seed = woundSeed(s.at, s.dx, s.y);
      const n = dripsBy(seed, sim.time - s.at);
      if (n <= (dripped.get(s) ?? 0)) continue;
      dripped.set(s, n);
      const tip = woundTip(seed, sim.time - s.at, -archerLean(f, sim.time));
      const p = bodyPointToWorld(f, s.dx + tip.x * f.facing, s.y + tip.y, sim.time);
      // It lets go of the bead with no speed of its own, and carries the chariot's.
      fx.burst(p.x, p.y, 1, BLOOD, {
        dir: Math.PI / 2, spread: 0.1, speed: 8, gravity: 900, life: 3, size: 2.6, kind: "drop",
        stainBand: [GROUND_Y + 2, GROUND_Y + 20], carry: f.vx,
      });
    }
  }

  /** Dust from the wheels of moving chariots. */
  function kickUpDust(dt: number): void {
    dustTimer -= dt;
    if (dustTimer > 0) return;
    dustTimer = 0.06;
    for (const f of Object.values(sim.fighters)) {
      if (Math.abs(f.vx) < 40) continue;
      const wheelX = f.x + f.facing * LOCAL.wheel.x;
      fx.burst(wheelX - Math.sign(f.vx) * 20, GROUND_Y - 4, 2, ["rgba(196,150,100,0.55)", "rgba(170,125,80,0.45)"], {
        dir: Math.sign(f.vx) > 0 ? Math.PI + 0.4 : -0.4, spread: 0.8, speed: 70, gravity: -20, life: 0.7, size: 6, kind: "dust",
      });
    }
  }

  function drawPreview(g: CanvasRenderingContext2D): void {
    const draw = sim.fighters.player.draw;
    if (!draw) return;
    const s = shoulderOf("player", sim.fighters.player.x);
    const pts = tracePath(s.x, s.y, draw.angle, speedForPower(draw.power), sim.air, difficulty.previewTime, 1 / 60, GROUND_Y);
    // Dots warm toward red as the arm starts to tremble.
    const shake = tremor(sway, draw.power);
    const gb = Math.round(244 - 150 * shake);
    for (let i = 3; i < pts.length; i += 3) {
      const fade = 1 - i / pts.length;
      g.fillStyle = `rgba(255,${gb},${Math.round(214 - 150 * shake)},${0.75 * fade})`;
      g.beginPath();
      g.arc(pts[i].x, pts[i].y, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** The invocation ring on his heart, while drawing with an astra chosen. */
  function drawGuide(g: CanvasRenderingContext2D): void {
    const me = sim.fighters.player;
    if (!selected || !inv || sim.winner) return;
    const def = ASTRA[selected];
    const foe = sim.fighters.enemy;
    drawInvocation(
      g, def, aimPointOf("enemy", foe.x), me.draw ? closest : null, inv.mantra / def.mantra,
      inv.aligned, inv.window > 0, shoulderOf("player", me.x), time,
    );
  }

  /** The chosen astra's name and what to do next; after loosing, what it does. */
  function drawTitle(g: CanvasRenderingContext2D): void {
    if (sim.winner) return;
    if (notice) {
      drawAstraTitle(g, ASTRA[notice.id], notice.text, Math.min(1, notice.left / 0.5));
      return;
    }
    const t = threat();
    if (t && !selected) {
      const name = looks.enemy.name;
      const answer = kit().find((k) => k.ready && k.answers);
      const key = answer ? (kit().findIndex((k) => k.id === answer.id) + 1) % 10 : 0;
      let hint: string;
      if (t.astra === "narayana") hint = t.flying ? "Lay down your bow! Narayanastra spares only the unarmed" : `${name} invokes it. Strike him to break the mantra`;
      else if (t.flying) hint = answer ? `It flies at you: answer it with ${ASTRA[answer.id].name} [${key}]` : "It flies at you!";
      else hint = `${name} invokes it! Strike him to break the mantra${answer ? `, or answer with ${ASTRA[answer.id].name} [${key}]` : ""}`;
      drawAstraTitle(g, ASTRA[t.astra], hint, 1);
      return;
    }
    if (loosed) {
      const def = ASTRA[loosed.id];
      drawAstraTitle(g, def, def.counterOnly ? "Flies to meet his astra" : def.power, Math.min(1, loosed.left / 0.5));
      return;
    }
    if (!selected || !inv) return;
    const me = sim.fighters.player;
    let hint = "Draw fully, and hold the arrow's path on his heart until the mantra is complete";
    if (me.nock > 0) hint = "Nocking the arrow…";
    else if (me.draw && me.draw.power < FULL_DRAW_POWER) hint = "Draw fully";
    else if (me.draw && inv.window > 0) hint = inv.aligned ? "Invoked! Release now" : "Invoked! Back on his heart, and release";
    else if (me.draw) hint = inv.aligned ? "Hold steady… the mantra gathers" : "Bring the path onto his heart";
    drawAstraTitle(g, ASTRA[selected], hint, 1);
  }

  function drawDragGuide(g: CanvasRenderingContext2D, ctx: GameContext<DuelEvent>): void {
    if (aim?.mode !== "pointer") return;
    const { x, y } = ctx.input.pointer;
    g.strokeStyle = "rgba(255,244,214,0.35)";
    g.lineWidth = 1.5;
    g.setLineDash([4, 5]);
    g.beginPath();
    g.moveTo(aim.ax, aim.ay);
    g.lineTo(x, y);
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = "rgba(255,244,214,0.6)";
    g.beginPath();
    g.arc(aim.ax, aim.ay, 7, 0, Math.PI * 2);
    g.stroke();
  }

  function drawNockRing(g: CanvasRenderingContext2D): void {
    const me = sim.fighters.player;
    if (me.nock <= 0 || sim.winner) return;
    const s = shoulderOf("player", me.x);
    g.strokeStyle = "rgba(255,244,214,0.7)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(s.x, s.y - 52, 7, -Math.PI / 2, -Math.PI / 2 + (1 - me.nock / NOCK_TIME) * Math.PI * 2);
    g.stroke();
  }

  return {
    configure(next) {
      options = { ...options, ...next };
      astraFx?.setCalm(!!options.reduceFlashes);
    },

    setMove(dir) {
      touchMove = Math.max(-1, Math.min(1, dir));
    },

    selectAstra(id) {
      if (sim && !sim.winner) select(id);
    },

    debug() {
      const s = shoulderOf("player", sim.fighters.player.x);
      const h = aimPointOf("enemy", sim.fighters.enemy.x);
      return {
        heartAngle: solveAim(s.x, s.y, h.x, h.y, MAX_SPEED, sim.air),
        invocation: inv ? { ...inv } : null,
        foeInvoking: sim.fighters.enemy.invoking,
        draw: sim.fighters.player.draw,
        pointer: { ...lastPointer },
        score: [sim.fighters.player.score, sim.fighters.enemy.score],
        bloodStains: fx.stains.filter((st) => st.rgb === BLOOD_RGB).length,
        flash,
        particles: fx.particles.length,
        arrows: sim.arrows.length,
        /** The live simulation, for dev-only scripted checks. */
        sim,
      };
    },

    reset() {
      const { duel } = options;
      difficulty = difficultyFor(options.slot ?? duel.slot);
      looks = { player: ARCHERS[duel.player], enemy: ARCHERS[duel.opponent] };
      scene = sceneOf(duel, !!options.realArt, options.light);
      const rng = createRng(options.seed ?? randomSeed());
      sim = new DuelSim(rulesFor(duel), createWind(difficulty.wind, difficulty.gusting, rng));
      ai = new AiArcher(sim, "enemy", difficulty, rng, opponentKit(options.slot ?? duel.slot, difficulty.astras));
      fx = new Fx(rng);
      astraFx = new AstraFx(fx, rng);
      astraFx.setCalm(!!options.reduceFlashes);
      used = {};
      selected = null;
      inv = null;
      closest = null;
      loosed = null;
      notice = null;
      wordAt = null;
      lastThreat = null;
      foeWasInvoking = false;
      wardTold = -Infinity;
      kitDirty = true;
      aim = null;
      queued = null;
      keyPower = 0;
      drawn = 0;
      intended = null;
      sway = createSway(rng() * Math.PI * 2);
      shake = 0;
      flash = 0;
      endTimer = 0;
      dripped = new WeakMap();
      endDelay = END_DELAY;
      ended = false;
      silenced = false;
      wasDrawing.player = false;
      wasDrawing.enemy = false;
      // As in the Gita's first chapter, each army blows its conches before the fighting; his horses answer.
      clock = 0;
      cues = [
        { at: 0.2, name: "conch", side: "player" },
        { at: 1.6, name: "conchFar", side: "enemy" },
        { at: 3.0, name: "neigh", side: "enemy" },
      ];
    },

    update(dt, ctx) {
      time += dt;
      clock += dt;
      if (cues.length && cues[0].at <= clock) {
        const due = cues.filter((c) => c.at <= clock);
        cues = cues.filter((c) => c.at > clock);
        for (const c of due) play(c.name, sim.fighters[c.side].x, true);
      }
      const scaled = sim.winner ? dt * endSlowMo(endTimer) : dt;
      gameTime += scaled;
      if (!sim.winner) updatePlayer(dt, ctx);
      else {
        aim = null;
        prevPointerDown = ctx.input.pointer.down;
        sim.fighters.player.move = 0;
      }
      ai.update(scaled);
      listenForDraws();
      sim.step(scaled);
      onSimEvents(ctx);
      if (!sim.winner) watchFoe();
      fx.update(scaled);
      astraFx.update(scaled, dt);
      for (const a of sim.arrows) astraFx.trail(a, scaled);
      astraFx.prune(sim.arrows);
      for (const f of Object.values(sim.fighters)) astraFx.afflict(f, scaled, time);
      if (loosed && (loosed.left -= dt) <= 0) loosed = null;
      if (notice && (notice.left -= dt) <= 0) notice = null;
      if (wordAt !== null && clock >= wordAt) giveWord();
      if (kitDirty) {
        kitDirty = false;
        ctx.emit({ type: "astras", kit: kit(), selected });
      }
      drift += sim.air.wind * scaled * 0.9;
      kickUpDust(scaled);
      bleed();
      for (const f of Object.values(sim.fighters)) {
        options.sound?.hooves?.(f.side, silenced ? 0 : Math.abs(f.vx), ((f.x / STAGE_W) * 2 - 1) * 0.7, f.horses);
      }
      options.sound?.field?.(scene.light, sim.air.wind);
      shake = Math.max(0, shake - dt * 30);
      flash = Math.max(0, flash - dt * 2.5);

      if (sim.winner && !ended) {
        endTimer += dt;
        if (endTimer >= endDelay) {
          ended = true;
          const p = sim.fighters.player;
          const e = sim.fighters.enemy;
          ctx.emit({
            type: "end",
            winner: sim.winner,
            felledBy: sim.felledBy,
            stats: { shots: p.shots, hits: p.score, taken: e.score, seconds: sim.time },
          });
        }
      }
    },

    setRenderer(next) {
      renderer.destroy();
      renderer = next;
    },

    get rendererKind() {
      return renderer.kind;
    },

    render(g, ctx) {
      const view = viewOf(ctx);
      renderer.drawWorld(view, g);

      // Aiming guides and invocation rings: crisp 2D overlays in world space.
      g.save();
      applyCamera(g, view.camera);
      drawPreview(g);
      drawGuide(g);
      const foe = sim.fighters.enemy;
      if (foe.invoking && !sim.winner) {
        drawFoeInvocation(
          g, ASTRA[foe.invoking.astra], shoulderOf("enemy", foe.x),
          aimPointOf("player", sim.fighters.player.x), foe.invoking.progress, time,
        );
      }
      drawDragGuide(g, ctx);
      drawNockRing(g);
      if (options.showHitboxes) drawHitboxes(g, (side) => sim.shapesOf(side), (side) => sim.fighters[side].x);
      g.restore();

      if (sim.time > 0) drawWindGauge(g, view.wind, sim.wind.peak); // not behind the menus, before the duel begins
      drawTitle(g);
      renderer.drawScreen(view, g);
    },
  };

  /** This frame's camera: shake on impacts; slow push-in on the defeated archer. */
  function cameraNow(): Camera {
    const quake = Math.max(shake, astraFx.shake) * (options.reduceFlashes ? 0.3 : 1);
    const cam: Camera = { dx: 0, dy: 0, zoom: 1, fx: 0, fy: 0 };
    if (quake > 0) {
      cam.dx = (Math.random() - 0.5) * quake;
      cam.dy = (Math.random() - 0.5) * quake;
    }
    if (sim.winner) {
      const loser = sim.fighters[sim.winner === "player" ? "enemy" : "player"];
      cam.zoom = 1 + 0.35 * easeOut(Math.min(1, endTimer / 1.2));
      cam.fx = loser.x;
      cam.fy = GROUND_Y - 110 + 30 * easeOut(Math.min(1, endTimer / 2.2)); // following him down
    }
    return cam;
  }

  function viewOf(ctx: GameContext<DuelEvent>): DuelView {
    return {
      time, gameTime, sim, looks, scene, fx, astraFx, wind: sim.air.wind, drift, camera: cameraNow(), flash, blood: bloodLevel(),
      width: ctx.width, height: ctx.height,
    };
  }
}

/** Wind gauge, top centre under the pause button: arrow length ∝ strength. */
function drawWindGauge(g: CanvasRenderingContext2D, wind: number, peak: number): void {
  const cx = STAGE_W / 2;
  const cy = 64;
  g.font = "600 10px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillStyle = "rgba(246,236,216,0.75)";
  if (peak === 0) {
    g.fillText("CALM", cx, cy + 4);
    return;
  }
  g.fillText("WIND", cx, cy - 8);
  const len = 8 + 46 * Math.min(1, Math.abs(wind) / 250);
  const dir = Math.sign(wind) || 1;
  g.strokeStyle = "rgba(246,236,216,0.85)";
  g.fillStyle = "rgba(246,236,216,0.85)";
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(cx - (dir * len) / 2, cy + 4);
  g.lineTo(cx + (dir * len) / 2, cy + 4);
  g.stroke();
  g.beginPath();
  g.moveTo(cx + (dir * len) / 2 + dir * 6, cy + 4);
  g.lineTo(cx + (dir * len) / 2 - dir * 2, cy - 1);
  g.lineTo(cx + (dir * len) / 2 - dir * 2, cy + 9);
  g.closePath();
  g.fill();
}

/** Fresh blood: deep crimson, never bright red. */
const BLOOD = ["#7c0a10", "#8e0d15", "#5e0709", "#6b080d"];
const BLOOD_LOW = ["#4a0608", "#5c0609"];
/** With blood off, a strike throws up dust and a glint from the armour. */
const NO_BLOOD = ["#d9c7a3", "#bfa77a", "#fff1c1"];

/** Extra sound as some astras leave the bow. */
const LOOSE_SOUND: Partial<Record<AstraId, SoundName>> = {
  agneya: "burn",
  varuna: "rain",
  vayavya: "gust",
  naga: "serpent",
};

/** What each astra sounds like when it lands (Aindrastra thunders when it splits). */
const BURST_SOUND: Partial<Record<AstraId, SoundName>> = {
  agneya: "fire",
  varuna: "deluge",
  vayavya: "gale",
  sammohana: "radiance",
  naga: "serpent",
  narayana: "fire",
  brahma: "brahma",
  anjalika: "radiance",
};

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}
