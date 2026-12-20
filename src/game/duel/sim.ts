import { ASTRA, collide, counters, type AstraId } from "../data/astras";
import { integrate, velocityFromAngle, type Air } from "./ballistics";
import { sweep } from "./collision";
import { CALM, type Wind } from "./wind";
import {
  FACING,
  GROUND_Y,
  LOCAL,
  STAGE_W,
  START_X,
  CHASM_HALF,
  CHASM_X,
  trackOf,
  aimPointOf,
  hitShapesOf,
  shoulderOf,
  type HitShape,
  type HitZone,
  type Side,
} from "./layout";
import { COMMON_RULES, type DuelRules } from "./rules";

export const GRAVITY = 650; // px/s²
/** Quadratic air drag: about 70 px/s² of slowing at full draw speed. */
export const DRAG = 6e-5;
export const MIN_SPEED = 420; // px/s at the lightest draw (falls short of the enemy)
export const MAX_SPEED = 1100; // px/s at full draw
export const NOCK_TIME = 0.6; // s between shots
export const CHARIOT_MAX_SPEED = 200; // px/s, with the full team
export const CHARIOT_ACCEL = 900; // px/s² while driving
export const CHARIOT_BRAKE = 1100; // px/s² when the reins are released

/**
 * How a chariot drives with each size of team (I5): fewer horses pull it
 * slower, get it going more sluggishly, and the dead weight drags it to a
 * stop sooner. With none it is stranded (no driving at all) and a shove
 * grinds out fast. Indexed by horses left.
 */
export const TEAM_DRIVE: readonly { max: number; accel: number; drag: number }[] = [
  { max: 0, accel: 0, drag: 1600 },
  { max: 90, accel: 350, drag: 1600 },
  { max: 130, accel: 520, drag: 1400 },
  { max: 165, accel: 700, drag: 1250 },
  { max: CHARIOT_MAX_SPEED, accel: CHARIOT_ACCEL, drag: CHARIOT_BRAKE },
];
/** How far back (px) the blast of two Brahmastras meeting throws each chariot, at least: more than any is past the chasm's edge. */
export const BLAST_THROW = 80;
/** A chariot still on ground the chasm takes is carried off it at least this fast (px/s). */
const CRUMBLE_SPEED = 80;
/** How far below the ground (px) an arrow falling into the chasm is seen. */
const CHASM_FALL = 60;
/** A horse falling jolts the chariot: it keeps only this much of its speed. */
export const HORSE_LURCH = 0.7;

/** This chariot's driving, by its team. */
export function driveOf(f: Pick<Fighter, "horses">): (typeof TEAM_DRIVE)[number] {
  return TEAM_DRIVE[Math.max(0, Math.min(TEAM_DRIVE.length - 1, f.horses))];
}
const MAX_STUCK = 80;
/**
 * The team: four horses. The first HORSE_GRACE arrows into the team only
 * wound; the next and every one after it kills a horse, down to none, when
 * the chariot is stranded (the user's rule, 18 Dec 2026). The same for every
 * chariot, Arjuna's included.
 */
export const TEAM_SIZE = 4;
export const HORSE_GRACE = 4;
/**
 * Arrows that miss (in the ground, the car, the wheel, the horses) stay a
 * moment, so the miss reads, then fade and are gone; only arrows in an
 * archer's body stay. Sim seconds, so slow motion slows them too.
 */
export const MISS_LINGER = 0.8;
export const MISS_FADE = 0.4;
/** How far (px) a ground arrow sinks into the earth as it fades. */
export const MISS_SINK = 4;

/**
 * An arrow in an archer's body stays ARROW_LODGE seconds (the hit and the
 * recoil read), then works loose: it tips away, drops past the open back of
 * the car and lands on the ground behind the wheel, where it lies and fades
 * like a miss. The deciding arrow stays in the archer it felled.
 */
export const ARROW_LODGE = 0.3;
const DROP_UP = 90; // px/s: it springs out a little as it works loose…
const DROP_BACK = 110; // …and away toward the back of the car (clear of it by the ground)
const DROP_GRAVITY = 900;
/** How long a ground arrow that fell from an archer bounces, and how high (px). */
export const FELL_BOUNCE = { time: 0.2, height: 5 };
const FELL_Y = 2; // lies just below the ground line, in front of the stains

/** The arrow that decided the duel stays in the archer it felled. */
function decides(s: StuckArrow, f: Fighter): boolean {
  return f.fallenAt !== null && s.at === f.fallenAt;
}

/** Seconds from working loose to landing, for a body arrow lodged at height `s.y`. */
export function dropTime(s: StuckArrow): number {
  const h = Math.max(0, GROUND_Y + FELL_Y - s.y);
  return (DROP_UP + Math.sqrt(DROP_UP * DROP_UP + 2 * DROP_GRAVITY * h)) / DROP_GRAVITY;
}

/** Whether a body arrow is still in the body at `time` (else falling or fallen). */
export function lodged(s: StuckArrow, f: Fighter, time: number): boolean {
  return !s.dropped && (time - s.at < ARROW_LODGE || decides(s, f));
}

/** The angle a fallen arrow lies at: flat, pointing the way it was nearer to, its tip a touch down. */
function lyingAngle(s: StuckArrow): number {
  return Math.cos(s.angle) >= 0 ? 0.08 : Math.PI - 0.08;
}

/**
 * A falling body arrow's world position and angle at `time`, or null when it
 * is not falling. While it falls it keeps the chariot's motion (it left a
 * moving car), so it is placed from the fighter's current x.
 */
export function looseArrow(s: StuckArrow, f: Fighter, time: number): { x: number; y: number; angle: number } | null {
  if (s.zone !== "body" || s.on === "ground" || lodged(s, f, time)) return null;
  const t = time - s.at - ARROW_LODGE;
  const T = dropTime(s);
  if (t >= T || s.dropped) return null;
  const k = t / T;
  const ease = k * k * (3 - 2 * k);
  let turn = lyingAngle(s) - s.angle;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // the short way round
  return {
    x: f.x + s.dx - f.facing * DROP_BACK * t,
    y: s.y - DROP_UP * t + 0.5 * DROP_GRAVITY * t * t,
    angle: s.angle + turn * ease,
  };
}

/** How high (px) a fallen arrow is off the ground at `time`: one small bounce as it lands. */
export function fellBounce(s: StuckArrow, time: number): number {
  const t = time - s.at;
  return s.fell && t < FELL_BOUNCE.time ? FELL_BOUNCE.height * Math.sin((Math.PI * t) / FELL_BOUNCE.time) : 0;
}

/** How visible a stuck arrow is at `time`: 1 while it lingers, then down to 0. Body arrows stay at 1. */
export function stuckFade(s: StuckArrow, time: number): number {
  if (s.zone === "body") return 1;
  return Math.max(0, Math.min(1, 1 - (time - s.at - MISS_LINGER) / MISS_FADE));
}
/** Two arrows whose tips pass this close destroy each other. */
export const CLASH_RADIUS = 14;

/** Astra timings (s) and strengths. */
export const AGNEYA_BURN = 2;
export const VARUNA_SOAK = 4;
export const VAYAVYA_STUN = 1.5;
export const VAYAVYA_PUSH = 650; // px/s, away from the shooter
export const VAYAVYA_WIND = 260; // px/s² at the shooter's back
export const VAYAVYA_WIND_TIME = 6;
export const SAMMOHANA_TRANCE = 5;
export const NAGA_TURN = 2.2; // rad/s while seeking the head
export const NAGA_SEEK_RANGE = 320; // px before the head where it starts to seek
export const AINDRA_SPLIT_AT = 0.45; // fraction of the gap between chariots
export const AINDRA_SHARDS = [-3, -2, -1, 1, 2, 3].map((k) => (k * 1.6 * Math.PI) / 180);
export const NARAYANA_DISCS = 12;
export const NARAYANA_EVERY = 0.15; // s between discs
/** Two divine arrows passing this close meet. */
export const ASTRA_CLASH_RADIUS = 30;
/** How hard a counter-astra turns toward the astra it answers (rad/s). */
export const COUNTER_TURN = 9;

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
  /** An astra: bursts with its power where it lands. */
  astra?: AstraId;
  /** Born of an astra (shards, discs): for looks and sounds. */
  from?: AstraId;
  /** Divine arrows can't be cut down: ordinary arrows that meet them burn up. */
  divine?: boolean;
  /** Aindrastra has already split. */
  split?: boolean;
  /** For shards and discs: the id of the astra they came from. */
  origin?: number;
}

/** An arrow embedded in something. Position is relative to the chariot it hit (or absolute for ground). */
export interface StuckArrow {
  on: Side | "ground";
  zone: HitZone | "ground";
  dx: number;
  y: number;
  angle: number;
  /** Sim time it struck, for wounds that bleed over time. */
  at: number;
  /** A body arrow that has worked loose and fallen: only its wound is left. */
  dropped?: boolean;
  /** A ground arrow that fell from an archer: it lies flat and bounces once as it lands. */
  fell?: boolean;
  /** Who loosed it, for its fletching (set on arrows that fell from an archer). */
  by?: Side;
}

export interface Fighter {
  side: Side;
  /** Chariot centre. */
  x: number;
  vx: number;
  /** Driving intent, -1 (left) … 1 (right). Set by the controller each step. */
  move: number;
  /** Wheel rotation in radians, for rendering. */
  wheel: number;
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
  /** Sim time this archer fell (took the deciding hit), or null. */
  fallenAt: number | null;
  /** Horses still in the team (4 to start, 0 stranded), and arrows the team has taken. */
  horses: number;
  horseHits: number;
  /** Seconds left in a trance or stun: can't shoot or drive. */
  stun: number;
  /** Seconds left unable to shoot (burning, soaked bowstring, laid-down arms). */
  disarm: number;
  /** The astra behind the current stun/disarm, for looks. */
  afflicted: AstraId | null;
  /** An astra being invoked (set by the controller), for the other side to see. */
  invoking: { astra: AstraId; progress: number } | null;
}

export type SimEvent =
  | { type: "shot"; side: Side; astra?: AstraId }
  /** glance: it struck his body but drew no blood (rules.ts strikesPerBlood), and broke on the armour. */
  | { type: "hit"; shooter: Side; zone: HitZone | "ground"; x: number; y: number; angle: number; from?: AstraId; glance?: boolean }
  /** burn: an ordinary arrow burned up against a divine one (the divine one flies on). */
  | { type: "clash"; x: number; y: number; burn?: boolean }
  /** split: Aindrastra multiplies; burst: an astra lands (struck = its power took him). */
  | { type: "astra"; side: Side; astra: AstraId; phase: "split" | "burst"; x: number; y: number; struck: boolean }
  /** `by` (loosed by `side`) met and destroyed the opponent's `astra` in the air. */
  | { type: "countered"; side: Side; by: AstraId; astra: AstraId; x: number; y: number }
  /** Two astras, neither the other's counter, met and destroyed each other in the air. */
  | { type: "astraClash"; player: AstraId; enemy: AstraId; x: number; y: number }
  /** Two Brahmastras met: the blast throws both chariots back and the earth splits between them (follows their `countered`). */
  | { type: "cataclysm"; x: number; y: number }
  | { type: "score"; player: number; enemy: number }
  /** An arrow into `side`'s team: `killed` if a horse fell, and how many are `left`. */
  | { type: "horse"; side: Side; killed: boolean; left: number }
  /** A strike that would have felled `side`, whom no arrow can fell (rules.ts warded). */
  | { type: "warded"; side: Side }
  /** `side`'s Brahmastra was lost, and comes back after `strikes` more (rules.ts brahmaReturns); then, it has. */
  | { type: "brahmaLost"; side: Side; strikes: number }
  | { type: "brahmaBack"; side: Side }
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
  /** The astra that ended the duel by its own power, not by the count of strikes. */
  felledBy: AstraId | null = null;
  time = 0;
  /** Sim time two Brahmastras met and the earth split, or null. It stays split for the rest of the duel. */
  earthSplitAt: number | null = null;
  /** Strikes still to land before a lost Brahmastra comes back (rules.ts brahmaReturns), or null if none is lost. */
  brahmaOwed: number | null = null;
  /** Events since the last drain(). */
  private events: SimEvent[] = [];
  private nextId = 1;
  private shapes: Record<Side, HitShape[]>;
  /** Arrows leaving the field this step. */
  private removed = new Set<number>();
  /** Arrows born this step (added after it). */
  private born: Arrow[] = [];
  /** Narayanastra discs still to fall. */
  private rain: { side: Side; at: number; x: number; i: number; origin: number }[] = [];
  /** A wind sent by Vayavyastra, on top of the weather. */
  private windBoost: { value: number; until: number } | null = null;
  /** Body hits counted so far from each astra's shards or discs, by origin id. */
  private spawnHits = new Map<number, number>();

  constructor(
    readonly rules: DuelRules = COMMON_RULES,
    readonly wind: Wind = CALM,
  ) {
    const fighter = (side: Side): Fighter => ({
      side,
      x: START_X[side],
      vx: 0,
      move: 0,
      wheel: 0,
      facing: FACING[side],
      score: 0,
      nock: 0,
      recoil: 0,
      draw: null,
      shots: 0,
      fallenAt: null,
      horses: TEAM_SIZE,
      horseHits: 0,
      stun: 0,
      disarm: 0,
      afflicted: null,
      invoking: null,
    });
    this.fighters = { player: fighter("player"), enemy: fighter("enemy") };
    this.shapes = this.computeShapes();
  }

  private computeShapes(): Record<Side, HitShape[]> {
    return {
      player: hitShapesOf("player", this.fighters.player.x, this.fighters.player.horses),
      enemy: hitShapesOf("enemy", this.fighters.enemy.x, this.fighters.enemy.horses),
    };
  }

  /** Current hit shapes of one side (world space). */
  shapesOf(side: Side): readonly HitShape[] {
    return this.shapes[side];
  }

  /** The air right now: gravity, drag and the current wind. */
  get air(): Air {
    return { gravity: GRAVITY, drag: DRAG, wind: this.wind.at(this.time) + this.boost() };
  }

  /** Vayavyastra's wind: full strength, easing off over its last 1.5 s. */
  private boost(): number {
    const b = this.windBoost;
    if (!b || this.time >= b.until) return 0;
    return b.value * Math.min(1, (b.until - this.time) / 1.5);
  }

  canFire(side: Side): boolean {
    const f = this.fighters[side];
    return this.winner === null && f.nock <= 0 && f.stun <= 0 && f.disarm <= 0;
  }

  /** Loose an arrow (or an astra). angle is a world angle; speed in px/s. Returns false if not ready. */
  fire(side: Side, angle: number, speed: number, astra?: AstraId): boolean {
    if (!this.canFire(side)) return false;
    const f = this.fighters[side];
    const s = shoulderOf(side, f.x);
    const arrow: Arrow = { id: this.nextId++, side, x: s.x, y: s.y, ...velocityFromAngle(angle, speed) };
    if (astra) Object.assign(arrow, { astra, from: astra, divine: true });
    this.arrows.push(arrow);
    f.nock = NOCK_TIME;
    f.shots++;
    this.events.push(astra ? { type: "shot", side, astra } : { type: "shot", side });
    return true;
  }

  step(dt: number): void {
    const air = this.air;
    this.time += dt;
    this.dropArrows();
    if (this.stuck.some((s) => stuckFade(s, this.time) <= 0)) this.stuck = this.stuck.filter((s) => stuckFade(s, this.time) > 0);
    for (const f of Object.values(this.fighters)) {
      f.nock = Math.max(0, f.nock - dt);
      f.recoil = Math.max(0, f.recoil - dt);
      f.stun = Math.max(0, f.stun - dt);
      f.disarm = Math.max(0, f.disarm - dt);
      if (f.stun > 0) {
        f.move = 0;
        f.draw = null;
      }
      if (f.disarm > 0) f.draw = null;
      if (f.stun > 0 || f.disarm > 0) f.invoking = null;
      if (f.stun <= 0 && f.disarm <= 0) f.afflicted = null;
      driveChariot(f, dt, this.earthSplitAt !== null);
    }
    this.shapes = this.computeShapes();
    this.letRainFall();

    const prev = new Map<number, { x: number; y: number }>();
    for (const a of this.arrows) {
      prev.set(a.id, { x: a.x, y: a.y });
      if (a.astra === "naga" || a.astra === "anjalika") this.seekHead(a, dt);
      if (a.astra && ASTRA[a.astra].counters) this.seekAstra(a, dt);
      integrate(a, dt, air);
      if (a.astra === "aindra" && !a.split) this.maybeSplit(a);
    }

    // Arrows cutting arrows: resolved first, earliest meeting wins. A divine
    // arrow burns through an ordinary one and flies on.
    const removed = (this.removed = new Set<number>());
    for (const c of this.findClashes(prev)) {
      if (removed.has(c.a.id) || removed.has(c.b.id)) continue;
      if (c.a.divine && c.b.divine) {
        // Two astras meet: both are destroyed. Shards and discs, and the Narayanastra, fly on.
        const [mine, his] = [c.a.astra, c.b.astra]; // (a is the player's: findClashes)
        if (!mine || !his || !collide(mine, his)) continue;
        this.destroyAstra(c.a);
        this.destroyAstra(c.b);
        if (counters(mine, his)) this.events.push({ type: "countered", side: c.a.side, by: mine, astra: his, x: c.x, y: c.y });
        else if (counters(his, mine)) this.events.push({ type: "countered", side: c.b.side, by: his, astra: mine, x: c.x, y: c.y });
        else this.events.push({ type: "astraClash", player: mine, enemy: his, x: c.x, y: c.y });
        if (mine === "brahma" && his === "brahma") this.splitEarth(c.x, c.y);
        continue;
      }
      const burn = !!(c.a.divine || c.b.divine);
      if (!c.a.divine) removed.add(c.a.id);
      if (!c.b.divine) removed.add(c.b.id);
      this.events.push(burn ? { type: "clash", x: c.x, y: c.y, burn } : { type: "clash", x: c.x, y: c.y });
    }

    const hits: PendingHit[] = [];
    for (const a of this.arrows) {
      if (removed.has(a.id)) continue;
      const p = prev.get(a.id)!;
      const hit = this.collide(a, p.x, p.y);
      if (hit) hits.push(hit);
    }

    // Resolve in order of arrival so simultaneous hits are fair.
    hits.sort((p, q) => p.t - q.t);
    for (const h of hits) {
      if (removed.has(h.arrow.id)) continue; // swept away by an astra that landed first
      removed.add(h.arrow.id);
      if (h.zone !== "gone") this.resolve({ ...h, zone: h.zone });
    }
    if (removed.size) {
      const lost = this.arrows.find((a) => a.astra === "brahma" && removed.has(a.id) && opponentOf(a.side) === this.rules.warded);
      if (lost) this.loseBrahma(lost.side);
      this.arrows = this.arrows.filter((a) => !removed.has(a.id));
    }
    if (this.born.length) {
      this.arrows.push(...this.born);
      this.born = [];
    }
  }

  /** A Brahmastra is gone. If it neither felled him nor split the earth, it is owed back to the one who loosed it. */
  private loseBrahma(side: Side): void {
    const { brahmaReturns, brahmaAfter } = this.rules;
    if (brahmaReturns === null || this.winner || this.earthSplitAt !== null) return;
    // (One loosed early, to answer another, returns no sooner than it would have opened.)
    this.brahmaOwed = Math.max(brahmaReturns, brahmaAfter - this.fighters[side].score);
    this.events.push({ type: "brahmaLost", side, strikes: this.brahmaOwed });
  }

  /** An astra perishes in the air, and the shards it has split into with it. */
  private destroyAstra(astra: Arrow): void {
    this.removed.add(astra.id);
    for (const a of this.arrows) if (a.origin === astra.id) this.removed.add(a.id);
    this.born = this.born.filter((a) => a.origin !== astra.id);
  }

  /** Brahmastra has met Brahmastra: both chariots are thrown back, and a chasm opens between them that neither can cross. */
  private splitEarth(x: number, y: number): void {
    this.earthSplitAt ??= this.time;
    for (const f of Object.values(this.fighters)) f.vx = -f.facing * Math.sqrt(2 * driveOf(f).drag * BLAST_THROW);
    // Arrows standing in the ground there fall in.
    this.stuck = this.stuck.filter((s) => s.on !== "ground" || !this.overChasm(s.dx));
    this.events.push({ type: "cataclysm", x, y });
  }

  /** Whether the ground at `x` has fallen away into the chasm. */
  private overChasm(x: number): boolean {
    return this.earthSplitAt !== null && Math.abs(x - CHASM_X) < CHASM_HALF;
  }

  /** Nagastra and Anjalikastra: turn toward the head once they are close. */
  private seekHead(a: Arrow, dt: number): void {
    const target = this.fighters[opponentOf(a.side)];
    const head = { x: target.x + target.facing * LOCAL.head.x, y: GROUND_Y + LOCAL.head.y };
    const ahead = (head.x - a.x) * Math.sign(a.vx);
    if (ahead <= 0 || ahead > NAGA_SEEK_RANGE) return;
    const speed = Math.hypot(a.vx, a.vy);
    const cur = Math.atan2(a.vy, a.vx);
    let diff = Math.atan2(head.y - a.y, head.x - a.x) - cur;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turn = Math.max(-NAGA_TURN * dt, Math.min(NAGA_TURN * dt, diff));
    a.vx = Math.cos(cur + turn) * speed;
    a.vy = Math.sin(cur + turn) * speed;
  }

  /** A counter-astra steers for the nearest opposing astra it answers. */
  private seekAstra(a: Arrow, dt: number): void {
    let target: Arrow | null = null;
    let best = Infinity;
    for (const b of this.arrows) {
      if (b.side === a.side || !b.astra || !counters(a.astra!, b.astra)) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < best) {
        best = d;
        target = b;
      }
    }
    if (!target) return;
    const speed = Math.max(Math.hypot(a.vx, a.vy), 700);
    const cur = Math.atan2(a.vy, a.vx);
    let diff = Math.atan2(target.y - a.y, target.x - a.x) - cur;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turn = Math.max(-COUNTER_TURN * dt, Math.min(COUNTER_TURN * dt, diff));
    a.vx = Math.cos(cur + turn) * speed;
    a.vy = Math.sin(cur + turn) * speed;
  }

  /** Aindrastra: past the split point, a fan of divine shards joins it. */
  private maybeSplit(a: Arrow): void {
    const from = this.fighters[a.side].x;
    const to = this.fighters[opponentOf(a.side)].x;
    if (Math.abs(a.x - from) < AINDRA_SPLIT_AT * Math.abs(to - from)) return;
    a.split = true;
    const speed = Math.hypot(a.vx, a.vy);
    const angle = Math.atan2(a.vy, a.vx);
    for (const d of AINDRA_SHARDS) {
      this.born.push({
        id: this.nextId++, side: a.side, x: a.x, y: a.y,
        ...velocityFromAngle(angle + d, speed * (1 + d * 0.4)),
        from: "aindra", divine: true, origin: a.id,
      });
    }
    this.events.push({ type: "astra", side: a.side, astra: "aindra", phase: "split", x: a.x, y: a.y, struck: false });
  }

  /** Narayanastra: discs fall from the sky onto the target, one after another. */
  private letRainFall(): void {
    if (!this.rain.length) return;
    const due = this.rain.filter((d) => d.at <= this.time);
    if (!due.length) return;
    this.rain = this.rain.filter((d) => d.at > this.time);
    for (const d of due) {
      const spread = (((d.i * 0.618034) % 1) - 0.5) * 150;
      this.arrows.push({
        id: this.nextId++, side: d.side, x: d.x + spread, y: -40, vx: -spread * 0.35, vy: 380,
        from: "narayana", divine: true, origin: d.origin,
      });
    }
  }

  /** An astra lands at (x, y): its power takes the target if it is close enough. */
  private burst(arrow: Arrow & { astra: AstraId }, zone: HitZone | "ground", x: number, y: number): void {
    const def = ASTRA[arrow.astra];
    const side = opponentOf(arrow.side);
    const target = this.fighters[side];
    const heart = aimPointOf(side, target.x);
    const struck = zone === "body" || (def.radius > 0 && Math.hypot(x - heart.x, y - heart.y) <= def.radius);
    this.events.push({ type: "astra", side: arrow.side, astra: arrow.astra, phase: "burst", x, y, struck });
    if (!struck || this.winner) return;

    const afflict = (stun: number, disarm: number) => {
      target.stun = Math.max(target.stun, stun);
      target.disarm = Math.max(target.disarm, disarm);
      target.afflicted = arrow.astra;
      target.draw = null;
    };
    const sweepSky = () => {
      for (const a of this.arrows) if (a.side === side) this.removed.add(a.id);
    };
    const once = this.rules.astraStrikesOnce;
    // Under astraStrikesOnce any astra whose power takes him is a strike (Narayana's discs count for themselves).
    if (once && zone !== "body" && arrow.astra !== "narayana" && arrow.astra !== "brahma") {
      if (this.mortalTo(arrow)) return this.fell(arrow.side, arrow.astra);
      this.award(arrow.side, 1);
    }
    switch (arrow.astra) {
      case "agneya":
        if (zone !== "body" && !once) this.award(arrow.side, 1); // the flames reach him
        afflict(0, AGNEYA_BURN);
        break;
      case "varuna":
        sweepSky();
        afflict(0, VARUNA_SOAK);
        break;
      case "vayavya":
        sweepSky();
        target.vx = -target.facing * VAYAVYA_PUSH;
        afflict(VAYAVYA_STUN, 0);
        this.windBoost = { value: this.fighters[arrow.side].facing * VAYAVYA_WIND, until: this.time + VAYAVYA_WIND_TIME };
        break;
      case "sammohana":
        afflict(SAMMOHANA_TRANCE, 0);
        break;
      case "naga":
        if (!once) this.award(arrow.side, 1); // a direct strike counts twice
        break;
      case "aindra":
        break; // its power is in the shards
      case "narayana":
        for (let i = 0; i < NARAYANA_DISCS; i++) {
          this.rain.push({ side: arrow.side, at: this.time + 0.25 + i * NARAYANA_EVERY, x: heart.x, i, origin: arrow.id });
        }
        break;
      case "brahma":
        this.fell(arrow.side, "brahma");
        break;
    }
  }

  /**
   * Where an arrow will first strike: the opponent's shapes (where they are
   * now, or at `targetX` if given) or the ground. Used by the AI to judge threats.
   */
  predictImpact(
    arrow: Arrow,
    maxTime = 3,
    dt = 1 / 60,
    targetX?: number,
  ): { zone: PendingHit["zone"]; time: number; x: number; y: number } | null {
    const a = { ...arrow };
    const air = this.air;
    const target = opponentOf(arrow.side);
    const shapes = targetX === undefined ? this.shapes[target] : hitShapesOf(target, targetX, this.fighters[target].horses);
    for (let t = 0; t < maxTime; t += dt) {
      const px = a.x;
      const py = a.y;
      integrate(a, dt, air);
      const hit = this.collide(a, px, py, shapes);
      if (hit) return { zone: hit.zone, time: t + dt * hit.t, x: hit.x, y: hit.y };
    }
    return null;
  }

  /** Body arrows that have fallen to the ground lie there (and fade) as ground arrows; their wounds stay. */
  private dropArrows(): void {
    const landed: StuckArrow[] = [];
    for (const s of this.stuck) {
      if (s.zone !== "body" || s.on === "ground" || s.dropped) continue;
      const f = this.fighters[s.on];
      if (lodged(s, f, this.time)) continue;
      const T = dropTime(s);
      if (this.time - s.at - ARROW_LODGE < T) continue;
      s.dropped = true;
      landed.push({
        on: "ground",
        zone: "ground",
        dx: f.x + s.dx - f.facing * DROP_BACK * T,
        y: GROUND_Y + FELL_Y,
        angle: lyingAngle(s),
        at: this.time,
        fell: true,
        by: opponentOf(s.on),
      });
    }
    if (landed.length) this.stuck.push(...landed);
  }

  /** Take the events produced since the last call. */
  drain(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Pairs of opposing arrows whose tips came within CLASH_RADIUS this step. */
  private findClashes(prev: Map<number, { x: number; y: number }>) {
    const mine = this.arrows.filter((a) => a.side === "player");
    const theirs = this.arrows.filter((a) => a.side === "enemy");
    const out: { a: Arrow; b: Arrow; t: number; x: number; y: number }[] = [];
    for (const a of mine) {
      const pa = prev.get(a.id)!;
      for (const b of theirs) {
        const pb = prev.get(b.id)!;
        const t = closestApproach(pa, a, pb, b, a.divine && b.divine ? ASTRA_CLASH_RADIUS : CLASH_RADIUS);
        if (t === null) continue;
        out.push({ a, b, t, x: pa.x + (a.x - pa.x) * t, y: pa.y + (a.y - pa.y) * t });
      }
    }
    return out.sort((p, q) => p.t - q.t);
  }

  private collide(
    a: Arrow,
    px: number,
    py: number,
    shapes: readonly HitShape[] = this.shapes[opponentOf(a.side)],
  ): PendingHit | null {
    let best: PendingHit | null = null;
    const consider = (t: number | null, zone: PendingHit["zone"]) => {
      if (t !== null && (best === null || t < best.t)) {
        best = { arrow: a, t, zone, x: px + (a.x - px) * t, y: py + (a.y - py) * t };
      }
    };
    // Arrows never strike their own side.
    for (const { zone, shape } of shapes) {
      consider(sweep(px, py, a.x, a.y, shape), zone);
    }
    if (a.y >= GROUND_Y) {
      const t = py >= GROUND_Y ? 0 : (GROUND_Y - py) / (a.y - py);
      if (!this.overChasm(px + (a.x - px) * t)) consider(t, "ground");
      else if (a.y > GROUND_Y + CHASM_FALL || !this.overChasm(a.x)) consider(1, "gone"); // swallowed
    }
    if (a.x < -200 || a.x > STAGE_W + 200) consider(1, "gone");
    return best;
  }

  private resolve(h: PendingHit & { zone: HitZone | "ground" }): void {
    const { arrow, zone, x, y } = h;
    const angle = Math.atan2(arrow.vy, arrow.vx);
    const target = opponentOf(arrow.side);

    const strikes = zone === "body" && this.counts(arrow);
    const glance = zone === "body" && this.glances(arrow, strikes);

    if (arrow.from !== "narayana" && zone !== "guard" && !glance) {
      // Discs of fire don't stay stuck in things, and arrows glance off the guard.
      this.stuck.push(
        zone === "ground"
          ? { on: "ground", zone, dx: x, y, angle, at: this.time }
          : { on: target, zone, dx: x - this.fighters[target].x, y, angle, at: this.time },
      );
      if (this.stuck.length > MAX_STUCK) this.stuck.shift();
    }
    this.events.push({
      type: "hit", shooter: arrow.side, zone, x, y, angle, ...(arrow.from && { from: arrow.from }), ...(glance && { glance }),
    });

    if (strikes && this.mortalTo(arrow)) this.fell(arrow.side, arrow.from!);
    else if (strikes && arrow.astra !== "brahma") this.award(arrow.side, 1); // (the Brahmastra ends it: burst)
    if (zone === "horses") this.woundTeam(target);
    if (arrow.astra) this.burst({ ...arrow, astra: arrow.astra }, zone, x, y);
  }

  /** Shards and discs count only up to their astra's limit (or once, with the arrow they came from, under astraStrikesOnce). */
  private counts(arrow: Arrow): boolean {
    const { from, origin } = arrow;
    const once = this.rules.astraStrikesOnce;
    if (!from || (origin === undefined && !once)) return true;
    // Narayanastra spares one who has laid down his bow.
    if (origin !== undefined && from === "narayana" && this.fighters[opponentOf(arrow.side)].draw === null) return false;
    const key = origin ?? arrow.id;
    const n = this.spawnHits.get(key) ?? 0;
    if (n >= (once ? 1 : (ASTRA[from].maxHits ?? Infinity))) return false;
    this.spawnHits.set(key, n + 1);
    return true;
  }

  /** Whether an arrow that struck the body breaks on the armour: all but every few that count (rules.ts strikesPerBlood). */
  private glances(arrow: Arrow, strikes: boolean): boolean {
    const { strikesPerBlood: every } = this.rules;
    if (every === 1 || arrow.astra === "brahma" || (strikes && this.mortalTo(arrow))) return false;
    return !strikes || this.atWard(arrow.side) || (this.fighters[arrow.side].score + 1) % every !== 0;
  }

  /** Whether this arrow would fell one whom no arrow can fell: any astra does (its shards and discs too), once the earth has split. */
  private mortalTo(arrow: Arrow): boolean {
    return this.earthSplitAt !== null && !!arrow.from && opponentOf(arrow.side) === this.rules.warded;
  }

  /** Whether `side`'s next strike would fell one whom no arrow can fell. */
  private atWard(side: Side): boolean {
    return opponentOf(side) === this.rules.warded && this.fighters[side].score >= this.rules.hitsToWin - 1;
  }

  /** An arrow into a team: it wounds, or past the grace kills a horse (while any are left). */
  private woundTeam(side: Side): void {
    const f = this.fighters[side];
    f.horseHits++;
    const killed = f.horseHits > HORSE_GRACE && f.horses > 0;
    if (killed) {
      f.horses--;
      f.vx *= HORSE_LURCH;
    }
    this.events.push({ type: "horse", side, killed, left: f.horses });
  }

  /** Count `n` body hits for `side` (stops at the win). */
  private award(side: Side, n: number): void {
    const target = opponentOf(side);
    const shooter = this.fighters[side];
    for (let i = 0; i < n && this.winner === null; i++) {
      this.fighters[target].recoil = 0.35;
      // Strikes past the count, on one no arrow can fell, bring it back too.
      if (this.brahmaOwed !== null && target === this.rules.warded && --this.brahmaOwed === 0) {
        this.brahmaOwed = null;
        this.events.push({ type: "brahmaBack", side });
      }
      if (this.atWard(side)) {
        this.events.push({ type: "warded", side: target });
        return;
      }
      shooter.score++;
      this.events.push({ type: "score", player: this.fighters.player.score, enemy: this.fighters.enemy.score });
      if (shooter.score >= this.rules.hitsToWin) this.win(side);
    }
  }

  /** `side`'s astra fells his opponent outright, whatever the count. */
  private fell(side: Side, astra: AstraId): void {
    this.felledBy = astra;
    if (this.rules.strikesPerBlood === 1) this.award(side, this.rules.hitsToWin); // the tally fills
    else {
      this.fighters[opponentOf(side)].recoil = 0.35;
      this.win(side);
    }
  }

  private win(side: Side): void {
    this.winner = side;
    this.fighters[opponentOf(side)].fallenAt = this.time;
    for (const f of Object.values(this.fighters)) {
      f.draw = null;
      f.move = 0;
    }
    this.events.push({ type: "won", winner: side });
  }
}

/** Accelerate toward the driving intent, brake when idle, stop at the track's ends, or (`split`) short of the chasm. */
export function driveChariot(f: Fighter, dt: number, split = false): void {
  // With every horse fallen the chariot is stranded: driving does nothing, though
  // a force (Vayavyastra's gale) can still shove it, and it grinds to a stop.
  const team = driveOf(f);
  const move = f.horses > 0 ? Math.max(-1, Math.min(1, f.move)) : 0;
  const target = move * team.max;
  // Faster than the team can pull (a gale, a horse just fallen): it slows as if coasting.
  const rate = move !== 0 && Math.abs(f.vx) <= team.max ? team.accel : team.drag;
  const dv = target - f.vx;
  f.vx += Math.sign(dv) * Math.min(Math.abs(dv), rate * dt);
  const { min, max } = trackOf(f.side, split);
  // The chasm opened under its horses: the blast is still carrying it clear, so it isn't snapped to the edge.
  const over = split && (f.facing > 0 ? f.x > max : f.x < min);
  if (over) f.vx = -f.facing * Math.max(CRUMBLE_SPEED, -f.facing * f.vx);
  f.x += f.vx * dt;
  if (!over && (f.x < min || f.x > max)) {
    f.x = Math.min(max, Math.max(min, f.x));
    f.vx = 0;
  }
  f.wheel += (f.vx * dt) / LOCAL.wheel.r;
}

/**
 * Two points moving in straight lines over one step (a0→a1, b0→b1).
 * Returns the fraction of the step at which they first come within r, or null.
 */
export function closestApproach(
  a0: { x: number; y: number }, a1: { x: number; y: number },
  b0: { x: number; y: number }, b1: { x: number; y: number },
  r: number,
): number | null {
  const rx = a0.x - b0.x;
  const ry = a0.y - b0.y;
  const dx = a1.x - a0.x - (b1.x - b0.x);
  const dy = a1.y - a0.y - (b1.y - b0.y);
  const a = dx * dx + dy * dy;
  const b = 2 * (rx * dx + ry * dy);
  const c = rx * rx + ry * ry - r * r;
  if (c <= 0) return 0;
  if (a === 0) return null;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}
