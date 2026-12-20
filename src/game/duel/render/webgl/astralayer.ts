import { Color, Container, Graphics, Sprite, Texture, TilingSprite } from "pixi.js";
import { ASTRA } from "../../../data/astras";
import { GROUND_Y, LOCAL, STAGE_W, toWorld, type Side } from "../../layout";
import type { Arrow } from "../../sim";
import type { DuelView } from "../../view";
import { depthAt } from "../fissure";
import type { Atmosphere } from "../atmosphere";
import type { Effect } from "../astras";
import { flicker, type PointLight } from "../lights";
import { paintStamp, STAMP_FRAMES, STAMP_H, STAMP_LOOP, STAMP_TIP, STAMP_W, stampKeyOf, type StampKey } from "./arrowstamps";
import type { Flipbooks, Play } from "./flipbooks";
import type { Shockwaves } from "./shockwave";

/** px per metre of sim in a flipbook cell at scale 1 (256 px cells frame 2.8 m). */
const CELL_PX_PER_M = 256 / 2.8;

/** A sheet of rain, wind or cloud: faded in and out over its life, its texture scrolling. */
interface Sheet {
  sprite: Sprite | TilingSprite;
  age: number;
  life: number;
  fadeIn: number;
  fadeOut: number;
  alpha: number;
  /** Scroll, px/s (tiling sheets); or drift (plain sprites). */
  vx: number;
  vy: number;
  /** Plain sprites: grow to this many times their size over their life (centred), and spin (rad/s). */
  grow?: number;
  spin?: number;
  w0?: number;
  h0?: number;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** Seamless streaks (white): slanted rain, or level wind. */
function streakTexture(kind: "rain" | "wind"): Texture {
  const [c, g] = canvas(256, 256);
  let seed = kind === "rain" ? 5 : 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.lineCap = "round";
  for (let i = 0; i < (kind === "rain" ? 90 : 26); i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const len = kind === "rain" ? 14 + rnd() * 18 : 40 + rnd() * 90;
    g.strokeStyle = `rgba(255,255,255,${0.25 + rnd() * 0.55})`;
    g.lineWidth = kind === "rain" ? 1 + rnd() * 0.8 : 1 + rnd() * 1.5;
    for (const dx of [-256, 0, 256])
      for (const dy of [-256, 0, 256]) {
        g.beginPath();
        g.moveTo(x + dx, y + dy);
        if (kind === "rain") g.lineTo(x + dx - len * 0.18, y + dy + len);
        else g.lineTo(x + dx + len, y + dy - len * 0.03);
        g.stroke();
      }
  }
  return Texture.from(c);
}

/** A column of pouring water (white): dense streaks over a sheen, fading out at both sides; tiles vertically. */
function columnTexture(): Texture {
  const W = 220;
  const [c, g] = canvas(W, 256);
  let seed = 21;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.lineCap = "round";
  for (let i = 0; i < 140; i++) {
    const x = rnd() * W;
    const y = rnd() * 256;
    const len = 20 + rnd() * 30;
    g.strokeStyle = `rgba(255,255,255,${0.3 + rnd() * 0.6})`;
    g.lineWidth = 1 + rnd() * 1.2;
    for (const dy of [-256, 0, 256]) {
      g.beginPath();
      g.moveTo(x, y + dy);
      g.lineTo(x - len * 0.06, y + dy + len);
      g.stroke();
    }
  }
  // Soft sides.
  g.globalCompositeOperation = "destination-in";
  const fade = g.createLinearGradient(0, 0, W, 0);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.25, "rgba(0,0,0,1)");
  fade.addColorStop(0.75, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, W, 256);
  return Texture.from(c);
}

/** A soft round glow (white). */
function glowTexture(): Texture {
  const [c, g] = canvas(128, 128);
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.25, "rgba(255,255,255,0.5)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return Texture.from(c);
}

/** A thin soft ring (white). */
function ringTexture(): Texture {
  const [c, g] = canvas(256, 256);
  for (const [w, a] of [
    [14, 0.12],
    [6, 0.35],
    [2, 1],
  ] as const) {
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = w;
    g.beginPath();
    g.arc(128, 128, 112, 0, Math.PI * 2);
    g.stroke();
  }
  return Texture.from(c);
}

/** Narayana's chakra (white, tinted gold): a rim, a hub and teeth of flame round it. */
function chakraTexture(): Texture {
  const [c, g] = canvas(128, 128);
  g.translate(64, 64);
  const halo = g.createRadialGradient(0, 0, 20, 0, 0, 64);
  halo.addColorStop(0, "rgba(255,255,255,0.55)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = halo;
  g.fillRect(-64, -64, 128, 128);
  g.fillStyle = "#ffffff";
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const k = (i / 16) * Math.PI * 2;
    g.moveTo(Math.cos(k) * 30, Math.sin(k) * 30);
    g.lineTo(Math.cos(k + 0.2) * 50, Math.sin(k + 0.2) * 50);
    g.lineTo(Math.cos(k + 0.39) * 30, Math.sin(k + 0.39) * 30);
  }
  g.fill();
  g.strokeStyle = "#ffffff";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, 30, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const k = (i / 8) * Math.PI * 2;
    g.moveTo(Math.cos(k) * 8, Math.sin(k) * 8);
    g.lineTo(Math.cos(k) * 28, Math.sin(k) * 28);
  }
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 8, 0, Math.PI * 2);
  g.fill();
  return Texture.from(c);
}

/** A bank of storm cloud (white, tinted): soft puffs along a band, fading at its ends. */
function cloudTexture(): Texture {
  const [c, g] = canvas(512, 160);
  let seed = 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) {
    const x = 40 + rnd() * 432;
    const y = 50 + rnd() * 60;
    const r = 30 + rnd() * 45;
    const edge = Math.min(1, x / 120, (512 - x) / 120);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.35 * edge})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Puffs reach past the canvas: fade its top and bottom so no straight edge shows.
  g.globalCompositeOperation = "destination-in";
  const fade = g.createLinearGradient(0, 0, 0, 160);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.2, "rgba(0,0,0,1)");
  fade.addColorStop(0.75, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 512, 160);
  return Texture.from(c);
}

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
/** Seconds into an effect after which the layer leaves it to the 2D overlay. */
const LATE_START = 0.25;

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
  /** Rain, wind and cloud, over the field. */
  readonly view = new Container();
  private sheets: Sheet[] = [];
  /** Lightning bolts: the path AstraFx chose, forked and redrawn as it flickers. */
  private bolts: { g: Graphics; age: number; life: number; pts: { x: number; y: number }[]; seed: number }[] = [];
  /** Serpents' bodies, redrawn each frame along their arrows' paths; their heads, by arrow id. */
  private readonly serpentBodies = new Graphics();
  private readonly serpentHeads = new Map<number, Sprite>();
  /** Garudas of fire in flight, by arrow id: the flames that make him. */
  private readonly garudas = new Map<number, { parts: Play[]; core: Sprite; t: number }>();
  /** The trance's halo over an archer Sammohanastra has struck. */
  private readonly halos: Record<Side, Graphics> = { player: new Graphics(), enemy: new Graphics() };
  private textures: { rain: Texture; wind: Texture; cloud: Texture; column: Texture; glow: Texture; ring: Texture; chakra: Texture } | null = null;
  /** Each astra's look in flight, painted once (on first sight) into a strip of frames. */
  private readonly stamps = new Map<StampKey, ReturnType<typeof paintStamp>>();
  /** Astra arrows in flight, by arrow id: their painted look, and (Narayana's discs, Brahmastra) what glows round it. */
  private readonly flying = new Map<number, { sprite: Sprite; key: StampKey | "disc"; glow?: Sprite; ring?: Sprite }>();
  /** Reduce flashes: blooms kept dim. */
  private calm = false;

  constructor(
    private readonly books: Flipbooks,
    private readonly shock: Shockwaves,
  ) {}

  /** Whether this layer draws the effect (so the overlay must not). */
  handles = (e: Effect): boolean => this.claimed.has(e);

  /**
   * Whether this layer draws the astra arrow (so the overlay must not): once
   * the flipbooks are here, every arrow born of an astra.
   */
  drawsArrow = (a: Arrow): boolean => this.books.ready && !!a.from;

  /** Arrows shown by their painted look (the rest have their own: flames, serpent, Garuda, discs). */
  private stamped(a: Arrow): boolean {
    if (a.astra === "agneya" || a.astra === "sauparna") return false;
    if (a.astra === "naga") return !this.books.has("naga_head");
    return stampKeyOf(a) !== null;
  }

  /** Astra arrows whose shaft the arrow layer draws under this layer's dressing (Agneyastra's burning head). */
  drawsShaft = (a: Arrow): boolean => this.books.ready && a.astra === "agneya";

  update(view: DuelView, dt: number, air: Atmosphere): void {
    if (view.astraFx !== this.fx) {
      if (this.fx) this.clear();
      this.fx = view.astraFx;
    }
    this.clock += dt;
    this.calm = view.astraFx.calm;
    view.astraFx.smokeDrawn = this.books.ready;
    if (this.books.ready) {
      for (const e of view.astraFx.active) {
        if (this.seen.has(e)) continue;
        this.seen.add(e);
        // One already under way when the flipbooks arrive (or the renderer
        // was rebuilt) stays with the 2D overlay: started here it would play
        // its whole length again, outliving the effect and its light.
        if (e.age > LATE_START) continue;
        if (this.start(e, air)) this.claimed.add(e);
      }
    }
    const due = this.queue.filter((q) => q.at <= this.clock);
    if (due.length) {
      this.queue = this.queue.filter((q) => q.at > this.clock);
      for (const q of due) q.run();
    }
    this.followArrows(view.sim.arrows);
    this.drawSerpents(view);
    this.flyGarudas(view.sim.arrows, dt);
    this.flyStamped(view.sim.arrows);
    for (const f of this.fires) f.age += dt;
    this.fires = this.fires.filter((f) => f.age < f.life);
    this.updateSheets(dt);
    this.updateBolts(dt);
    this.updateHalos(view);
  }

  /** A still from the flipbook atlas (the serpent's head), once it has arrived. */
  private atlasFrame(name: string): Texture | null {
    return this.books.frame(name);
  }

  private tex() {
    return (this.textures ??= {
      rain: streakTexture("rain"),
      wind: streakTexture("wind"),
      cloud: cloudTexture(),
      column: columnTexture(),
      glow: glowTexture(),
      ring: ringTexture(),
      chakra: chakraTexture(),
    });
  }

  /** A tiling sheet over (x, y, w, h), scrolling at (vx, vy), tinted, for `life` s. */
  private sheet(texture: Texture, x: number, y: number, w: number, h: number, o: Partial<Omit<Sheet, "sprite" | "age">> & { tint?: number; tiling?: boolean; fitX?: boolean; blend?: "add" | "normal" }): void {
    const sprite = o.tiling === false ? new Sprite(texture) : new TilingSprite({ texture, width: w, height: h });
    if (o.fitX && sprite instanceof TilingSprite) sprite.tileScale.x = w / texture.width; // one tile across
    sprite.position.set(x, y);
    if (o.tiling === false) {
      sprite.width = w;
      sprite.height = h;
    }
    sprite.tint = o.tint ?? 0xffffff;
    sprite.blendMode = o.blend ?? "normal";
    sprite.alpha = 0;
    this.view.addChild(sprite);
    const sheet: Sheet = { sprite, age: 0, life: o.life ?? 1, fadeIn: o.fadeIn ?? 0.2, fadeOut: o.fadeOut ?? 0.4, alpha: o.alpha ?? 1, vx: o.vx ?? 0, vy: o.vy ?? 0 };
    if (o.grow !== undefined || o.spin !== undefined) {
      // Centred on (x, y), w × h, growing and spinning.
      sprite.anchor.set(0.5);
      Object.assign(sheet, { grow: o.grow ?? 1, spin: o.spin ?? 0, w0: w, h0: h });
    }
    this.sheets.push(sheet);
  }

  /** A glow (or ring) centred at (x, y), added, growing and spinning. */
  private bloom(texture: Texture, x: number, y: number, w: number, h: number, tint: number, o: Partial<Omit<Sheet, "sprite" | "age">>): void {
    // Reduce flashes: big blooms (that light much of the screen) are kept soft.
    const dim = this.calm && Math.max(w, h) * (o.grow ?? 1) > 300 ? 0.35 : 1;
    this.sheet(texture, x, y, w, h, { tiling: false, blend: "add", tint, grow: o.grow ?? 1, spin: o.spin ?? 0, ...o, alpha: (o.alpha ?? 1) * dim });
  }

  private updateSheets(dt: number): void {
    for (const s of this.sheets) {
      s.age += dt;
      const k = Math.max(0, Math.min(1, s.age / s.fadeIn, (s.life - s.age) / s.fadeOut));
      s.sprite.alpha = s.alpha * k;
      if (s.sprite instanceof TilingSprite) {
        s.sprite.tilePosition.x += s.vx * dt;
        s.sprite.tilePosition.y += s.vy * dt;
      } else {
        s.sprite.x += s.vx * dt;
        s.sprite.y += s.vy * dt;
      }
      if (s.grow !== undefined) {
        const t = Math.min(1, s.age / s.life);
        const g = 1 + (s.grow - 1) * (1 - (1 - t) ** 2);
        s.sprite.width = s.w0! * g;
        s.sprite.height = s.h0! * g;
        s.sprite.rotation += (s.spin ?? 0) * dt;
      }
    }
    const done = this.sheets.filter((s) => s.age >= s.life);
    if (!done.length) return;
    for (const s of done) s.sprite.destroy();
    this.sheets = this.sheets.filter((s) => s.age < s.life);
  }

  destroy(): void {
    // The canvas renderer that may follow draws the blasts' smoke again.
    if (this.fx) this.fx.smokeDrawn = false;
    this.clear();
    this.view.destroy({ children: true });
    if (this.textures) for (const t of Object.values(this.textures)) t.destroy(true);
    for (const st of this.stamps.values()) st?.source.destroy();
    this.stamps.clear();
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
    for (const s of this.sheets) s.sprite.destroy();
    this.sheets = [];
    for (const b of this.bolts) b.g.destroy();
    this.bolts = [];
    for (const h of this.serpentHeads.values()) h.destroy();
    this.serpentHeads.clear();
    this.serpentBodies.clear();
    for (const g of this.garudas.values()) g.core.destroy();
    this.garudas.clear();
    for (const f of this.flying.values()) this.dropFlying(f);
    this.flying.clear();
  }

  private later(delay: number, run: () => void): void {
    this.queue.push({ at: this.clock + delay, run });
  }

  /** Start an effect's GPU look; false to leave it to the overlay. */
  private start(e: Effect, air: Atmosphere): boolean {
    if (e.phase === "counter" && e.kind === "ring" && e.astra !== "prajna" && e.astra !== "sauparna") {
      this.clash(e);
      return true;
    }
    if (e.astra === "narayana" && e.kind === "glory") {
      this.narayanaChakra(e);
      return true;
    }
    if (e.astra === "brahma" && e.kind === "brahma") {
      this.brahmaBurst(e, air);
      return true;
    }
    if (e.astra === "brahma" && e.kind === "fireball" && e.phase === "split") {
      // Fire leaping from the split earth: gone before it fills its flipbook's cell.
      const k = depthAt(e.y); // smaller toward the horizon
      this.books.play("fireball_fire", e.x, e.y + 8 * k, { scale: 0.55 * k, blend: "add", tint: 0xff8a40, life: 0.5, fadeOut: 0.32, flipX: e.x % 2 > 1 });
      this.books.play("flame_fire", e.x, e.y + 4 * k, { scale: 0.62 * k, squash: 0.85, blend: "add", tint: 0xff9a50, life: 1.5, fadeIn: 0.1, fadeOut: 0.9, alpha: 0.8 });
      return true;
    }
    if (e.astra === "brahma" && e.kind === "ring" && e.phase === "loose") {
      // At the bow: a corona swelling round the arrow as it leaves.
      const t = this.tex();
      this.bloom(t.glow, e.x, e.y, 160, 160, 0xfff6dc, { life: 1, fadeIn: 0.05, fadeOut: 0.8, grow: 2.2 });
      this.bloom(t.ring, e.x, e.y, 60, 60, 0xffe08a, { life: 1, fadeIn: 0.02, fadeOut: 0.8, grow: 6 });
      return true;
    }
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
    if (e.astra === "varuna" && e.kind === "rain") {
      this.varunaRain(e.dur);
      return true;
    }
    if (e.astra === "varuna" && e.kind === "deluge") {
      this.varunaDeluge(e.x, e.dur);
      return true;
    }
    if (e.astra === "varuna" && e.kind === "ring") {
      // At the bow and on landing: a burst of spray instead of a ring.
      this.books.play("mist_smoke", e.x, e.y + 20, { scale: 0.45, tint: 0xd8ecff, alpha: 0.8, speed: 1.4 });
      return true;
    }
    if (e.astra === "vayavya" && (e.kind === "gust" || e.kind === "gale")) {
      this.vayavya(e, air);
      return true;
    }
    if (e.astra === "vayavya" && e.kind === "ring") {
      this.shock.add(e.x, e.y, 130, 0.5, 7); // the air itself buckles
      return true;
    }
    if (e.astra === "sammohana" && e.kind === "rays") {
      // A blinding flare: a white bloom, a long streak across it, and a ring racing out.
      const t = this.tex();
      this.bloom(t.glow, e.x, e.y, 260, 260, 0xf4eeff, { life: 1.6, fadeIn: 0.05, fadeOut: 1.2, grow: 2.2 });
      this.bloom(t.glow, e.x, e.y, 900, 46, 0xe4d8ff, { life: 1.2, fadeIn: 0.05, fadeOut: 0.9, grow: 1.4 });
      this.bloom(t.ring, e.x, e.y, 60, 60, 0xd9c8ff, { life: 1.1, fadeIn: 0.02, fadeOut: 0.8, grow: 9 });
      return true;
    }
    if (e.astra === "sammohana" && e.kind === "ring") {
      // At the bow: an orb of soft light swelling and going.
      this.bloom(this.tex().glow, e.x, e.y, 70, 70, 0xe9d8ff, { life: 0.7, fadeIn: 0.05, fadeOut: 0.6, grow: 2.5 });
      return true;
    }
    if (e.astra === "anjalika" && (e.kind === "ring" || e.kind === "glory")) {
      // At the bow a swelling of gold; where it strikes, a flare with a long streak, and the air thrown back.
      const t = this.tex();
      if (e.kind === "ring") this.bloom(t.ring, e.x, e.y, 50, 50, 0xffc861, { life: 0.9, fadeIn: 0.02, fadeOut: 0.7, grow: e.phase === "burst" ? 9 : 4 });
      if (e.phase === "loose") this.bloom(t.glow, e.x, e.y, 110, 110, 0xffe2a0, { life: 0.8, fadeIn: 0.05, fadeOut: 0.6, grow: 2 });
      if (e.kind === "glory") {
        this.bloom(t.glow, e.x, e.y, 240, 240, 0xfff0c8, { life: 1.5, fadeIn: 0.03, fadeOut: 1.2, grow: 2 });
        this.bloom(t.glow, e.x, e.y, 900, 40, 0xffd890, { life: 1.1, fadeIn: 0.03, fadeOut: 0.9, grow: 1.4 });
        this.shock.add(e.x, e.y, 340, 0.7, 12);
      }
      return true;
    }
    if (e.astra === "prajna" && (e.kind === "ring" || e.kind === "glory")) {
      this.prajna(e);
      return true;
    }
    if (e.astra === "naga" && (e.kind === "venom" || e.kind === "ring")) {
      // Green mist where the serpent is loosed or strikes, and venom smoke coiling up from the strike.
      const strike = e.kind === "venom";
      this.books.play("mist_smoke", e.x, e.y + 24, { scale: strike ? 0.7 : 0.45, tint: 0x7ee0a0, alpha: 0.75 });
      if (strike) {
        for (const [i, dx] of [-16, 14].entries()) {
          this.later(0.1 + i * 0.15, () =>
            this.books.play("smoke_smoke", e.x + dx, e.y + 40, { scale: 0.35, tint: 0x3d8c5a, alpha: 0.6, fadeIn: 0.2, fadeOut: 0.8, speed: 1.8, flipX: i === 1 }),
          );
        }
      }
      return true;
    }
    if (e.astra === "sauparna" && (e.kind === "ring" || e.kind === "glory")) {
      // Garuda's talons strike: a flash of gold, his fire bursting, the air thrown back.
      const t = this.tex();
      this.bloom(t.glow, e.x, e.y, 200, 200, 0xffe08a, { life: 0.7, fadeIn: 0.02, fadeOut: 0.6, grow: 1.6 });
      this.bloom(t.ring, e.x, e.y, 50, 50, 0xffcc4d, { life: 0.8, fadeIn: 0.02, fadeOut: 0.6, grow: 6 });
      if (e.phase === "counter") {
        this.books.play("fireball_fire", e.x, e.y + 10, { scale: 0.55, blend: "add", tint: 0xffd890, speed: 1.4 });
        this.shock.add(e.x, e.y, 220, 0.6, 9);
      }
      return true;
    }
    if (e.astra === "aindra" && e.kind === "bolt" && e.pts) {
      this.bolt(e);
      return true;
    }
    if (e.astra === "aindra" && e.kind === "ring" && e.phase === "loose") {
      // The sky darkens over the field, as before a storm.
      this.sheet(this.tex().cloud, -100, -80, STAGE_W + 200, 260, { tiling: false, tint: 0x0c1020, alpha: 0.85, life: 1.6, fadeIn: 0.3, fadeOut: 0.9 });
      this.bloom(this.tex().glow, e.x, e.y, 60, 60, 0xffe08a, { life: 0.5, fadeOut: 0.4, grow: 2 });
      return true;
    }
    return this.generic(e);
  }

  /**
   * What no astra above has a look of its own for: a ring of its light, a
   * glow, or a fireball in its colour (Narayana's burning discs landing).
   */
  private generic(e: Effect): boolean {
    const t = this.tex();
    const tint = new Color(e.color).toNumber();
    switch (e.kind) {
      case "ring":
        this.bloom(t.ring, e.x, e.y, 40, 40, tint, { life: e.dur, fadeIn: 0.02, fadeOut: e.dur * 0.7, grow: 4 });
        this.bloom(t.glow, e.x, e.y, 60, 60, tint, { life: e.dur * 0.7, fadeIn: 0.02, fadeOut: e.dur * 0.5, grow: 1.6, alpha: 0.7 });
        return true;
      case "fireball": {
        const scale = 0.25 + 0.45 * e.dur;
        this.books.play("fireball_fire", e.x, e.y + 8, { scale, blend: "add", tint, speed: 1.3 });
        if (e.y >= GROUND_Y - 4) {
          this.books.play("flame_fire", e.x, GROUND_Y + 8, { scale: 0.28, squash: 0.8, blend: "add", life: 1.4, fadeIn: 0.1, fadeOut: 0.8, alpha: 0.75, tint });
        }
        return true;
      }
      default:
        this.bloom(t.glow, e.x, e.y, 120, 120, tint, { life: e.dur, fadeIn: 0.05, fadeOut: e.dur * 0.6, grow: 1.5, alpha: 0.8 });
        return true;
    }
  }

  /**
   * Two astras meet: a flare in each one's colour, greater with their
   * power, the air thrown back, and (where water or wind meets fire) a
   * cloud of steam. AstraFx adds one ring per side of the clash.
   */
  private clash(e: Effect): void {
    const t = this.tex();
    const own = e.color === ASTRA[e.astra!].glow;
    const id = own ? e.astra! : (e.against ?? e.astra!);
    const tint = new Color(ASTRA[id].color).toNumber();
    const power = e.power ?? 1;
    const k = 0.7 + 0.3 * power;
    this.bloom(t.glow, e.x, e.y, 180 * k, 180 * k, tint, { life: 0.8 * k, fadeIn: 0.02, fadeOut: 0.7 * k, grow: own ? 1.6 : 2.1 });
    this.bloom(t.ring, e.x, e.y, 50 * k, 50 * k, tint, { life: e.dur, fadeIn: 0.02, fadeOut: e.dur * 0.7, grow: own ? 6 : 8 });
    if (own) {
      // A streak across the clash, the two powers' meeting line.
      this.bloom(t.glow, e.x, e.y, 420 * k, 26 * k, 0xffffff, { life: 0.5, fadeIn: 0.02, fadeOut: 0.45, grow: 1.5, alpha: 0.8 });
      this.shock.add(e.x, e.y, [240, 360, 600][power - 1], 0.7, [8, 12, 18][power - 1]);
      return;
    }
    if (e.astra === "agneya" || e.against === "agneya") {
      // Steam: fire meeting its answer.
      this.books.play("mist_smoke", e.x, e.y + 30, { scale: 0.8, tint: 0xeef4ff, alpha: 0.85, speed: 0.8 });
      this.later(0.15, () => this.books.play("smoke_smoke", e.x + 10, e.y + 50, { scale: 0.45, tint: 0xf0f4f8, alpha: 0.7, fadeIn: 0.2, fadeOut: 1, speed: 1.4 }));
    }
  }

  /**
   * Narayanastra: at the bow, a chakra forming; at the strike, the great
   * chakra wheeling in the sky over its target, raining the burning discs.
   * (Its light, like the fireballs' and Brahmastra's, is AstraFx's.)
   */
  private narayanaChakra(e: Effect): void {
    const t = this.tex();
    const sky = e.dur > 2;
    const size = sky ? 120 : 50;
    // The great chakra hangs a little below where AstraFx puts its glory, clear of the HUD.
    e = sky ? { ...e, y: e.y + 40 } : e;
    const timing = { life: e.dur, fadeIn: sky ? 0.35 : 0.05, fadeOut: sky ? 0.8 : 0.5, grow: sky ? 1.25 : 1.8, spin: sky ? 5 : 14 };
    this.bloom(t.glow, e.x, e.y, size * 2.2, size * 2.2, 0xffb21a, { life: e.dur, fadeIn: 0.3, fadeOut: 0.8, grow: 1.2, alpha: 0.45 });
    // Solid gold, so it reads against a bright sky as well as a dark one; then its shine added.
    this.sheet(t.chakra, e.x, e.y, size, size, { tiling: false, tint: 0xf0a020, ...timing });
    this.bloom(t.chakra, e.x, e.y, size, size, 0xffe8a0, { ...timing, alpha: 0.6 });
  }

  /**
   * Brahmastra lands: a pillar of light from the sky, a corona, a fireball
   * of white and gold, the ground thrown up in dust, and a shockwave
   * rolling over the whole field. (Its white-out is AstraFx's flash, capped.)
   */
  private brahmaBurst(e: Effect, air: Atmosphere): void {
    const t = this.tex();
    const b = this.books;
    const top = -40;
    const h = GROUND_Y + 20 - top;
    this.sheet(t.column, e.x - 90, top, 180, h, { tiling: false, blend: "add", tint: 0xffe8b0, life: e.dur, fadeIn: 0.05, fadeOut: 1.4 });
    this.sheet(t.column, e.x - 26, top, 52, h, { tiling: false, blend: "add", tint: 0xffffff, life: e.dur * 0.8, fadeIn: 0.05, fadeOut: 1 });
    this.bloom(t.glow, e.x, e.y, 360, 360, 0xfff6dc, { life: 1.4, fadeIn: 0.03, fadeOut: 1.1, grow: 1.8 });
    // The shockwave: a flattened ring racing out across the ground.
    this.bloom(t.ring, e.x, GROUND_Y, 80, 36, 0xfff0c8, { life: 1.8, fadeIn: 0.02, fadeOut: 1.2, grow: 32 });
    this.shock.add(e.x, e.y, 900, 1.6, 22);
    // In the air, against a sky going dark, its cloud must be gone before it reaches the top of its cell.
    const aloft = e.phase === "counter" ? { life: 0.75, fadeOut: 0.45 } : {};
    b.play("fireball_smoke", e.x, e.y + 20, { scale: 1.6, tint: air.smoke, fadeOut: 0.8, ...aloft });
    b.play("fireball_fire", e.x, e.y + 20, { scale: 1.4, blend: "add", tint: 0xfff0d0, ...aloft });
    for (const dir of [-1, 1]) {
      b.play("dust_smoke", e.x + dir * 40, GROUND_Y + 14, { scale: 1.2, tint: air.dust.colour, alpha: 0.9, flipX: dir < 0 });
    }
  }

  /**
   * Astra arrows shown by their painted look, cycling its frames and turned
   * to their flight; Brahmastra's inside a corona; Narayana's discs spinning.
   */
  private flyStamped(arrows: readonly Arrow[]): void {
    if (!this.books.ready) return;
    const alive = new Set<number>();
    const t = this.tex();
    for (const a of arrows) {
      const disc = a.from === "narayana" && !a.astra;
      if (!disc && !this.stamped(a)) continue;
      const key: StampKey | "disc" = disc ? "disc" : stampKeyOf(a)!;
      let f = this.flying.get(a.id);
      if (!f) {
        if (key === "disc") {
          const sprite = new Sprite(t.chakra);
          sprite.anchor.set(0.5);
          sprite.width = sprite.height = 30;
          sprite.tint = 0xffd36b;
          sprite.blendMode = "add";
          const glow = new Sprite(t.glow);
          glow.anchor.set(0.5);
          glow.width = glow.height = 64;
          glow.tint = 0xff9a2a;
          glow.blendMode = "add";
          this.view.addChild(glow, sprite);
          f = { sprite, key, glow };
        } else {
          if (!this.stamps.has(key)) this.stamps.set(key, paintStamp(key));
          const st = this.stamps.get(key);
          if (!st) continue;
          const sprite = new Sprite(st.frames[0]);
          sprite.anchor.set(STAMP_TIP.x / STAMP_W, STAMP_TIP.y / STAMP_H);
          f = { sprite, key };
          if (key === "brahma") {
            // A corona round the head, breathing, and a ring of light turning slowly.
            const glow = new Sprite(t.glow);
            glow.anchor.set(0.5);
            glow.tint = 0xfff6dc;
            glow.blendMode = "add";
            const ring = new Sprite(t.ring);
            ring.anchor.set(0.5);
            ring.tint = 0xffe08a;
            ring.blendMode = "add";
            this.view.addChild(glow, ring);
            Object.assign(f, { glow, ring });
          }
          this.view.addChild(sprite);
        }
        this.flying.set(a.id, f);
      }
      alive.add(a.id);
      f.sprite.position.set(a.x, a.y);
      if (f.key === "disc") {
        f.sprite.rotation = this.clock * 18;
        f.glow!.position.set(a.x, a.y);
        f.glow!.alpha = 0.7 + 0.3 * Math.sin(this.clock * 30 + a.id);
        continue;
      }
      const st = this.stamps.get(f.key);
      if (st) f.sprite.texture = st.frames[Math.floor((this.clock / STAMP_LOOP) * STAMP_FRAMES) % STAMP_FRAMES];
      f.sprite.rotation = Math.atan2(a.vy, a.vx);
      if (f.glow && f.ring) {
        const breath = 1 + 0.12 * Math.sin(this.clock * 7);
        f.glow.position.set(a.x, a.y);
        f.glow.width = f.glow.height = 220 * breath;
        f.glow.alpha = this.calm ? 0.35 : 0.8;
        f.ring.position.set(a.x, a.y);
        f.ring.width = f.ring.height = 130 * breath;
        f.ring.rotation = this.clock * 0.8;
        f.ring.alpha = 0.6;
      }
    }
    for (const [id, f] of this.flying) {
      if (alive.has(id)) continue;
      this.dropFlying(f);
      this.flying.delete(id);
    }
  }

  private dropFlying(f: { sprite: Sprite; glow?: Sprite; ring?: Sprite }): void {
    f.sprite.destroy();
    f.glow?.destroy();
    f.ring?.destroy();
  }

  /** Prajnastra: a pulse of clarity, and (meeting the trance) a crystalline shatter. */
  private prajna(e: Effect): void {
    const t = this.tex();
    this.bloom(t.ring, e.x, e.y, 40, 40, 0x9be7ff, { life: 0.9, fadeIn: 0.02, fadeOut: 0.7, grow: 7 });
    this.bloom(t.glow, e.x, e.y, 120, 120, 0xe6fbff, { life: 0.6, fadeIn: 0.02, fadeOut: 0.5, grow: 1.8 });
    if (e.phase !== "counter") return;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.13;
      const v = 160 + ((i * 53) % 7) * 30;
      this.sheet(Texture.WHITE, e.x, e.y, 3 + (i % 3) * 2, 10 + (i % 4) * 4, {
        tiling: false,
        blend: "add",
        tint: i % 2 ? 0xcff6ff : 0x9be7ff,
        life: 0.8,
        fadeIn: 0.01,
        fadeOut: 0.5,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        grow: 0.6,
        spin: (i % 2 ? 1 : -1) * 9,
      });
    }
  }

  /** Aindrastra's thunderbolt: AstraFx's path, with forks, glowing and flickering. */
  private bolt(e: Effect): void {
    const g = new Graphics();
    g.blendMode = "add";
    this.view.addChild(g);
    this.bolts.push({ g, age: 0, life: e.dur, pts: e.pts!, seed: e.x });
    this.bloom(this.tex().glow, e.x, e.y, 260, 260, 0xd8e4ff, { life: 0.5, fadeIn: 0.01, fadeOut: 0.45, grow: 1.3 });
  }

  private updateBolts(dt: number): void {
    for (const b of this.bolts) {
      b.age += dt;
      const t = b.age / b.life;
      // Strike, dim, strike again: the flicker of a real bolt (steady with Reduce flashes).
      const on = this.calm || Math.sin(b.age * 70) > -0.3 ? 1 : 0.25;
      const a = (1 - t) * on;
      let seed = Math.floor(b.age * 30) + b.seed; // new forks every few frames
      const rnd = () => ((seed = (seed * 16807 + 11) % 2147483647) / 2147483647);
      const g = b.g.clear();
      const path = (pts: { x: number; y: number }[]) => pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      const forks: { x: number; y: number }[][] = [];
      b.pts.forEach((p, i) => {
        if (i === 0 || i === b.pts.length - 1 || rnd() > 0.45) return;
        const fork = [p];
        let { x, y } = p;
        const dir = rnd() < 0.5 ? -1 : 1;
        for (let k = 0; k < 4; k++) {
          x += dir * (10 + rnd() * 18);
          y += 12 + rnd() * 16;
          fork.push({ x, y });
        }
        forks.push(fork);
      });
      for (const [w, c, k] of [
        [14, 0x6f8cff, 0.25],
        [6, 0xb8ccff, 0.55],
        [2.2, 0xffffff, 1],
      ] as const) {
        path(b.pts);
        g.stroke({ width: w, color: c, alpha: a * k, join: "round" });
        for (const f of forks) {
          path(f);
          g.stroke({ width: w * 0.5, color: c, alpha: a * k * 0.7, join: "round" });
        }
      }
    }
    const done = this.bolts.filter((b) => b.age >= b.life);
    for (const b of done) b.g.destroy();
    if (done.length) this.bolts = this.bolts.filter((b) => b.age < b.life);
  }

  /** A slow ring of soft light turning over the head of an archer in Sammohanastra's trance. */
  private updateHalos(view: DuelView): void {
    for (const side of ["player", "enemy"] as const) {
      const g = this.halos[side];
      if (!g.parent) {
        g.blendMode = "add";
        this.view.addChild(g);
      }
      const f = view.sim.fighters[side];
      g.clear();
      if (!this.books.ready || f.afflicted !== "sammohana" || f.stun <= 0) continue;
      const head = toWorld(side, f.x, LOCAL.head.x, LOCAL.head.y - LOCAL.head.r - 10);
      const k = Math.min(1, f.stun / 0.5);
      g.ellipse(head.x, head.y, 22, 6).stroke({ width: 4, color: 0xcbb2ff, alpha: 0.25 * k });
      g.ellipse(head.x, head.y, 22, 6).stroke({ width: 1.5, color: 0xf3ebff, alpha: 0.8 * k });
      for (let i = 0; i < 5; i++) {
        const a = this.clock * 2.4 + (i / 5) * Math.PI * 2;
        g.circle(head.x + Math.cos(a) * 22, head.y + Math.sin(a) * 6, 2.2).fill({ color: 0xffffff, alpha: 0.9 * k });
      }
    }
  }

  /** Varunastra leaves the bow: storm cloud rolls over, and rain sweeps the whole field. */
  private varunaRain(life: number): void {
    const t = this.tex();
    const W = STAGE_W + 200;
    this.sheet(t.cloud, -100, -70, W, 230, { tiling: false, tint: 0x1c2438, alpha: 0.9, life, fadeIn: 0.35, fadeOut: 0.6 });
    // Wet, darkened ground, and two depths of rain.
    this.sheet(Texture.WHITE, -100, GROUND_Y - 6, W, 160, { tiling: false, tint: 0x102038, alpha: 0.22, life, fadeIn: 0.6, fadeOut: 0.8 });
    this.sheet(t.rain, -100, -60, W, GROUND_Y + 120, { tint: 0xb4d4f4, alpha: 0.4, life, vx: -120, vy: 900, fadeIn: 0.3, fadeOut: 0.5 });
    this.sheet(t.rain, -100, -60, W, GROUND_Y + 120, { tint: 0xd8ecff, alpha: 0.55, life, vx: -220, vy: 1500, fadeIn: 0.3, fadeOut: 0.5 });
  }

  /** Varunastra lands: a black cloud over him and a deluge pouring down, mist boiling up where it strikes. */
  private varunaDeluge(x: number, life: number): void {
    const t = this.tex();
    // The column pouring down, its top hidden in two passes of cloud drawn over it.
    this.sheet(t.column, x - 110, 40, 220, GROUND_Y - 30, { fitX: true, tint: 0xb8d8ff, alpha: 0.85, life, vy: 1300, fadeIn: 0.25, fadeOut: 0.7 });
    this.sheet(t.column, x - 80, 40, 220 * 0.72, GROUND_Y - 30, { fitX: true, tint: 0xffffff, alpha: 0.55, life, vy: 1900, fadeIn: 0.25, fadeOut: 0.7 });
    this.sheet(t.cloud, x - 280, -40, 560, 230, { tiling: false, tint: 0x101828, alpha: 1, life, fadeIn: 0.3, fadeOut: 0.7 });
    this.sheet(t.cloud, x - 200, 0, 400, 170, { tiling: false, tint: 0x0c1220, alpha: 1, life, fadeIn: 0.3, fadeOut: 0.7 });
    for (let k = 0; k * 0.35 < life - 0.8; k++) {
      this.later(0.2 + k * 0.35, () =>
        this.books.play("mist_smoke", x + ((k * 37) % 120) - 60, GROUND_Y + 10, { scale: 0.55, tint: 0xd0e4f4, alpha: 0.55, flipX: k % 2 === 1 }),
      );
    }
  }

  /** Vayavyastra: at the bow a gust, on landing a gale, sweeping dust across the field away from the archer who loosed it. */
  private vayavya(e: Effect, air: Atmosphere): void {
    const gale = e.kind === "gale";
    // The gale blows away from the shooter; the gust out from his bow.
    const dir = gale ? (Math.sign(e.x - STAGE_W / 2) || 1) : Math.sign(STAGE_W / 2 - e.x) || 1;
    const t = this.tex();
    const life = e.dur;
    const n = gale ? 4 : 2;
    for (let i = 0; i < n; i++) {
      this.later(i * 0.12, () =>
        this.books.play("dust_smoke", e.x - dir * 60 + dir * i * 70, GROUND_Y + 12, {
          scale: gale ? 1.35 : 0.95,
          flipX: dir < 0,
          tint: air.dust.colour,
          alpha: 1,
          speed: 1.3,
        }),
      );
    }
    if (gale) {
      this.sheet(t.wind, -100, 60, STAGE_W + 200, GROUND_Y - 40, { tint: 0xf0f4ee, alpha: 0.45, life, vx: dir * 1500, fadeIn: 0.15, fadeOut: 0.6 });
      this.shock.add(e.x, e.y - 20, 140, 0.8, 9);
      this.later(0.3, () => this.shock.add(e.x, e.y - 20, 160, 0.8, 8));
    } else {
      this.sheet(t.wind, e.x - 40, e.y - 80, 520, 140, { tint: 0xf0f4ee, alpha: 0.5, life, vx: dir * 1200, fadeIn: 0.1, fadeOut: 0.5 });
    }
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

  /**
   * Nagastra's serpent: a body tapering back along the path the arrow has
   * flown, rippling, deep green edged in gold, and the rendered hooded head
   * at the front facing the way it flies.
   */
  private drawSerpents(view: DuelView): void {
    const g = this.serpentBodies.clear();
    if (!g.parent) this.view.addChildAt(g, 0);
    const alive = new Set<number>();
    for (const a of view.sim.arrows) {
      if (a.astra !== "naga" || !this.drawsArrow(a)) continue;
      alive.add(a.id);
      const trail = view.astraFx.trailOf(a.id) ?? [];
      const pts = [...trail, { x: a.x, y: a.y }];
      const angle = Math.atan2(a.vy, a.vx);
      // The neck joins the head's pivot a little behind the arrow's point.
      const neck = { x: a.x - Math.cos(angle) * 14, y: a.y - Math.sin(angle) * 14 };
      pts[pts.length - 1] = neck;
      if (pts.length > 2) {
        const n = pts.length;
        const at = (i: number) => {
          const p = pts[i];
          const q = pts[Math.max(0, i - 1)];
          const nx = -(p.y - q.y);
          const ny = p.x - q.x;
          const l = Math.hypot(nx, ny) || 1;
          const k = i / (n - 1);
          const wob = Math.sin(this.clock * 16 - i * 0.8) * 5 * (1 - k * 0.6);
          return { x: p.x + (nx / l) * wob, y: p.y + (ny / l) * wob, k };
        };
        const body = pts.map((_, i) => at(i));
        for (const [width, colour, alpha] of [
          [12, 0x0a2a14, 1],
          [9, 0x1e7a40, 1],
          [3, 0xd8b048, 0.7],
        ] as const) {
          for (let i = 1; i < n; i++) {
            const k = body[i].k;
            g.moveTo(body[i - 1].x, body[i - 1].y)
              .lineTo(body[i].x, body[i].y)
              .stroke({ width: Math.max(1, width * (0.25 + 0.75 * k)), color: colour, alpha, cap: "round" });
          }
        }
      }
      let head = this.serpentHeads.get(a.id);
      if (!head) {
        const t = this.atlasFrame("naga_head");
        if (!t) continue;
        head = new Sprite(t);
        head.anchor.copyFrom(t.defaultAnchor ?? { x: 0.5, y: 0.5 });
        head.scale.set(0.42);
        this.view.addChild(head);
        this.serpentHeads.set(a.id, head);
      }
      head.position.set(neck.x, neck.y);
      // Rendered facing +x; mirrored (not upside down) when it flies leftward.
      const left = Math.cos(angle) < 0;
      head.scale.x = left ? -0.42 : 0.42;
      head.rotation = left ? angle - Math.PI : angle;
    }
    for (const [id, h] of this.serpentHeads) {
      if (alive.has(id)) continue;
      h.destroy();
      this.serpentHeads.delete(id);
    }
  }

  /**
   * Sauparnastra: Garuda as a form of divine fire, never a creature of
   * flesh (§3.1): a blazing core, two wings of flame beating, a tail of
   * fire streaming behind and a bright crown of light ahead.
   */
  private flyGarudas(arrows: readonly Arrow[], dt: number): void {
    const alive = new Set<number>();
    for (const a of arrows) {
      if (a.astra !== "sauparna" || !this.drawsArrow(a)) continue;
      alive.add(a.id);
      let gd = this.garudas.get(a.id);
      if (!gd) {
        const parts: Play[] = [];
        const flame = (scale: number, squash = 1) =>
          this.books.play("flame_fire", a.x, a.y, { scale, squash, blend: "add", life: 60, fadeOut: 0.2, tint: 0xffd890 });
        // Tail, body, then three flames per wing (root to tip).
        // Tail, body, then the near wing and the far wing, three feathers of flame each (root to tip).
        for (const [sc, sq] of [
          [0.62, 1.5],
          [0.42, 1],
          [0.46, 0.7],
          [0.42, 0.65],
          [0.36, 0.6],
          [0.4, 0.7],
          [0.36, 0.65],
          [0.3, 0.6],
        ] as const) {
          const p = flame(sc, sq);
          if (p) parts.push(p);
        }
        if (parts.length < 8) continue;
        const core = new Sprite(this.tex().glow);
        core.anchor.set(0.5);
        core.blendMode = "add";
        core.tint = 0xfff0c0;
        core.width = core.height = 70;
        this.view.addChild(core);
        gd = { parts, core, t: 0 };
        this.garudas.set(a.id, gd);
      }
      gd.t += dt;
      const angle = Math.atan2(a.vy, a.vx);
      const fwd = { x: Math.cos(angle), y: Math.sin(angle) };
      const up = { x: fwd.y, y: -fwd.x }; // left of the flight: up, flying right
      const side = fwd.x >= 0 ? 1 : -1;
      const place = (p: Play, along: number, across: number, rot: number) => {
        p.sprite.position.set(a.x + fwd.x * along + up.x * across * side, a.y + fwd.y * along + up.y * across * side);
        p.sprite.rotation = rot;
      };
      const back = angle - Math.PI / 2; // a flame's rise pointing back along the flight
      const [tail, body, ...wings] = gd.parts;
      place(tail, -26, 0, back);
      place(body, -6, 0, back);
      // Seen from the side, both wings beat on the same side of him: raised high, then swept low.
      const beat = 0.5 + 0.5 * Math.sin(gd.t * 10);
      wings.forEach((p, i) => {
        const far = i >= 3;
        const k = (i % 3) + 1; // root to tip
        const lift = (far ? 0.25 : 0.1) + 1.15 * beat; // the wing's angle above the line of flight, back from the shoulder
        const reach = k * (far ? 12 : 15);
        const along = (far ? -8 : -3) - Math.cos(lift) * reach;
        const across = 4 + Math.sin(lift) * reach;
        place(p, along, across, back + side * (lift + 0.35));
        p.sprite.alpha = far ? 0.6 : 1;
      });
      gd.core.position.set(a.x + fwd.x * 6, a.y + fwd.y * 6);
      gd.core.alpha = 0.85 + 0.15 * Math.sin(gd.t * 22);
    }
    for (const [id, gd] of this.garudas) {
      if (alive.has(id)) continue;
      for (const p of gd.parts) this.books.stop(p);
      gd.core.destroy();
      this.garudas.delete(id);
    }
  }

  /** Keep each burning arrowhead on its arrow, its flames streaming back from the tip. */
  private followArrows(arrows: readonly Arrow[]): void {
    const alive = new Set<number>();
    for (const a of arrows) {
      if (!this.drawsShaft(a)) continue;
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
