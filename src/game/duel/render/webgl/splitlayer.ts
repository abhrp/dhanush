import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { STAGE_H, STAGE_W } from "../../layout";
import type { DuelView } from "../../view";
import { EMBER_BLEED, emberGradient } from "../ember";
import { cracksOf, fissureFills, lipFills, settled, sunk, type Fill } from "../fissure";
import { flicker } from "../lights";

/** A vertical strip of the ember sky's tint, stage top to bottom with its bleed. */
function strip(kind: "multiply" | "add"): Texture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = STAGE_H + 2 * EMBER_BLEED;
  const g = c.getContext("2d")!;
  g.fillStyle = emberGradient(g, kind, EMBER_BLEED, EMBER_BLEED + STAGE_H);
  g.fillRect(0, 0, 4, c.height);
  return Texture.from(c);
}

function fill(g: Graphics, fills: readonly Fill[]): void {
  g.clear();
  for (const f of fills) g.poly(f.points).fill({ color: f.colour, alpha: f.alpha });
}

/**
 * The field after two Brahmastras have met: the ember-red sky (`sky`, over
 * the backdrop), the chasm and its fire (`ground`, under the chariots) and
 * the broken ground before their sunken wheels (`lip`, over them). Built the
 * first time it is needed; its geometry is redrawn only while it grows.
 */
export class SplitLayer {
  readonly sky = new Container();
  readonly ground = new Container();
  readonly lip = new Graphics();
  private readonly dark = new Graphics();
  private readonly glow = new Graphics();
  private tints: Texture[] = [];
  private cracks: { seed: number; nodes: ReturnType<typeof cracksOf> } | null = null;
  /** The final shape has been drawn. */
  private still = false;

  constructor() {
    this.glow.blendMode = "add";
    this.ground.addChild(this.dark, this.glow);
    this.sky.visible = this.ground.visible = this.lip.visible = false;
  }

  update(view: DuelView): void {
    const { earthSplit: split, ember } = view.astraFx;
    this.sky.visible = ember > 0;
    this.ground.visible = this.lip.visible = !!split;
    if (!split) {
      this.cracks = null;
      return;
    }
    if (!this.tints.length) {
      for (const kind of ["multiply", "add"] as const) {
        const t = strip(kind);
        this.tints.push(t);
        const s = new Sprite(t);
        s.blendMode = kind;
        s.position.set(-EMBER_BLEED, -EMBER_BLEED);
        s.width = STAGE_W + 2 * EMBER_BLEED;
        s.height = STAGE_H + 2 * EMBER_BLEED;
        this.sky.addChild(s);
      }
    }
    for (const s of this.sky.children) s.alpha = ember;
    if (this.cracks?.seed !== split.seed) {
      this.cracks = { seed: split.seed, nodes: cracksOf(split) };
      this.still = false;
    }
    this.glow.alpha = flicker(view.time, 2);
    if (this.still) return;
    const { player, enemy } = view.sim.fighters;
    const { dark, glow } = fissureFills(split, this.cracks.nodes);
    fill(this.dark, dark);
    fill(this.glow, glow);
    fill(this.lip, [...lipFills(enemy, split), ...lipFills(player, split)]);
    this.still = settled(split.age) && [player, enemy].every((f) => f.vx === 0 && sunk(f, split) === 1);
  }

  destroy(): void {
    this.sky.destroy({ children: true });
    this.ground.destroy({ children: true });
    this.lip.destroy();
    for (const t of this.tints) t.destroy(true);
  }
}
