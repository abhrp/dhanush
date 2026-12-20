import { ASTRA, collide, counters, powerOf, type AstraId } from "../data/astras";
import type { Difficulty } from "../data/difficulty";
import { gaussian, type Rng } from "../engine/rng";
import { solveAim } from "./ballistics";
import { solveIntercept } from "./intercept";
import { aimPointOf, shoulderOf, trackOf, type Side } from "./layout";
import { DuelSim, MAX_SPEED, driveChariot, opponentOf, powerForSpeed, type Arrow } from "./sim";

/** How long the AI visibly draws before releasing — gives the player a tell. */
export const AI_DRAW_TIME = 0.55;
/** Quick draw used to shoot down an incoming arrow, in simulation steps. */
export const INTERCEPT_DRAW_STEPS = 14;
const STEP = 1 / 60;

/** Wandering uses part of the chariot's top speed. */
const WANDER_SPEED = 0.45;

/** Extra seconds the AI spends invoking an attack astra: the player's chance to react. */
export const AI_ASTRA_TELL = 1.0;
/** Chance that a ready attack becomes an astra, while he has some left. */
export const AI_ASTRA_CHANCE = 0.3;
/** How much readier he is to counter an astra than to spend one of his own attacks on stopping it. */
export const AI_BLOCK_WILL = 0.5;
/** How long an invoked counter waits for the astra it answers to fly. */
const COUNTER_HOLD = 1.5;
/** A hit this fresh (recoil left, s) breaks a mantra. */
const BREAKS_MANTRA = 0.3;

export interface AiKit {
  attacks: AstraId[];
  counters: AstraId[];
}


/**
 * Opponent archer: drifts around its track, dodges arrows it sees coming,
 * and shoots at the player's torso with Gaussian aim error.
 */
export class AiArcher {
  private cooldown: number;
  private plan: { angle: number; speed: number; left: number; total: number; intercept: boolean } | null = null;
  private dodge: { dir: number; left: number } | null = null;
  private wanderTarget: number;
  private wanderTimer = 0;
  private readonly seen = new Set<number>();
  /** An astra being invoked: an attack, or (`against`) to meet one of the player's in the air. */
  private invoke: { astra: AstraId; left: number; total: number; against: AstraId | null; hold: number } | null = null;
  private used: Partial<Record<AstraId, number>> = {};
  /** Threats already weighed (so each gets one roll). */
  private readonly weighed = new Set<string>();
  private foeWasInvoking: AstraId | null = null;
  /** Laid down his bow before a Narayanastra until this sim time. */
  private submitUntil = -1;

  constructor(
    private readonly sim: DuelSim,
    private readonly side: Side,
    private readonly difficulty: Difficulty,
    private readonly rng: Rng,
    private readonly kit: AiKit = { attacks: [], counters: [] },
  ) {
    // Opening shot comes a little sooner than the usual interval.
    this.cooldown = difficulty.shotInterval * (0.4 + 0.3 * rng());
    this.wanderTarget = sim.fighters[side].x;
  }

  update(dt: number): void {
    const me = this.sim.fighters[this.side];
    if (this.sim.winner || me.stun > 0) {
      // Fallen, or in a trance: nothing to do.
      this.plan = null;
      this.dodge = null;
      this.breakMantra();
      me.move = 0;
      return;
    }
    this.watchForThreats();
    this.watchForAstras();
    if (this.invoke) {
      this.invoking(dt);
      return;
    }
    this.drive(dt);
    if (me.disarm > 0 || this.sim.time < this.submitUntil) {
      this.plan = null; // can't draw a burning or sodden bow, or has laid it down
      me.draw = null;
      return;
    }
    this.shoot(dt);
  }

  /** Decide once per incoming arrow: shoot it down, dodge it, or take the chance. */
  private watchForThreats(): void {
    for (const arrow of this.sim.arrows) {
      if (arrow.side === this.side || this.seen.has(arrow.id)) continue;
      this.seen.add(arrow.id);
      const impact = this.sim.predictImpact(arrow);
      if (impact?.zone !== "body") continue;

      const me = this.sim.fighters[this.side];
      // Don't abandon an attack that's more than half drawn, or another intercept.
      const busy = this.plan !== null && (this.plan.intercept || this.plan.left < this.plan.total / 2);
      const free = !busy && me.nock <= 0;
      if (free && this.rng() < this.difficulty.interceptChance) {
        const shot = solveIntercept(this.sim, this.side, arrow, INTERCEPT_DRAW_STEPS);
        if (shot) {
          // Fires on the INTERCEPT_DRAW_STEPS-th update from now (this one included).
          const total = (INTERCEPT_DRAW_STEPS + 0.5) * STEP;
          this.plan = { ...shot, left: total, total, intercept: true };
          me.move = 0;
          continue;
        }
      }
      if (this.dodge) continue;
      if (this.rng() < this.difficulty.dodge) this.dodge = this.planDodge(arrow, impact.time);
    }
    if (this.seen.size > 200) this.seen.clear();
  }

  /** Astras left of one kind. */
  private left(id: AstraId): number {
    return ASTRA[id].uses - (this.used[id] ?? 0);
  }

  /** The player's astra being invoked, or in flight. */
  private foeThreat(): { astra: AstraId; flying: Arrow | null } | null {
    const foe = this.sim.fighters[opponentOf(this.side)];
    const flying = this.sim.arrows.find((a) => a.side === foe.side && a.astra);
    if (flying?.astra) return { astra: flying.astra, flying };
    return foe.invoking ? { astra: foe.invoking.astra, flying: null } : null;
  }

  /**
   * The attack astra he would spend to stop a mighty one he has no counter
   * for: the least of those left. Never his Brahmastra; nor does he stop
   * Arjuna's with a lesser one where nothing else could fell him (rules.ts).
   */
  private blockFor(astra: AstraId): AstraId | undefined {
    if (powerOf(astra) < 2 || (astra === "brahma" && this.sim.rules.warded === this.side)) return undefined;
    return this.kit.attacks.find((id) => id !== "brahma" && collide(id, astra) && this.left(id) > 0);
  }

  /** Answer the player's astras with counters, or stop them with astras of his own, and submit to a Narayanastra. */
  private watchForAstras(): void {
    const foe = this.sim.fighters[opponentOf(this.side)];
    const me = this.sim.fighters[this.side];
    // One roll per astra the player starts to invoke, and per astra loosed.
    const keys: [string, AstraId][] = [];
    const invoking = foe.invoking && foe.invoking.progress > 0.35 ? foe.invoking.astra : null;
    if (invoking && invoking !== this.foeWasInvoking) keys.push([`i${this.sim.time}`, invoking]);
    this.foeWasInvoking = invoking;
    for (const a of this.sim.arrows) if (a.side === foe.side && a.astra) keys.push([`a${a.id}`, a.astra]);

    for (const [key, astra] of keys) {
      if (this.weighed.has(key)) continue;
      this.weighed.add(key);
      if (astra === "narayana") {
        // "Only those who laid down their arms were spared."
        if (this.rng() < this.difficulty.dodge) this.submitUntil = this.sim.time + 3.2;
        continue;
      }
      if (this.invoke || me.disarm > 0) continue;
      const counter = this.kit.counters.find((c) => counters(c, astra) && this.left(c) > 0);
      const answer = counter ?? this.blockFor(astra);
      if (!answer || this.rng() >= this.difficulty.interceptChance * (counter ? 1 : AI_BLOCK_WILL)) continue;
      this.plan = null;
      this.invoke = { astra: answer, left: ASTRA[answer].mantra * 0.9, total: ASTRA[answer].mantra * 0.9, against: astra, hold: COUNTER_HOLD };
    }
    if (this.weighed.size > 200) this.weighed.clear();
  }

  private breakMantra(): void {
    const me = this.sim.fighters[this.side];
    if (this.invoke) {
      this.invoke = null;
      me.draw = null;
      this.cooldown = this.difficulty.shotInterval * 0.6;
    }
    me.invoking = null;
  }

  /** Stand, draw fully on the player's heart and gather the mantra; then loose. */
  private invoking(dt: number): void {
    const inv = this.invoke!;
    const me = this.sim.fighters[this.side];
    me.move = 0;
    if (me.recoil > BREAKS_MANTRA || me.disarm > 0) {
      this.breakMantra(); // struck while invoking: the mantra breaks
      return;
    }
    const aim = this.astraAim(0);
    inv.left -= dt;
    const progress = 1 - Math.max(0, inv.left) / inv.total;
    me.draw = { angle: aim.angle, power: Math.min(1, progress * 3) };
    me.invoking = { astra: inv.astra, progress };
    if (inv.left > 0 || me.nock > 0) return;

    let shot: { angle: number; speed?: number } | null = null;
    if (inv.against) {
      // Loose it only once the astra it is to meet is in the air: a counter seeks it out, any other must be aimed at it.
      const threat = this.foeThreat();
      const target = threat && (threat.astra === inv.against || counters(inv.astra, threat.astra)) ? threat : null;
      if (target?.flying) shot = counters(inv.astra, target.astra) ? aim : solveIntercept(this.sim, this.side, target.flying, 0);
      if (!shot) {
        inv.hold -= dt;
        if (!target || inv.hold <= 0) this.breakMantra();
        return;
      }
    }
    if (inv.astra === "brahma" && !inv.against && me.score < this.sim.rules.brahmaAfter) {
      this.breakMantra();
      return;
    }
    shot ??= this.astraAim(0.7);
    if (this.sim.fire(this.side, shot.angle, shot.speed ?? MAX_SPEED, inv.astra)) this.used[inv.astra] = (this.used[inv.astra] ?? 0) + 1;
    this.invoke = null;
    me.invoking = null;
    me.draw = null;
    this.cooldown = this.difficulty.shotInterval * (0.8 + 0.4 * this.rng());
  }

  /** Sometimes a ready attack becomes an astra. */
  private maybeInvoke(): boolean {
    const me = this.sim.fighters[this.side];
    const ready = this.kit.attacks.filter(
      (id) => this.left(id) > 0 && (id !== "brahma" || me.score >= this.sim.rules.brahmaAfter),
    );
    if (!ready.length || this.rng() >= AI_ASTRA_CHANCE) return false;
    const astra = ready[Math.floor(this.rng() * ready.length)];
    const total = ASTRA[astra].mantra + AI_ASTRA_TELL;
    this.invoke = { astra, left: total, total, against: null, hold: 0 };
    return true;
  }

  /**
   * Try driving back, then forward, until the arrow lands; keep the first
   * direction in which it would miss the body. Null if no escape.
   */
  private planDodge(arrow: Arrow, eta: number): { dir: number; left: number } | null {
    const me = this.sim.fighters[this.side];
    for (const dir of [-me.facing, me.facing]) {
      const ghost = { ...me, move: dir };
      for (let t = 0; t < eta; t += STEP) driveChariot(ghost, STEP, this.sim.earthSplitAt !== null);
      const impact = this.sim.predictImpact(arrow, 3, STEP, ghost.x);
      if (impact?.zone !== "body") return { dir, left: eta + 0.1 };
    }
    return null;
  }

  private drive(dt: number): void {
    const me = this.sim.fighters[this.side];
    if (this.plan?.intercept) {
      me.move = 0; // stand and aim
      return;
    }
    if (this.dodge) {
      me.move = this.dodge.dir;
      this.dodge.left -= dt;
      if (this.dodge.left <= 0) this.dodge = null;
      return;
    }
    this.wanderTimer -= dt;
    if (this.wanderTimer <= 0) {
      const { min, max } = trackOf(this.side, this.sim.earthSplitAt !== null);
      this.wanderTarget = min + this.rng() * (max - min);
      this.wanderTimer = 2 + this.rng() * 3;
    }
    const gap = this.wanderTarget - me.x;
    me.move = Math.abs(gap) > 10 ? Math.sign(gap) * WANDER_SPEED : 0;
  }

  private shoot(dt: number): void {
    const me = this.sim.fighters[this.side];
    if (this.plan) {
      this.plan.left -= dt;
      const progress = 1 - Math.max(0, this.plan.left) / this.plan.total;
      me.draw = { angle: this.plan.angle, power: progress * powerForSpeed(this.plan.speed) };
      if (this.plan.left <= 0) {
        this.sim.fire(this.side, this.plan.angle, this.plan.speed);
        me.draw = null;
        // Intercepts are defence: they don't delay the next attack.
        if (!this.plan.intercept) this.cooldown = this.difficulty.shotInterval * (0.8 + 0.4 * this.rng());
        this.plan = null;
      }
      return;
    }
    this.cooldown -= dt;
    if (this.cooldown <= 0 && this.sim.canFire(this.side)) {
      if (this.maybeInvoke()) return;
      this.plan = { ...this.chooseShot(), left: AI_DRAW_TIME, total: AI_DRAW_TIME, intercept: false };
    }
  }

  /** A full-draw shot on the player's heart (astras fly at full speed), with some aim error. */
  private astraAim(errorScale: number): { angle: number } {
    const me = this.sim.fighters[this.side];
    const foe = this.sim.fighters[opponentOf(this.side)];
    const from = shoulderOf(this.side, me.x);
    const to = aimPointOf(foe.side, foe.x);
    const angle = solveAim(from.x, from.y, to.x, to.y, MAX_SPEED, this.sim.air) ?? Math.PI + 0.1;
    if (errorScale === 0) return { angle };
    return { angle: angle + (gaussian(this.rng) * this.difficulty.aimErrorDeg * errorScale * Math.PI) / 180 };
  }

  /** Solution for the target (led if the difficulty allows), plus aim error (scaled by `errorScale`). */
  chooseShot(errorScale = 1): { angle: number; speed: number } {
    const me = this.sim.fighters[this.side];
    const foe = this.sim.fighters[opponentOf(this.side)];
    const from = shoulderOf(this.side, me.x);
    let speed = 720 + this.rng() * 200;
    const air = this.sim.air;
    const solve = (tx: number) => {
      const to = aimPointOf(foe.side, tx);
      return solveAim(from.x, from.y, to.x, to.y, speed, air);
    };

    let angle = solve(foe.x);
    if (angle === null) {
      speed = MAX_SPEED;
      angle = solve(foe.x) ?? -Math.PI / 4;
    }
    if (this.difficulty.leads && foe.vx !== 0) {
      // Fire where the target will be: x + vx·(flight time + time left to draw).
      const flight = Math.abs(aimPointOf(foe.side, foe.x).x - from.x) / Math.abs(speed * Math.cos(angle));
      const ahead = foe.x + foe.vx * (flight + AI_DRAW_TIME);
      const { min, max } = trackOf(foe.side, this.sim.earthSplitAt !== null);
      angle = solve(Math.min(max, Math.max(min, ahead))) ?? angle;
    }
    if (errorScale === 0) return { angle, speed };
    const error = (gaussian(this.rng) * this.difficulty.aimErrorDeg * errorScale * Math.PI) / 180;
    return { angle: angle + error, speed };
  }
}
