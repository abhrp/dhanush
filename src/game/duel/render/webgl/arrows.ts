import { Color, Container, Graphics, Sprite, type Texture } from "pixi.js";
import { MISS_SINK, fellBounce, looseArrow, opponentOf, stuckFade, type Arrow } from "../../sim";
import type { DuelView } from "../../view";
import type { Atlas } from "./atlas";

const SHAFT = 0xd9c7a3;
const HEAD = 0xdfe6f2;

/**
 * Ordinary arrows in flight and arrows stuck in the ground, as vector
 * shapes (as in the canvas renderer). Astra arrows are drawn by the astra
 * effects. Rebuilt every frame: there are only ever a few dozen.
 */
export class ArrowLayer {
  readonly ground = new Container();
  readonly flying = new Container();
  private readonly groundShapes = new Graphics();
  private readonly flyingShapes = new Graphics();
  private sprites: { ground: ArrowSprites; flying: ArrowSprites } | null = null;

  constructor() {
    this.ground.addChild(this.groundShapes);
    this.flying.addChild(this.flyingShapes);
  }

  /** Draw arrows with the rendered fx sprites (null: back to vector shapes). */
  useAtlas(atlas: Atlas | null): void {
    this.sprites?.ground.view.destroy({ children: true });
    this.sprites?.flying.view.destroy({ children: true });
    this.sprites = atlas ? { ground: new ArrowSprites(atlas), flying: new ArrowSprites(atlas) } : null;
    if (this.sprites) {
      this.ground.addChild(this.sprites.ground.view);
      this.flying.addChild(this.sprites.flying.view);
    }
  }

  /** `owns`: astra arrows another layer dresses, whose shafts are drawn here too. */
  update(view: DuelView, owns?: (a: Arrow) => boolean): void {
    const g0 = this.groundShapes.clear();
    const g = this.flyingShapes.clear();
    const sp = this.sprites;
    sp?.ground.begin();
    sp?.flying.begin();
    for (const s of view.sim.stuck) {
      if (s.on !== "ground") continue;
      const k = stuckFade(s, view.sim.time);
      if (s.fell) {
        // Fell from an archer: lies flat, whole, in its shooter's colours.
        const y = s.y - fellBounce(s, view.sim.time);
        const fletch = view.looks[s.by ?? "player"].banner;
        if (sp) sp.ground.add(s.dx, y, s.angle, fletch, false, k);
        else arrowPath(g0, s.dx, y, s.angle, fletch, 38, 0, k);
        continue;
      }
      const y = s.y + (1 - k) * MISS_SINK; // settling into the earth as it fades
      if (sp) sp.ground.add(s.dx, y, s.angle, "#888888", true, k);
      else arrowPath(g0, s.dx, y, s.angle, "#888888", 38, 8, k);
    }
    // Arrows working loose from an archer, falling past the back of the car.
    for (const s of view.sim.stuck) {
      if (s.on === "ground" || s.zone !== "body") continue;
      const p = looseArrow(s, view.sim.fighters[s.on], view.sim.time);
      if (!p) continue;
      const fletch = view.looks[opponentOf(s.on)].banner;
      if (sp) sp.flying.add(p.x, p.y, p.angle, fletch, false);
      else arrowPath(g, p.x, p.y, p.angle, fletch, 38, 0);
    }
    for (const a of view.sim.arrows) {
      if (a.from && !owns?.(a)) continue;
      const angle = Math.atan2(a.vy, a.vx);
      const fletch = view.looks[a.side].banner;
      if (!sp) {
        arrowPath(g, a.x, a.y, angle, fletch, 38, 0);
        continue;
      }
      // A faint streak behind a fast arrow.
      const v = Math.hypot(a.vx, a.vy);
      const trail = Math.min(40, v * 0.035);
      const tx = a.x - Math.cos(angle) * 38;
      const ty = a.y - Math.sin(angle) * 38;
      g.moveTo(tx, ty).lineTo(tx - Math.cos(angle) * trail, ty - Math.sin(angle) * trail).stroke({ width: 1.5, color: 0xf3e6cc, alpha: 0.18 });
      sp.flying.add(a.x, a.y, angle, fletch, false);
    }
    sp?.ground.end();
    sp?.flying.end();
  }
}

/**
 * Rendered arrows (fx atlas), pooled: the shaft and head, and the fletching
 * tinted in the shooter's colour. Placed by the tip, as arrowPath; a stuck
 * arrow's buried tip is where it is placed.
 */
export class ArrowSprites {
  readonly view = new Container();
  private readonly pool: { body: Sprite; fletch: Sprite }[] = [];
  private used = 0;
  private readonly frames: { arrow: Texture; stuck: Texture; fletch: Texture };
  private readonly tints = new Map<string, number>();

  constructor(atlas: Atlas) {
    this.frames = { arrow: atlas.frame("arrow"), stuck: atlas.frame("arrow_stuck"), fletch: atlas.frame("fletch") };
    this.scale = 1 / atlas.manifest.scale;
  }

  private readonly scale: number;

  begin(): void {
    this.used = 0;
  }

  add(x: number, y: number, angle: number, fletch: string, stuck: boolean, alpha = 1): void {
    let a = this.pool[this.used];
    if (!a) {
      const make = (t: Texture) => {
        const s = new Sprite(t);
        s.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
        s.scale.set(this.scale);
        return s;
      };
      a = { body: make(this.frames.arrow), fletch: make(this.frames.fletch) };
      this.view.addChild(a.body, a.fletch);
      this.pool.push(a);
    }
    this.used++;
    const t = stuck ? this.frames.stuck : this.frames.arrow;
    if (a.body.texture !== t) {
      a.body.texture = t;
      a.body.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
    }
    let tint = this.tints.get(fletch);
    if (tint === undefined) this.tints.set(fletch, (tint = new Color(fletch).toNumber()));
    for (const s of [a.body, a.fletch]) {
      s.visible = true;
      s.alpha = alpha;
      s.position.set(x, y);
      s.rotation = angle;
    }
    a.fletch.tint = tint;
  }

  end(): void {
    for (let i = this.used; i < this.pool.length; i++) {
      this.pool[i].body.visible = false;
      this.pool[i].fletch.visible = false;
    }
  }
}

/** Same geometry as drawArrowShape in render/fighter.ts. */
export function arrowPath(g: Graphics, x: number, y: number, angle: number, fletch: string, length: number, embedded: number, alpha = 1): void {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const tipX = x - dx * embedded;
  const tipY = y - dy * embedded;
  const tailX = x - dx * length;
  const tailY = y - dy * length;
  g.moveTo(tailX, tailY).lineTo(tipX, tipY).stroke({ width: 2, color: SHAFT, alpha });
  if (!embedded) {
    g.poly([x, y, x - dx * 9 - dy * 4, y - dy * 9 + dx * 4, x - dx * 9 + dy * 4, y - dy * 9 - dx * 4]).fill({ color: HEAD, alpha });
  }
  // Fletching at the tail, in the archer's colour.
  g.moveTo(tailX + dx * 2, tailY + dy * 2).lineTo(tailX + dx * 9, tailY + dy * 9).stroke({ width: 3, color: fletch, alpha });
}
