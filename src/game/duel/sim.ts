import { integrate, velocityFromAngle } from "./ballistics";
import { sweep } from "./collision";
import {
  CHARIOT_X,
  FACING,
  GROUND_Y,
  STAGE_W,
  hitShapesOf,
  shoulderOf,
  type HitShape,
  type HitZone,
  type Side,
} from "./layout";

export const GRAVITY = 650; // px/s²
export const MIN_SPEED = 420; // px/s at the lightest draw (falls short of the enemy)
export const MAX_SPEED = 1100; // px/s at full draw
export const NOCK_TIME = 0.6; // s between shots
export const HITS_TO_WIN = 5;
const MAX_STUCK = 80;

export function speedForPower(power: number): number {
  return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * Math.min(1, Math.max(0, power));
}

export function powerForSpeed(speed: number): number {
  return (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED);
}

export function opponentOf(side: Side): Side {
  return side === "player" ? "enemy" : "player";
}

export interface Arrow {
  id: number;
  side: Side;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** An arrow embedded in something. Position is relative to the chariot it hit (or absolute for ground). */
export interface StuckArrow {
  on: Side | "ground";
  dx: number;
  y: number;
  angle: number;
}

export interface Fighter {
  side: Side;
  x: number;
  facing: 1 | -1;
  /** Body hits landed on the opponent. */
  score: number;
  /** Seconds until the next arrow is nocked. 0 = ready. */
  nock: number;
  /** Seconds left of the hit-reaction animation. */
  recoil: number;
  /** Current bow draw, for rendering. null when not drawing. */
  draw: { angle: number; power: number } | null;
  shots: number;
}

export type SimEvent =
  | { type: "shot"; side: Side }
  | { type: "hit"; shooter: Side; zone: HitZone | "ground"; x: number; y: number; angle: number }
  | { type: "score"; player: number; enemy: number }
  | { type: "won"; winner: Side };

interface PendingHit {
  arrow: Arrow;
  t: number;
  zone: HitZone | "ground" | "gone";
  x: number;
  y: number;
}

/**
 * Pure duel simulation: no rendering, no input, no randomness.
 * Controllers (player input, AI) call fire(); step() advances physics and rules.
 */
export class DuelSim {
  readonly fighters: Record<Side, Fighter>;
  arrows: Arrow[] = [];
  stuck: StuckArrow[] = [];
  winner: Side | null = null;
  time = 0;
  /** Events since the last drain(). */
  private events: SimEvent[] = [];
  private nextId = 1;
  private readonly shapes: Record<Side, HitShape[]>;

  constructor(readonly hitsToWin = HITS_TO_WIN) {
    const fighter = (side: Side): Fighter => ({
      side,
      x: CHARIOT_X[side],
      facing: FACING[side],
      score: 0,
      nock: 0,
      recoil: 0,
      draw: null,
      shots: 0,
    });
    this.fighters = { player: fighter("player"), enemy: fighter("enemy") };
    this.shapes = { player: hitShapesOf("player"), enemy: hitShapesOf("enemy") };
  }

  canFire(side: Side): boolean {
    return this.winner === null && this.fighters[side].nock <= 0;
  }

  /** Loose an arrow. angle is a world angle; speed in px/s. Returns false if not ready. */
  fire(side: Side, angle: number, speed: number): boolean {
    if (!this.canFire(side)) return false;
    const f = this.fighters[side];
    const s = shoulderOf(side);
    this.arrows.push({ id: this.nextId++, side, x: s.x, y: s.y, ...velocityFromAngle(angle, speed) });
    f.nock = NOCK_TIME;
    f.shots++;
    this.events.push({ type: "shot", side });
    return true;
  }

  step(dt: number): void {
    this.time += dt;
    for (const f of Object.values(this.fighters)) {
      f.nock = Math.max(0, f.nock - dt);
      f.recoil = Math.max(0, f.recoil - dt);
    }

    const hits: PendingHit[] = [];
    for (const a of this.arrows) {
      const px = a.x;
      const py = a.y;
      integrate(a, dt, GRAVITY);
      const hit = this.collide(a, px, py);
      if (hit) hits.push(hit);
    }

    // Resolve in order of arrival so simultaneous hits are fair.
    hits.sort((p, q) => p.t - q.t);
    const removed = new Set<number>();
    for (const h of hits) {
      removed.add(h.arrow.id);
      if (h.zone !== "gone") this.resolve({ ...h, zone: h.zone });
    }
    if (removed.size) this.arrows = this.arrows.filter((a) => !removed.has(a.id));
  }

  /** Take the events produced since the last call. */
  drain(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private collide(a: Arrow, px: number, py: number): PendingHit | null {
    let best: PendingHit | null = null;
    const consider = (t: number | null, zone: PendingHit["zone"]) => {
      if (t !== null && (best === null || t < best.t)) {
        best = { arrow: a, t, zone, x: px + (a.x - px) * t, y: py + (a.y - py) * t };
      }
    };
    // Arrows never strike their own side.
    for (const { zone, shape } of this.shapes[opponentOf(a.side)]) {
      consider(sweep(px, py, a.x, a.y, shape), zone);
    }
    if (a.y >= GROUND_Y) consider(Math.max(0, (GROUND_Y - py) / (a.y - py)), "ground");
    if (a.x < -200 || a.x > STAGE_W + 200) consider(1, "gone");
    return best;
  }

  private resolve(h: PendingHit & { zone: HitZone | "ground" }): void {
    const { arrow, zone, x, y } = h;
    const angle = Math.atan2(arrow.vy, arrow.vx);
    const target = opponentOf(arrow.side);

    this.stuck.push(
      zone === "ground"
        ? { on: "ground", dx: x, y, angle }
        : { on: target, dx: x - this.fighters[target].x, y, angle },
    );
    if (this.stuck.length > MAX_STUCK) this.stuck.shift();
    this.events.push({ type: "hit", shooter: arrow.side, zone, x, y, angle });

    if (zone !== "body" || this.winner !== null) return;
    const shooter = this.fighters[arrow.side];
    shooter.score++;
    this.fighters[target].recoil = 0.35;
    this.events.push({ type: "score", player: this.fighters.player.score, enemy: this.fighters.enemy.score });
    if (shooter.score >= this.hitsToWin) {
      this.winner = arrow.side;
      for (const f of Object.values(this.fighters)) f.draw = null;
      this.events.push({ type: "won", winner: arrow.side });
    }
  }
}
