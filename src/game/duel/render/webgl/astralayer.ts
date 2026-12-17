import { GROUND_Y } from "../../layout";
import type { Arrow } from "../../sim";
import type { DuelView } from "../../view";
import type { Atmosphere } from "../atmosphere";
import type { Effect } from "../astras";
import { flicker, type PointLight } from "../lights";
import type { Flipbooks, Play } from "./flipbooks";
import type { Shockwaves } from "./shockwave";

/** px per metre of sim in a flipbook cell at scale 1 (256 px cells frame 2.8 m). */
const CELL_PX_PER_M = 256 / 2.8;

interface Fire {
  x: number;
  y: number;
  age: number;
  life: number;
  radius: number;
  intensity: number;
  seed: number;
}

/**
 * The astras drawn on the GPU (G5): each astra's flipbooks, lights and
 * distortion, started when AstraFx (which owns what happens, and when) adds
 * an effect. What this layer draws it claims, so the 2D overlay skips it;
 * the rest stays on the overlay until its own step. Nothing is claimed
 * before the flipbooks arrive, so astras look as before until then.
 */
export class AstraLayer {
  private readonly seen = new WeakSet<Effect>();
  private readonly claimed = new WeakSet<Effect>();
  /** Things to start a little later (a smoke column after the blast). */
  private queue: { at: number; run: () => void }[] = [];
  private clock = 0;
  /** The duel's AstraFx (a new one each round: start clean). */
  private fx: DuelView["astraFx"] | null = null;
  /** Flames riding astra arrows, by arrow id. */
  private readonly heads = new Map<number, Play>();
  /** Fires burning on the ground (lit). */
  private fires: Fire[] = [];

  constructor(
    private readonly books: Flipbooks,
    private readonly shock: Shockwaves,
  ) {}

  /** Whether this layer draws the effect (so the overlay must not). */
  handles = (e: Effect): boolean => this.claimed.has(e);

  /** Whether this layer (with the arrow layer's shaft) draws the astra arrow (so the overlay must not). */
  drawsArrow = (a: Arrow): boolean => this.books.ready && a.astra === "agneya";

  update(view: DuelView, dt: number, air: Atmosphere): void {
    if (view.astraFx !== this.fx) {
      if (this.fx) this.clear();
      this.fx = view.astraFx;
    }
    this.clock += dt;
    if (this.books.ready) {
      for (const e of view.astraFx.active) {
        if (this.seen.has(e)) continue;
        this.seen.add(e);
        if (this.start(e, air)) this.claimed.add(e);
      }
    }
    const due = this.queue.filter((q) => q.at <= this.clock);
    if (due.length) {
      this.queue = this.queue.filter((q) => q.at > this.clock);
      for (const q of due) q.run();
    }
    this.followArrows(view.sim.arrows);
    for (const f of this.fires) f.age += dt;
    this.fires = this.fires.filter((f) => f.age < f.life);
  }

  /** Light from what this layer draws: fires on the ground. */
  lights(): PointLight[] {
    return this.fires.map((f) => {
      const fade = Math.min(1, f.age / 0.2, (f.life - f.age) / 0.8);
      return { x: f.x, y: f.y, radius: f.radius, colour: [1, 0.55, 0.22], intensity: f.intensity * fade * flicker(this.clock, f.seed) };
    });
  }

  clear(): void {
    this.queue = [];
    this.fires = [];
    for (const p of this.heads.values()) this.books.stop(p);
    this.heads.clear();
    this.books.clear();
    this.shock.clear();
  }

  private later(delay: number, run: () => void): void {
    this.queue.push({ at: this.clock + delay, run });
  }

  /** Start an effect's GPU look; false to leave it to the overlay. */
  private start(e: Effect, air: Atmosphere): boolean {
    if (e.astra === "agneya" && e.phase === "burst" && e.kind === "fireball") {
      this.agneyaBurst(e.x, e.y, air);
      return true;
    }
    if (e.astra === "agneya" && e.phase === "loose" && e.kind === "ring") {
      // At the bow: a burst of flame from the arrowhead, and its light.
      this.books.play("fireball_fire", e.x, e.y + 6, { scale: 0.32, blend: "add", speed: 1.6 });
      this.fires.push({ x: e.x, y: e.y, age: 0, life: 0.7, radius: 200, intensity: 1.2, seed: e.x });
      return true;
    }
    return false;
  }

  /** Agneyastra lands: a fireball rolling up into smoke, a shockwave, a column of smoke, and the ground burning for 3 s. */
  private agneyaBurst(x: number, y: number, air: Atmosphere): void {
    const b = this.books;
    const scale = 1.05;
    // The ball's centre sat 0.1 m above the sim's foot.
    const foot = y + 0.1 * CELL_PX_PER_M * scale;
    b.play("fireball_smoke", x, foot, { scale, tint: air.smoke, fadeOut: 0.5 });
    b.play("fireball_fire", x, foot, { scale, blend: "add", tint: 0xffc890, alpha: 0.85 });
    this.shock.add(x, y, 360, 0.75, 14);
    // The ground burning where it fell: low, spread flames, each at its own pace.
    const ground = [
      { dx: -46, s: 0.36, d: 0.3 },
      { dx: -22, s: 0.5, d: 0.15 },
      { dx: 2, s: 0.58, d: 0.1 },
      { dx: 26, s: 0.46, d: 0.2 },
      { dx: 48, s: 0.32, d: 0.35 },
    ];
    for (const [i, g] of ground.entries()) {
      this.later(g.d, () =>
        b.play("flame_fire", x + g.dx, GROUND_Y + 8, {
          scale: g.s,
          squash: 0.8,
          blend: "add",
          life: 3 - g.d,
          fadeIn: 0.25,
          fadeOut: 1,
          alpha: 0.8,
          speed: 0.8 + i * 0.09,
          flipX: i % 2 === 1,
        }),
      );
    }
    this.fires.push({ x, y: GROUND_Y - 10, age: 0, life: 3.2, radius: 260, intensity: 1.3, seed: x * 0.37 });
  }

  /** Keep each burning arrowhead on its arrow, its flames streaming back from the tip. */
  private followArrows(arrows: readonly Arrow[]): void {
    const alive = new Set<number>();
    for (const a of arrows) {
      if (!this.drawsArrow(a)) continue;
      alive.add(a.id);
      let p = this.heads.get(a.id);
      if (!p) {
        p = this.books.play("flame_fire", a.x, a.y, { scale: 0.32, squash: 1.4, blend: "add", life: 60, fadeOut: 0.15 }) ?? undefined;
        if (!p) continue;
        this.heads.set(a.id, p);
      }
      const angle = Math.atan2(a.vy, a.vx);
      // The cell's up (the flames' rise) points back along the flight.
      p.sprite.rotation = angle - Math.PI / 2;
      p.sprite.position.set(a.x, a.y);
    }
    for (const [id, p] of this.heads) {
      if (alive.has(id)) continue;
      this.books.stop(p);
      this.heads.delete(id);
    }
  }
}
