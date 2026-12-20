import { ASTRA, clashPower, type AstraDef, type AstraId, type AstraPower } from "../../data/astras";
import type { Rng } from "../../engine/rng";
import { SCORCH_RGB, type Fx } from "../fx";
import { CHASM_HALF, CHASM_X, GROUND_Y, LOCAL, STAGE_W, aimPointOf } from "../layout";
import type { Arrow, Fighter } from "../sim";
import { drawAstraArrow } from "./astraArrows";
import { EMBER_TIME } from "./ember";
import { along, depthAt, reachOf, SPLIT_TIME, yAtDepth, type EarthSplit } from "./fissure";
import { flicker, rgbOf, type PointLight } from "./lights";

/*
 * Astra spectacle: fireballs, deluges, gales, blinding light, thunder and
 * the Brahmastra's white-out. Effects live here, separate from the rules;
 * the game adds them on sim events and draws them each frame.
 */

export type EffectKind = "fireball" | "deluge" | "gale" | "rays" | "venom" | "bolt" | "glory" | "brahma" | "ring" | "rain" | "gust";

/** One astra effect in the world: what, where, and how far through its life (read by renderers). */
export interface Effect {
  kind: EffectKind;
  x: number;
  y: number;
  age: number;
  dur: number;
  color: string;
  /** Lightning path, gale direction, etc. */
  pts?: { x: number; y: number }[];
  dir?: number;
  /** Which astra it belongs to, and at what moment (set for every effect). */
  astra?: AstraId;
  phase?: EffectPhase;
  /** Two astras meeting: the other one, and the power of the mightier. */
  against?: AstraId;
  power?: AstraPower;
}

/** When in an astra's life an effect plays: at the bow, on landing, meeting its counter, Aindra's split (or the earth's, under Brahmastra), a disc landing. */
export type EffectPhase = "loose" | "burst" | "counter" | "split" | "disc";

interface ScreenFlash {
  color: string;
  alpha: number;
  /** Alpha lost per second. */
  fade: number;
  /** Seconds at full strength before fading. */
  hold: number;
  /** When it began (AstraFx's clock, real time). */
  born: number;
}

const FIRE = ["#fff3b0", "#ffd36b", "#ff9a2a", "#ff6a10", "#e2420c"];
const SMOKE = ["rgba(40,30,28,0.32)", "rgba(60,48,44,0.28)", "rgba(28,22,22,0.35)"];
const WATER = ["#bfe4ff", "#7cc4ff", "#3aa0ff", "#e8f6ff"];
const VENOM = ["#3ddc84", "#9dffb0", "#1e9e58"];
const GOLD = ["#fff6c8", "#ffe08a", "#ffb21a"];
/** The strongest screen flash, and the strongest with Reduce flashes on. */
export const MAX_FLASH = 0.8;
export const CALM_FLASH = 0.2;
/**
 * The least time between two flashes' onsets (s): never more than three
 * flashes a second (WCAG 2.3.1, and the photosensitivity guidance it
 * follows). A flash sooner than this waits for the gap to pass (only the
 * strongest of those waiting is shown).
 */
export const FLASH_GAP = 0.34;

/** Seconds the ground shakes as the earth splits. */
const QUAKE_TIME = 3.2;

export class AstraFx {
  private effects: Effect[] = [];
  private flashes: ScreenFlash[] = [];
  /** Positions of serpent arrows, for drawing their bodies. */
  private trails = new Map<number, { x: number; y: number }[]>();
  shake = 0;
  /** The sky darkens while a Brahmastra is in flight. */
  private dim = 0;
  private brahmaInFlight = false;
  private calmFlashes = false;
  /** The earth split by two Brahmastras meeting, for the rest of the duel. */
  private earth: EarthSplit | null = null;
  /** Fire still to burst from the split as it runs, by distance from its start. */
  private vents: { x: number; y: number; d: number }[] = [];
  /** Real seconds since this AstraFx began, for spacing flashes. */
  private clock = 0;
  /** A flash asked for too soon after the last, shown when the gap has passed. */
  private pending: ScreenFlash | null = null;
  /** When the last flash began (even one already faded). */
  private lastBorn = -Infinity;
  /**
   * A renderer that draws the blasts' smoke itself (WebGL's simulated
   * smoke) sets this, and the blasts leave out their puffs of smoke.
   */
  smokeDrawn = false;

  constructor(
    private readonly fx: Fx,
    private readonly rng: Rng,
  ) {}

  /**
   * Reduce flashes: every screen flash is held to a soft tint, with no hold
   * at full strength, and renderers keep their own bright blooms small.
   */
  get calm(): boolean {
    return this.calmFlashes;
  }

  setCalm(on: boolean): void {
    this.calmFlashes = on;
    if (on) for (const f of [...this.flashes, ...(this.pending ? [this.pending] : [])]) [f.alpha, f.hold] = [Math.min(f.alpha, CALM_FLASH), 0];
  }

  flash(color: string, alpha: number, fade: number, hold = 0): void {
    // Even at full strength a white-out never quite blinds (a little of the field always shows).
    const cap = this.calmFlashes ? CALM_FLASH : MAX_FLASH;
    const f = { color, alpha: Math.min(alpha, cap), fade, hold: this.calmFlashes ? 0 : hold, born: this.clock };
    // Too soon after the last onset: wait for the gap (flashes in the same instant are one onset, and layer).
    if (this.clock > this.lastBorn && this.clock - this.lastBorn < FLASH_GAP) {
      if (!this.pending || f.alpha > this.pending.alpha) this.pending = f;
      return;
    }
    this.flashes.push(f);
    this.lastBorn = this.clock;
  }

  /** An astra lands at (x, y), on `target` (whose heart may be far away if it missed). */
  burst(id: AstraId, x: number, y: number, target: Fighter, struck: boolean): void {
    const n0 = this.effects.length;
    this.burstEffects(id, x, y, target, struck);
    this.tag(n0, id, "burst");
  }

  private burstEffects(id: AstraId, x: number, y: number, target: Fighter, struck: boolean): void {
    const def = ASTRA[id];
    const fx = this.fx;
    const heart = aimPointOf(target.side, target.x);
    switch (id) {
      case "agneya":
        this.add("fireball", x, y, 1.3, def.color);
        fx.burst(x, y, 70, FIRE, { speed: 320, life: 1, size: 5, gravity: -80, glow: true, jitter: 10 });
        if (!this.smokeDrawn) fx.burst(x, y - 10, 24, SMOKE, { speed: 70, life: 2.2, size: 14, gravity: -45, grow: 0.6, jitter: 16 });
        fx.stain(x, Math.max(GROUND_Y + 6, Math.min(GROUND_Y + 30, y + 10)), 10, 0.55, 46, SCORCH_RGB);
        this.flash("#ffb060", 0.45, 1.2);
        this.shake = 9;
        break;
      case "varuna":
        this.add("deluge", struck ? heart.x : x, 0, 4, def.color);
        this.add("ring", x, y, 0.9, def.glow);
        fx.burst(x, y, 60, WATER, { speed: 300, life: 1.1, size: 3.5, gravity: 700, dir: -Math.PI / 2, spread: 2.6 });
        this.flash("#7cc4ff", 0.35, 0.9);
        this.shake = 6;
        break;
      case "vayavya":
        this.add("gale", x, y, 1.8, def.color);
        this.add("ring", x, y, 0.8, def.glow);
        fx.burst(x, GROUND_Y - 10, 50, ["rgba(210,180,140,0.6)", "rgba(190,160,120,0.5)"], {
          speed: 420, dir: Math.sign(x - STAGE_W / 2) >= 0 ? 0 : Math.PI, spread: 0.9, life: 1.4, size: 9, gravity: -30,
          grow: 0.8, jitter: 40,
        });
        this.shake = 8;
        break;
      case "sammohana":
        this.add("rays", x, y, 1.8, def.glow);
        fx.burst(x, y, 80, ["#ffffff", "#e9d8ff", "#cbb2ff"], { speed: 360, life: 1.2, size: 3.5, gravity: 0, glow: true });
        this.flash("#ffffff", 1, 0.55, 0.35); // blinding
        this.shake = 4;
        break;
      case "naga":
        this.add("venom", x, y, 1, def.color);
        fx.burst(x, y, 40, VENOM, { speed: 240, life: 0.9, size: 3.5, gravity: 500, glow: true });
        break;
      case "aindra":
        fx.burst(x, y, 24, GOLD, { speed: 220, life: 0.5, size: 3, gravity: 0, glow: true });
        break;
      case "narayana":
        this.add("glory", heart.x, 70, 2.6, def.color);
        this.add("fireball", x, y, 1.0, def.color);
        fx.burst(x, y, 50, FIRE.concat(GOLD), { speed: 300, life: 0.9, size: 4.5, gravity: -60, glow: true });
        this.flash("#ffd36b", 0.4, 1);
        this.shake = 8;
        break;
      case "anjalika":
        this.add("glory", x, y, 1.6, def.color);
        this.add("ring", x, y, 1, def.glow);
        fx.burst(x, y, 110, ["#ffffff", ...GOLD], { speed: 460, life: 1.4, size: 4, gravity: 30, glow: true, jitter: 8 });
        this.flash("#fff3d0", 0.7, 0.8);
        this.shake = 12;
        break;
      case "brahma":
        this.add("brahma", x, y, 3.2, def.color);
        fx.burst(x, y, 140, ["#ffffff", ...GOLD], { speed: 600, life: 2, size: 5, gravity: -40, glow: true, jitter: 20 });
        if (!this.smokeDrawn) fx.burst(x, y, 50, SMOKE, { speed: 160, life: 3, size: 20, gravity: -60, grow: 0.8, jitter: 40 });
        fx.stain(x, GROUND_Y + 14, 20, 0.7, 120, SCORCH_RGB);
        this.flash("#ffffff", 1, 0.9, 0.35);
        this.flash("#ffe08a", 0.5, 0.35, 0.6);
        this.shake = 18;
        break;
    }
  }

  /** An astra leaves the bow at (x, y): each announces itself its own way. */
  loose(id: AstraId, x: number, y: number): void {
    const n0 = this.effects.length;
    this.looseEffects(id, x, y);
    this.tag(n0, id, "loose");
  }

  private looseEffects(id: AstraId, x: number, y: number): void {
    const def = ASTRA[id];
    const fx = this.fx;
    this.add("ring", x, y, 0.6, def.glow);
    fx.burst(x, y, 24, [def.glow, def.color], { speed: 160, life: 0.5, size: 3, gravity: 0, glow: true });
    switch (id) {
      case "agneya":
        fx.burst(x, y, 30, FIRE, { speed: 140, life: 0.7, size: 5, gravity: -120, glow: true });
        if (!this.smokeDrawn) fx.burst(x, y, 8, SMOKE, { speed: 40, life: 1.5, size: 12, gravity: -40, grow: 0.6 });
        break;
      case "varuna":
        this.add("rain", STAGE_W / 2, 0, 2, def.color); // a shower across the whole field
        break;
      case "vayavya":
        this.add("gust", x, y, 1.1, def.color);
        fx.burst(x, GROUND_Y - 6, 20, ["rgba(210,180,140,0.55)"], { speed: 220, dir: 0, spread: 0.8, life: 1, size: 8, gravity: -30, grow: 0.8 });
        break;
      case "sammohana":
        this.flash("#f3ebff", 0.25, 1.2);
        break;
      case "naga":
        fx.burst(x, y, 16, ["rgba(40,120,70,0.5)", "rgba(61,220,132,0.4)"], { speed: 60, life: 1.2, size: 10, gravity: -30, grow: 0.7 });
        break;
      case "aindra":
        this.flash("#dfe8ff", 0.2, 1.5);
        break;
      case "narayana":
        this.add("glory", x, y, 0.9, def.color);
        break;
      case "anjalika":
        this.flash("#ffe9b8", 0.3, 1);
        fx.burst(x, y, 30, GOLD, { speed: 220, life: 0.8, size: 3, gravity: -20, glow: true });
        break;
      case "brahma":
        this.flash("#fff6dc", 0.5, 1.2);
        this.shake = Math.max(this.shake, 5);
        break;
    }
  }

  /** Two astras meet in the air (`by` the counter, if one answers the other): both perish in a clash as great as the mightier. */
  countered(by: AstraId, astra: AstraId, x: number, y: number): void {
    const n0 = this.effects.length;
    const power = clashPower(by, astra);
    this.counteredEffects(by, astra, x, y, power);
    this.tag(n0, by, "counter");
    for (let i = n0; i < this.effects.length; i++) Object.assign(this.effects[i], { against: astra, power });
  }

  private counteredEffects(by: AstraId, astra: AstraId, x: number, y: number, power: AstraPower): void {
    const a = ASTRA[by];
    const b = ASTRA[astra];
    const fx = this.fx;
    this.add("ring", x, y, 0.8, a.glow);
    this.add("ring", x, y, 1.1, b.glow);
    const k = 0.75 + 0.25 * power;
    fx.burst(x, y, 60 * k, [a.color, a.glow], { speed: 360 * k, life: 0.9 * k, size: 4, gravity: 40, glow: true, jitter: 6 });
    fx.burst(x, y, 60 * k, [b.color, b.glow], { speed: 300 * k, life: 0.9 * k, size: 4, gravity: 40, glow: true, jitter: 6 });
    // Embers thrown wide, falling to the field.
    fx.burst(x, y, 18 * power, FIRE, { speed: 240 * k, life: 1.2 * k, size: 2.6, gravity: 260, glow: true, jitter: 8 });
    fx.burst(x, y, 14, ["rgba(240,235,225,0.35)"], { speed: 90, life: 1.6, size: 14, gravity: -30, grow: 0.8, jitter: 12 });
    if (astra === "agneya" || by === "agneya") fx.burst(x, y, 30, ["rgba(220,235,255,0.4)"], { speed: 60, life: 1.8, size: 12, gravity: -60, grow: 1 }); // steam
    this.flash(power === 3 ? "#fff6dc" : a.glow, [0.35, 0.5, 0.9][power - 1], [0.8, 0.8, 1.4][power - 1]);
    this.shake = Math.max(this.shake, [7, 11, 16][power - 1]);
  }

  /**
   * Two Brahmastras have met at (x, y): a blinding light, then the sky turns
   * ember red and the earth splits open between the chariots, for good.
   */
  cataclysm(x: number, y: number): void {
    const n0 = this.effects.length;
    this.add("brahma", x, y, 3.6, ASTRA.brahma.color);
    this.tag(n0, "brahma", "counter");
    this.fx.burst(x, y, 160, ["#ffffff", ...GOLD, "#ff6a10"], { speed: 680, life: 2.2, size: 5, gravity: 60, glow: true, jitter: 20 });
    this.flash("#ffffff", 1, 0.36, 0.5); // blinding, and slow to clear
    this.earth = { age: 0, seed: 1 + Math.floor(this.rng() * 1e6) };
    this.vents = Array.from({ length: 10 }, (_, i) => this.inChasm(0.12 + (i / 9) * 1.45))
      .map((p) => ({ ...p, d: along(p.y) }))
      .sort((a, b) => a.d - b.d);
    this.shake = 22;
  }

  /** The split earth, for renderers, or null. */
  get earthSplit(): EarthSplit | null {
    return this.earth;
  }

  /** How far the sky has turned ember red, 0–1. */
  get ember(): number {
    const k = Math.min(1, (this.earth?.age ?? 0) / EMBER_TIME);
    return k * k * (3 - 2 * k);
  }

  /** A place in the chasm at this depth of field (fissure.ts depthAt), near its middle. */
  private inChasm(depth: number): { x: number; y: number } {
    return { x: CHASM_X + (this.rng() - 0.5) * CHASM_HALF * depth, y: yAtDepth(depth) };
  }

  /** The split runs on: fire and dust burst from it as it opens, then embers rise from it. */
  private burnEarth(dt: number): void {
    const s = this.earth;
    if (!s) return;
    s.age += dt;
    const reach = reachOf(s.age);
    while (this.vents.length && this.vents[0].d < reach) {
      const { x, y } = this.vents.shift()!;
      const k = Math.max(0.3, depthAt(y));
      const n0 = this.effects.length;
      this.add("fireball", x, y, 0.9, "#ff6a20");
      this.tag(n0, "brahma", "split");
      this.fx.burst(x, y, 16, FIRE, { dir: -Math.PI / 2, spread: 0.9, speed: 330 * k, life: 1.1, size: 4 * k, gravity: 420, glow: true, jitter: 8 });
      this.fx.burst(x, y, 12, ["#3a2015", "#5a3420", "#24130c"], { dir: -Math.PI / 2, spread: 1.3, speed: 300 * k, life: 1.6, size: 5 * k, gravity: 700, kind: "chip", jitter: 8 });
      this.fx.burst(x, y, 7, ["rgba(120,70,48,0.5)", "rgba(80,44,34,0.5)"], { dir: -Math.PI / 2, spread: 1.6, speed: 90 * k, life: 2, size: 14 * k, gravity: -20, grow: 0.8, kind: "dust", jitter: 14 });
    }
    if (s.age < QUAKE_TIME) this.shake = Math.max(this.shake, 15 * (1 - s.age / QUAKE_TIME));
    if (s.age > SPLIT_TIME * 0.5 && this.rng() < dt * 26) {
      const { x, y } = this.inChasm(0.2 + this.rng() * 1.4);
      const k = 0.4 + 0.6 * depthAt(y);
      this.fx.burst(x, y, 1, FIRE, { dir: -Math.PI / 2, spread: 0.7, speed: 60 * k, life: 2.4, size: 2.4 * k, gravity: -45, glow: true });
    }
  }

  /** Aindrastra multiplies with a thunderbolt from the sky. */
  split(x: number, y: number): void {
    const n0 = this.effects.length;
    this.splitEffects(x, y);
    this.tag(n0, "aindra", "split");
  }

  private splitEffects(x: number, y: number): void {
    const pts = [{ x: x + (this.rng() - 0.5) * 120, y: -10 }];
    const n = 9;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      pts.push({
        x: pts[0].x + (x - pts[0].x) * t + (i < n ? (this.rng() - 0.5) * 40 : 0),
        y: -10 + (y + 10) * t,
      });
    }
    const e = this.add("bolt", x, y, 0.5, "#ffffff");
    e.pts = pts;
    this.fx.burst(x, y, 40, GOLD.concat("#ffffff"), { speed: 260, life: 0.6, size: 3, gravity: 0, glow: true });
    this.flash("#ffffff", 0.7, 2.2);
    this.shake = 7;
  }

  /** A Narayanastra disc lands. */
  discLands(x: number, y: number): void {
    const n0 = this.effects.length;
    this.discLandsEffects(x, y);
    this.tag(n0, "narayana", "disc");
  }

  private discLandsEffects(x: number, y: number): void {
    this.add("fireball", x, y, 0.6, "#ffb21a");
    this.fx.burst(x, y, 18, FIRE, { speed: 200, life: 0.6, size: 3.5, gravity: -60, glow: true });
    if (y >= GROUND_Y - 2) this.fx.stain(x, GROUND_Y + 8 + this.rng() * 20, 5, 0.45, 16, SCORCH_RGB);
    this.shake = Math.max(this.shake, 4);
  }

  /** Ongoing effects on an afflicted fighter: flames, dripping string, trance. */
  afflict(f: Fighter, dt: number, time: number): void {
    if (!f.afflicted || (f.stun <= 0 && f.disarm <= 0)) return;
    const chance = (perSecond: number) => this.rng() < perSecond * dt;
    const chest = aimPointOf(f.side, f.x);
    if (f.afflicted === "agneya" && chance(40)) {
      this.fx.burst(f.x + (this.rng() - 0.5) * 70, GROUND_Y - 40 - this.rng() * 50, 1, FIRE, {
        speed: 40, dir: -Math.PI / 2, spread: 0.6, life: 0.6, size: 6, gravity: -120, glow: true,
      });
    }
    if (f.afflicted === "varuna" && chance(14)) {
      this.fx.burst(chest.x - f.facing * 12, chest.y - 10, 1, WATER, { dir: Math.PI / 2, spread: 0.2, speed: 30, life: 1, size: 2.5 });
    }
    if (f.afflicted === "sammohana" && chance(10)) {
      const a = time * 3 + this.rng() * 6;
      const head = { x: f.x + f.facing * LOCAL.head.x, y: GROUND_Y + LOCAL.head.y - 18 };
      this.fx.burst(head.x + Math.cos(a) * 16, head.y + Math.sin(a) * 5, 1, ["#ffffff", "#e9d8ff"], {
        speed: 8, life: 0.8, size: 3, gravity: -10, glow: true,
      });
    }
  }

  /** Glow trails behind divine arrows, and serpent bodies. */
  trail(a: Arrow, dt: number): void {
    const from = a.from;
    if (!from) return;
    if (from === "naga") {
      const t = this.trails.get(a.id) ?? [];
      t.push({ x: a.x, y: a.y });
      if (t.length > 22) t.shift();
      this.trails.set(a.id, t);
    }
    if (from === "brahma") this.brahmaInFlight = true;
    const chance = (perSecond: number) => this.rng() < perSecond * dt;
    const fx = this.fx;
    switch (from) {
      case "agneya":
        fx.burst(a.x, a.y, 2, FIRE, { speed: 40, life: 0.5, size: 5, gravity: -120, glow: true, jitter: 3 });
        if (chance(20)) fx.burst(a.x, a.y, 1, SMOKE, { speed: 15, life: 1.2, size: 8, gravity: -50, grow: 0.8 });
        break;
      case "varuna":
        fx.burst(a.x, a.y, 1, WATER, { speed: 20, dir: Math.PI / 2, spread: 0.6, life: 0.9, size: 2.5, gravity: 600 });
        if (chance(25)) fx.burst(a.x, a.y, 1, ["rgba(190,228,255,0.35)"], { speed: 10, life: 0.8, size: 9, gravity: 0, grow: 0.8 });
        break;
      case "vayavya":
        if (chance(40)) fx.burst(a.x, a.y, 1, ["rgba(235,245,240,0.4)"], { speed: 60, life: 0.7, size: 7, gravity: -10, grow: 1.2, jitter: 6 });
        break;
      case "sammohana":
        fx.burst(a.x, a.y, 2, ["#ffffff", "#e9d8ff", "#cbb2ff"], { speed: 50, life: 0.9, size: 2.6, gravity: 0, glow: true, jitter: 8 });
        break;
      case "naga":
        if (chance(15)) fx.burst(a.x, a.y, 1, VENOM, { speed: 10, dir: Math.PI / 2, spread: 0.4, life: 0.8, size: 2.2, gravity: 500 });
        break;
      case "aindra":
        if (chance(a.astra ? 60 : 20)) fx.burst(a.x, a.y, 1, GOLD, { speed: 80, life: 0.25, size: 2, gravity: 0, glow: true });
        break;
      case "narayana":
        if (a.astra || chance(40)) fx.burst(a.x, a.y, a.astra ? 2 : 1, FIRE.concat(GOLD), { speed: 40, life: 0.6, size: 4, gravity: -80, glow: true, jitter: 3 });
        break;
      case "prajna":
        if (chance(50)) fx.burst(a.x, a.y, 1, ["#e6fbff", "#9be7ff"], { speed: 30, life: 0.6, size: 2.4, gravity: 0, glow: true, jitter: 4 });
        break;
      case "sauparna":
        fx.burst(a.x, a.y, 1, FIRE.concat(GOLD), { speed: 50, life: 0.5, size: 3.5, gravity: -60, glow: true, jitter: 4 });
        if (chance(10)) fx.burst(a.x, a.y, 1, ["#e0a020"], { speed: 40, life: 1.4, size: 3, gravity: 120 }); // a falling feather
        break;
      case "anjalika":
        fx.burst(a.x, a.y, 2, ["#ffffff", ...GOLD], { speed: 30, life: 0.8, size: 3.4, gravity: 10, glow: true, jitter: 5 });
        break;
      case "brahma":
        fx.burst(a.x, a.y, 3, ["#ffffff", ...GOLD], { speed: 40, life: 1, size: 7, gravity: -20, glow: true, jitter: 6 });
        break;
    }
  }

  /** The path a serpent arrow has flown (oldest first), for renderers drawing its body. */
  trailOf(id: number): readonly { x: number; y: number }[] | undefined {
    return this.trails.get(id);
  }

  /** Forget trails of arrows that are gone. */
  prune(alive: readonly Arrow[]): void {
    if (!this.trails.size) return;
    const ids = new Set(alive.map((a) => a.id));
    for (const id of this.trails.keys()) if (!ids.has(id)) this.trails.delete(id);
  }

  /** dt: game time (slowed in the ending); realDt: wall time, for screen flashes. */
  update(dt: number, realDt = dt): void {
    this.clock += realDt;
    if (this.pending && this.clock - this.lastBorn >= FLASH_GAP) {
      this.flashes.push({ ...this.pending, born: this.clock });
      this.lastBorn = this.clock;
      this.pending = null;
    }
    this.dim += ((this.brahmaInFlight ? 0.45 : 0) - this.dim) * Math.min(1, realDt * 4);
    this.brahmaInFlight = false;
    this.burnEarth(dt);
    for (const e of this.effects) {
      e.age += dt;
      if (e.kind === "rain" && this.rng() < dt * 60) {
        const x = this.rng() * STAGE_W;
        this.fx.burst(x, GROUND_Y + this.rng() * 40, 2, WATER, { speed: 70, dir: -Math.PI / 2, spread: 1.4, life: 0.35, size: 1.8, gravity: 600 });
      }
      if (e.kind === "deluge" && e.age < e.dur - 0.6 && this.rng() < dt * 30) {
        // Rain landing around the target.
        const x = e.x + (this.rng() - 0.5) * 180;
        this.fx.burst(x, GROUND_Y + this.rng() * 30, 3, WATER, { speed: 90, dir: -Math.PI / 2, spread: 1.6, life: 0.4, size: 2, gravity: 600 });
      }
    }
    this.effects = this.effects.filter((e) => e.age < e.dur);
    for (const f of this.flashes) {
      if (f.hold > 0) f.hold -= realDt;
      else f.alpha -= f.fade * realDt;
    }
    this.flashes = this.flashes.filter((f) => f.alpha > 0);
    this.shake = Math.max(0, this.shake - realDt * 25);
  }

  /** Effects in the world (inside the camera). */
  renderWorld(g: CanvasRenderingContext2D, time: number, skip?: (e: Effect) => boolean): void {
    for (const e of this.effects) {
      if (skip?.(e)) continue;
      const t = e.age / e.dur;
      g.save();
      switch (e.kind) {
        case "rain": {
          // Varuna's shower over the whole field: clouds gather, sheets of rain fall.
          const a = Math.min(1, e.age / 0.3, (e.dur - e.age) / 0.4);
          const grad = g.createLinearGradient(0, -40, 0, 140);
          grad.addColorStop(0, `rgba(25,35,60,${0.8 * a})`);
          grad.addColorStop(1, "rgba(25,35,60,0)");
          g.fillStyle = grad;
          g.fillRect(-100, -60, STAGE_W + 200, 200);
          g.fillStyle = `rgba(40,70,120,${0.14 * a})`;
          g.fillRect(-100, -60, STAGE_W + 200, GROUND_Y + 160);
          g.strokeStyle = `rgba(185,220,255,${0.55 * a})`;
          g.lineWidth = 1.3;
          g.beginPath();
          for (let i = 0; i < 140; i++) {
            const rx = ((i * 71.7) % (STAGE_W + 100)) - 50;
            const ry = ((time * 1000 + i * 97) % (GROUND_Y + 40)) - 20;
            g.moveTo(rx, ry);
            g.lineTo(rx - 4, ry + 20);
          }
          g.stroke();
          break;
        }
        case "gust": {
          // Vayu's wind rushing out from the bow.
          const a = 1 - t;
          g.strokeStyle = `rgba(235,245,240,${0.6 * a})`;
          g.lineWidth = 2;
          for (let k = 0; k < 7; k++) {
            const y = e.y - 60 + k * 20;
            const x0 = e.x + 400 * easeOut(t) - 80 + (k % 3) * 25;
            g.beginPath();
            g.moveTo(x0, y);
            g.quadraticCurveTo(x0 + 50, y - 8, x0 + 110, y + 2);
            g.stroke();
          }
          break;
        }
        case "fireball": {
          const r = 90 * easeOut(Math.min(1, e.age / 0.35)) * (e.dur < 1 ? 0.45 : 1);
          const a = 1 - t;
          g.globalCompositeOperation = "lighter";
          const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
          grad.addColorStop(0, `rgba(255,250,220,${a})`);
          grad.addColorStop(0.35, `rgba(255,190,80,${0.9 * a})`);
          grad.addColorStop(0.7, `rgba(240,90,20,${0.6 * a})`);
          grad.addColorStop(1, "rgba(200,40,10,0)");
          g.fillStyle = grad;
          g.beginPath();
          g.arc(e.x, e.y, r, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case "ring": {
          g.strokeStyle = e.color;
          g.globalAlpha = 1 - t;
          g.lineWidth = 4 * (1 - t) + 1;
          g.beginPath();
          g.arc(e.x, e.y, 20 + 140 * (0.6 + 0.4 * (e.power ?? 1)) * easeOut(t), 0, Math.PI * 2);
          g.stroke();
          break;
        }
        case "deluge": {
          const a = Math.min(1, e.age / 0.3, (e.dur - e.age) / 0.6);
          // A dark cloud over him, and sheets of rain.
          g.fillStyle = `rgba(30,40,70,${0.75 * a})`;
          for (let i = -2; i <= 2; i++) {
            g.beginPath();
            g.ellipse(e.x + i * 38, 70 + Math.abs(i) * 6, 52, 26, 0, 0, Math.PI * 2);
            g.fill();
          }
          g.strokeStyle = `rgba(170,215,255,${0.6 * a})`;
          g.lineWidth = 1.5;
          g.beginPath();
          for (let i = 0; i < 60; i++) {
            const rx = e.x - 100 + ((i * 37.3) % 200);
            const ry = 90 + ((time * 900 + i * 53) % (GROUND_Y - 90));
            g.moveTo(rx, ry);
            g.lineTo(rx - 3, ry + 18);
          }
          g.stroke();
          g.fillStyle = `rgba(58,160,255,${0.12 * a})`;
          g.fillRect(e.x - 110, 90, 220, GROUND_Y - 90);
          break;
        }
        case "gale": {
          const a = Math.min(1, (e.dur - e.age) / 0.6);
          g.strokeStyle = `rgba(235,245,240,${0.55 * a})`;
          g.lineWidth = 2;
          g.beginPath();
          for (let i = 0; i < 26; i++) {
            const y = 60 + ((i * 97) % (GROUND_Y - 60));
            const x = ((time * 1400 + i * 211) % (STAGE_W + 300)) - 150;
            g.moveTo(x, y);
            g.lineTo(x + 60 + (i % 3) * 30, y - 2);
          }
          g.stroke();
          // Swirls where it struck.
          g.strokeStyle = `rgba(255,255,255,${0.7 * a})`;
          for (let k = 0; k < 3; k++) {
            g.beginPath();
            for (let s = 0; s < 40; s++) {
              const ang = s * 0.35 + time * 8 + k * 2.1;
              const rr = 6 + s * 1.6 * (0.5 + t);
              const px = e.x + Math.cos(ang) * rr;
              const py = e.y - 20 + Math.sin(ang) * rr * 0.6;
              if (s === 0) g.moveTo(px, py);
              else g.lineTo(px, py);
            }
            g.stroke();
          }
          break;
        }
        case "rays": {
          const a = 1 - t;
          g.globalCompositeOperation = "lighter";
          g.translate(e.x, e.y);
          g.rotate(time * 0.6);
          for (let i = 0; i < 16; i++) {
            g.rotate((Math.PI * 2) / 16);
            const len = 200 + 500 * easeOut(Math.min(1, e.age / 0.4));
            const grad = g.createLinearGradient(0, 0, len, 0);
            grad.addColorStop(0, `rgba(255,255,255,${0.8 * a})`);
            grad.addColorStop(1, "rgba(233,216,255,0)");
            g.fillStyle = grad;
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(len, -14);
            g.lineTo(len, 14);
            g.closePath();
            g.fill();
          }
          break;
        }
        case "venom": {
          const a = 1 - t;
          g.strokeStyle = `rgba(61,220,132,${a})`;
          g.lineWidth = 3;
          // A serpent coiling once around the point of impact.
          g.beginPath();
          for (let s = 0; s <= 60; s++) {
            const ang = (s / 60) * Math.PI * 4 + time * 5;
            const rr = 34 * (1 - s / 70) * (0.6 + 0.4 * easeOut(t));
            const px = e.x + Math.cos(ang) * rr;
            const py = e.y + Math.sin(ang) * rr * 0.5;
            if (s === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.stroke();
          break;
        }
        case "bolt": {
          const flicker = this.calmFlashes || Math.sin(e.age * 70) > -0.3 ? 1 : 0.3; // steady with Reduce flashes
          g.globalCompositeOperation = "lighter";
          for (const [w, c] of [[9, `rgba(180,200,255,${0.35 * (1 - t) * flicker})`], [3, `rgba(255,255,255,${(1 - t) * flicker})`]] as const) {
            g.strokeStyle = c;
            g.lineWidth = w;
            g.lineJoin = "round";
            g.beginPath();
            e.pts!.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
            g.stroke();
          }
          break;
        }
        case "glory": {
          const a = Math.min(1, e.age / 0.3, (e.dur - e.age) / 0.8);
          g.globalCompositeOperation = "lighter";
          const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, 160);
          grad.addColorStop(0, `rgba(255,240,180,${0.8 * a})`);
          grad.addColorStop(0.5, `rgba(255,178,26,${0.35 * a})`);
          grad.addColorStop(1, "rgba(255,120,0,0)");
          g.fillStyle = grad;
          g.fillRect(e.x - 160, e.y - 160, 320, 320);
          break;
        }
        case "brahma": {
          // A pillar of light, and a shockwave rolling over the field.
          const a = Math.min(1, (e.dur - e.age) / 1.2);
          g.globalCompositeOperation = "lighter";
          const w = 50 + 40 * Math.sin(e.age * 20) * (1 - t);
          const grad = g.createLinearGradient(e.x - w, 0, e.x + w, 0);
          grad.addColorStop(0, "rgba(255,224,138,0)");
          grad.addColorStop(0.5, `rgba(255,255,240,${a})`);
          grad.addColorStop(1, "rgba(255,224,138,0)");
          g.fillStyle = grad;
          g.fillRect(e.x - w, 0, w * 2, GROUND_Y + 10);
          g.globalCompositeOperation = "source-over";
          const r = 1300 * easeOut(Math.min(1, e.age / 1.8));
          g.strokeStyle = `rgba(255,240,200,${0.8 * a})`;
          g.lineWidth = 10 * a + 1;
          g.beginPath();
          g.ellipse(e.x, e.y, r, r * 0.45, 0, 0, Math.PI * 2);
          g.stroke();
          break;
        }
      }
      g.restore();
    }
  }

  /** Serpent bodies and divine arrows. Replaces the plain arrow for divine ones. */
  renderArrow(g: CanvasRenderingContext2D, a: Arrow, time: number, plain: () => void): void {
    const from = a.from;
    if (!from) return plain();
    const def = ASTRA[from];
    g.save();
    if (from === "narayana" && !a.astra) {
      // A spinning disc of fire.
      g.translate(a.x, a.y);
      g.rotate(time * 18);
      g.shadowColor = def.glow;
      g.shadowBlur = 16;
      g.strokeStyle = "#ffe08a";
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(0, 0, 9, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const k = (i / 8) * Math.PI * 2;
        g.moveTo(Math.cos(k) * 9, Math.sin(k) * 9);
        g.lineTo(Math.cos(k) * 14, Math.sin(k) * 14);
      }
      g.stroke();
      g.restore();
      return;
    }
    if (from === "naga") {
      const t = this.trails.get(a.id);
      if (t && t.length > 2) {
        g.strokeStyle = def.color;
        g.lineCap = "round";
        for (let i = 1; i < t.length; i++) {
          const k = i / t.length;
          const wob = Math.sin(time * 18 - i * 0.9) * 5 * k;
          const nx = -(t[i].y - t[i - 1].y);
          const ny = t[i].x - t[i - 1].x;
          const nl = Math.hypot(nx, ny) || 1;
          g.lineWidth = 1 + 5 * k;
          g.beginPath();
          g.moveTo(t[i - 1].x, t[i - 1].y);
          g.lineTo(t[i].x + (nx / nl) * wob, t[i].y + (ny / nl) * wob);
          g.stroke();
        }
      }
    }
    g.restore();
    if (!drawAstraArrow(g, a, time)) plain();
  }

  /** How dark the sky is (0–1) while a Brahmastra flies, for renderers. */
  /**
   * The lights the astras cast now (stage px): fire bursts and burning
   * discs, lightning, the glory of the divine weapons, and every astra arrow
   * in flight glowing in its colour. Brightest at the start, fading with age.
   */
  /** The effects playing now, for renderers that draw them their own way (WebGL). */
  get active(): readonly Effect[] {
    return this.effects;
  }

  lights(arrows: readonly Arrow[]): PointLight[] {
    const out: PointLight[] = [];
    for (const e of this.effects) {
      const k = 1 - e.age / e.dur;
      const at = (radius: number, colour: string, intensity: number) =>
        out.push({ x: e.x, y: e.y, radius, colour: rgbOf(colour), intensity: intensity * k });
      switch (e.kind) {
        case "fireball":
          at(320, "#ff9a3a", 1.6);
          break;
        case "bolt":
          at(420, "#cfe2ff", 2.2 * k); // a flash: falls off fast
          break;
        case "glory":
        case "brahma":
          at(480, "#ffe6a0", 1.4);
          break;
        case "rays":
          at(300, "#fff0b0", 1.0);
          break;
        case "ring":
          at(240, e.color, 0.9);
          break;
        case "venom":
          at(180, "#3ddc84", 0.5);
          break;
      }
    }
    if (this.earth) {
      // Firelight from the chasm, on the teams to either side of it.
      const on = Math.min(1, reachOf(this.earth.age) / 200);
      if (on > 0) out.push({ x: CHASM_X, y: GROUND_Y + 4, radius: 330, colour: [1, 0.36, 0.1], intensity: 0.95 * on * flicker(this.clock, 5.1) });
    }
    for (const a of arrows) {
      const id = a.astra ?? a.from;
      if (id) out.push({ x: a.x, y: a.y, radius: a.astra ? 190 : 120, colour: rgbOf(ASTRA[id].glow), intensity: a.astra ? 1.1 : 0.6 });
    }
    return out;
  }

  get darkness(): number {
    return this.dim;
  }

  /** Under the arrows: the sky darkening as a Brahmastra gathers the light. */
  renderUnder(g: CanvasRenderingContext2D): void {
    if (this.dim < 0.01) return;
    g.fillStyle = `rgba(12,6,22,${this.dim})`;
    g.fillRect(-200, -200, STAGE_W + 400, GROUND_Y + 400);
  }

  /** Full-screen flashes (outside the camera). */
  renderScreen(g: CanvasRenderingContext2D, w: number, h: number): void {
    // Flashes stack, but together never cover more than the cap: the field always shows through.
    const cap = this.calmFlashes ? CALM_FLASH : MAX_FLASH;
    let covered = 0;
    for (const f of this.flashes) {
      const a = Math.min(f.alpha, (cap - covered) / (1 - covered));
      if (a <= 0) break;
      covered += a * (1 - covered);
      g.globalAlpha = a;
      g.fillStyle = f.color;
      g.fillRect(0, 0, w, h);
    }
    g.globalAlpha = 1;
  }

  clear(): void {
    this.effects = [];
    this.flashes = [];
    this.pending = null;
    this.trails.clear();
    this.earth = null;
    this.vents = [];
    this.shake = 0;
  }

  /** Mark the effects added since index `from` as `astra`'s, at `phase`. */
  private tag(from: number, astra: AstraId, phase: EffectPhase): void {
    for (let i = from; i < this.effects.length; i++) Object.assign(this.effects[i], { astra, phase });
  }

  private add(kind: EffectKind, x: number, y: number, dur: number, color: string): Effect {
    const e: Effect = { kind, x, y, age: 0, dur, color };
    this.effects.push(e);
    return e;
  }
}

/**
 * The invocation guide: a ring on the enemy's heart whose inner circle is
 * the tolerance, filling as the mantra gathers, and a marker where the
 * arrow would pass.
 */
export function drawInvocation(
  g: CanvasRenderingContext2D,
  def: AstraDef,
  heart: { x: number; y: number },
  closest: { x: number; y: number } | null,
  progress: number,
  aligned: boolean,
  invoked: boolean,
  shoulder: { x: number; y: number },
  time: number,
): void {
  g.save();
  // Aura around the archer, growing with the mantra.
  const pulse = invoked ? 0.5 + 0.5 * Math.sin(time * 18) : 0;
  const auraR = 30 + 40 * progress + 10 * pulse;
  g.globalCompositeOperation = "lighter";
  const aura = g.createRadialGradient(shoulder.x, shoulder.y, 0, shoulder.x, shoulder.y, auraR);
  aura.addColorStop(0, hexA(def.glow, 0.15 + 0.45 * progress + 0.2 * pulse));
  aura.addColorStop(1, hexA(def.color, 0));
  g.fillStyle = aura;
  g.beginPath();
  g.arc(shoulder.x, shoulder.y, auraR, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = "source-over";

  // Where the arrow would pass, and how far that is from true.
  if (closest && !aligned) {
    g.strokeStyle = "rgba(255,255,255,0.45)";
    g.lineWidth = 1;
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(closest.x, closest.y);
    g.lineTo(heart.x, heart.y);
    g.stroke();
    g.setLineDash([]);
  }
  if (closest) {
    g.fillStyle = aligned ? def.glow : "rgba(255,255,255,0.8)";
    g.beginPath();
    g.moveTo(closest.x, closest.y - 4);
    g.lineTo(closest.x + 4, closest.y);
    g.lineTo(closest.x, closest.y + 4);
    g.lineTo(closest.x - 4, closest.y);
    g.closePath();
    g.fill();
  }

  // Tolerance circle: the arrow's path must pass inside it.
  g.strokeStyle = aligned ? def.glow : hexA(def.color, 0.7);
  g.lineWidth = aligned ? 2 : 1.2;
  g.beginPath();
  g.arc(heart.x, heart.y, def.tolerance, 0, Math.PI * 2);
  g.stroke();

  // Mantra ring.
  const R = 26;
  g.strokeStyle = "rgba(255,255,255,0.18)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(heart.x, heart.y, R, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = invoked ? "#ffffff" : def.color;
  g.shadowColor = def.glow;
  g.shadowBlur = invoked ? 18 : 6;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(heart.x, heart.y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  g.stroke();
  g.shadowBlur = 0;
  // Turning marks, like a yantra.
  g.strokeStyle = hexA(def.glow, 0.6);
  g.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const k = time * (aligned ? 1.5 : 0.4) + (i * Math.PI) / 4;
    g.beginPath();
    g.moveTo(heart.x + Math.cos(k) * (R + 4), heart.y + Math.sin(k) * (R + 4));
    g.lineTo(heart.x + Math.cos(k) * (R + 9), heart.y + Math.sin(k) * (R + 9));
    g.stroke();
  }
  g.restore();
}

/** The astra's name, top centre, while it is being invoked or as it flies. */
/**
 * The opponent invoking an astra: an aura that swells around him and a
 * mantra ring closing on the player's heart. `progress` 0–1.
 */
export function drawFoeInvocation(
  g: CanvasRenderingContext2D,
  def: AstraDef,
  shoulder: { x: number; y: number },
  target: { x: number; y: number },
  progress: number,
  time: number,
): void {
  g.save();
  const pulse = 0.5 + 0.5 * Math.sin(time * (6 + 14 * progress));
  const auraR = 34 + 50 * progress + 8 * pulse;
  g.globalCompositeOperation = "lighter";
  const aura = g.createRadialGradient(shoulder.x, shoulder.y, 0, shoulder.x, shoulder.y, auraR);
  aura.addColorStop(0, hexA(def.glow, 0.25 + 0.5 * progress));
  aura.addColorStop(1, hexA(def.color, 0));
  g.fillStyle = aura;
  g.beginPath();
  g.arc(shoulder.x, shoulder.y, auraR, 0, Math.PI * 2);
  g.fill();
  // Sigils turning around him.
  g.fillStyle = hexA(def.glow, 0.5 + 0.4 * pulse);
  for (let i = 0; i < 6; i++) {
    const k = -time * 1.2 + (i * Math.PI) / 3;
    const r = 46 + 6 * progress;
    g.beginPath();
    g.arc(shoulder.x + Math.cos(k) * r, shoulder.y + Math.sin(k) * r * 0.6, 2.5, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  // A ring closing on the player's heart: the danger.
  const R = 70 - 44 * progress;
  g.strokeStyle = hexA(def.color, 0.35 + 0.5 * pulse);
  g.lineWidth = 2;
  g.setLineDash([6, 5]);
  g.beginPath();
  g.arc(target.x, target.y, R, time * 0.8, time * 0.8 + Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

export function drawAstraTitle(
  g: CanvasRenderingContext2D,
  def: AstraDef,
  hint: string,
  alpha: number,
): void {
  g.save();
  g.globalAlpha = alpha;
  g.textAlign = "center";
  g.shadowColor = def.glow;
  g.shadowBlur = 12;
  g.fillStyle = def.glow;
  g.font = "600 22px Palatino, 'Palatino Linotype', serif";
  g.fillText(`${def.devanagari}  ·  ${def.name}`, STAGE_W / 2, 104);
  g.shadowBlur = 0;
  g.font = "500 12px system-ui, sans-serif";
  g.fillStyle = "rgba(246,236,216,0.85)";
  g.fillText(hint, STAGE_W / 2, 124);
  g.restore();
}

let titlesWarm = false;

/**
 * Shape and rasterise every astra's title once, off screen, so the first
 * one shown in a duel doesn't stall a frame (Devanagari shaping with a
 * glow took ~40 ms the first time on a slow CPU). Call it while the
 * introduction is on screen; it runs once per page.
 */
export function warmAstraTitles(defs: readonly AstraDef[]): void {
  if (titlesWarm || typeof document === "undefined") return;
  titlesWarm = true;
  const g = document.createElement("canvas").getContext("2d");
  if (!g) return;
  g.canvas.width = STAGE_W;
  g.canvas.height = 140;
  for (const def of defs) drawAstraTitle(g, def, "Strike him to break the mantra, or answer with it", 1);
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

