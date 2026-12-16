import type { Difficulty } from "../data/difficulty";
import { gaussian, type Rng } from "../engine/rng";
import { solveAim } from "./ballistics";
import { solveIntercept } from "./intercept";
import { TRACK, aimPointOf, shoulderOf, type Side } from "./layout";
import { DuelSim, MAX_SPEED, driveChariot, opponentOf, powerForSpeed, type Arrow } from "./sim";

/** How long the AI visibly draws before releasing — gives the player a tell. */
export const AI_DRAW_TIME = 0.55;
/** Quick draw used to shoot down an incoming arrow, in simulation steps. */
export const INTERCEPT_DRAW_STEPS = 14;
const STEP = 1 / 60;

/** Wandering uses part of the chariot's top speed. */
const WANDER_SPEED = 0.45;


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

  constructor(
    private readonly sim: DuelSim,
    private readonly side: Side,
    private readonly difficulty: Difficulty,
    private readonly rng: Rng,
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
      me.move = 0;
      return;
    }
    this.watchForThreats();
    this.drive(dt);
    if (me.disarm > 0) {
      this.plan = null; // can't draw a burning or sodden bow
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

  /**
   * Try driving back, then forward, until the arrow lands; keep the first
   * direction in which it would miss the body. Null if no escape.
   */
  private planDodge(arrow: Arrow, eta: number): { dir: number; left: number } | null {
    const me = this.sim.fighters[this.side];
    for (const dir of [-me.facing, me.facing]) {
      const ghost = { ...me, move: dir };
      for (let t = 0; t < eta; t += STEP) driveChariot(ghost, STEP);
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
      const { min, max } = TRACK[this.side];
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
      this.plan = { ...this.chooseShot(), left: AI_DRAW_TIME, total: AI_DRAW_TIME, intercept: false };
    }
  }

  /** Solution for the target (led if the difficulty allows), plus aim error. */
  chooseShot(): { angle: number; speed: number } {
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
      const { min, max } = TRACK[foe.side];
      angle = solve(Math.min(max, Math.max(min, ahead))) ?? angle;
    }
    const error = (gaussian(this.rng) * this.difficulty.aimErrorDeg * Math.PI) / 180;
    return { angle: angle + error, speed };
  }
}
