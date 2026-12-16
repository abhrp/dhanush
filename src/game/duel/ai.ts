import type { Difficulty } from "../data/difficulty";
import { gaussian, type Rng } from "../engine/rng";
import { aimAngle } from "./ballistics";
import { aimPointOf, shoulderOf, type Side } from "./layout";
import { DuelSim, GRAVITY, MAX_SPEED, opponentOf, powerForSpeed } from "./sim";

/** How long the AI visibly draws before releasing — gives the player a tell. */
export const AI_DRAW_TIME = 0.55;

/**
 * M1 opponent: aims at the player's torso with Gaussian error and shoots on
 * a jittered timer. Intercepts, dodging and astras come in M2/M3.
 */
export class AiArcher {
  private cooldown: number;
  private plan: { angle: number; speed: number; left: number } | null = null;

  constructor(
    private readonly sim: DuelSim,
    private readonly side: Side,
    private readonly difficulty: Difficulty,
    private readonly rng: Rng,
  ) {
    // Opening shot comes a little sooner than the usual interval.
    this.cooldown = difficulty.shotInterval * (0.4 + 0.3 * rng());
  }

  update(dt: number): void {
    const me = this.sim.fighters[this.side];
    if (this.sim.winner) {
      this.plan = null;
      return;
    }

    if (this.plan) {
      this.plan.left -= dt;
      const progress = 1 - Math.max(0, this.plan.left) / AI_DRAW_TIME;
      me.draw = { angle: this.plan.angle, power: progress * powerForSpeed(this.plan.speed) };
      if (this.plan.left <= 0) {
        this.sim.fire(this.side, this.plan.angle, this.plan.speed);
        me.draw = null;
        this.plan = null;
        this.cooldown = this.difficulty.shotInterval * (0.8 + 0.4 * this.rng());
      }
      return;
    }

    this.cooldown -= dt;
    if (this.cooldown <= 0 && this.sim.canFire(this.side)) {
      this.plan = { ...this.chooseShot(), left: AI_DRAW_TIME };
    }
  }

  /** Perfect solution for the current target, plus aim error. */
  chooseShot(): { angle: number; speed: number } {
    const from = shoulderOf(this.side);
    const to = aimPointOf(opponentOf(this.side));
    let speed = 720 + this.rng() * 200;
    let angle = aimAngle(from.x, from.y, to.x, to.y, speed, GRAVITY);
    if (angle === null) {
      speed = MAX_SPEED;
      angle = aimAngle(from.x, from.y, to.x, to.y, speed, GRAVITY) ?? -Math.PI / 4;
    }
    const error = (gaussian(this.rng) * this.difficulty.aimErrorDeg * Math.PI) / 180;
    return { angle: angle + error, speed };
  }
}
