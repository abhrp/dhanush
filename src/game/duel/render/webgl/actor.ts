import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { ArcherDef } from "@/game/data/archers";
import type { ArtPart, ArtSet } from "@/game/data/art";
import { GROUND_Y, type Side } from "../../layout";
import { CHARIOT_MAX_SPEED, type Fighter, type StuckArrow } from "../../sim";
import { LEAN_PIVOT, archerLean, fighterParts, fighterPose, type FighterPose } from "../fighter";
import { arrowPath } from "./arrows";
import type { Atlas } from "./atlas";
import { CanvasLayer } from "./bridge";
import { Pennant } from "./pennant";

/** Region of a part in local space (origin at the chariot centre on the ground, facing +x). */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Canvas-art regions per part, generous enough for any pose: the banner
 * streams either way, the bow turns all the way round the shoulder.
 */
const BOX: Record<Exclude<ArtPart, "charioteer">, Box> = {
  banner: { x: -110, y: -234, w: 140, h: 168 },
  horses: { x: 22, y: -120, w: 178, h: 128 },
  wheel: { x: -40, y: -60, w: 64, h: 64 },
  archer: { x: -32, y: -168, w: 52, h: 104 },
  chariot: { x: -50, y: -86, w: 94, h: 60 },
  arms: { x: -70, y: -182, w: 128, h: 128 },
};

/** A sprite of an atlas frame at its pivot, in local px. */
function frameSprite(atlas: Atlas, name: string): Sprite {
  const t: Texture = atlas.frame(name);
  const s = new Sprite(t);
  s.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
  s.scale.set(1 / atlas.manifest.scale);
  return s;
}

/** One part: its rendered art when the set has it, else the canvas art. */
class Part {
  readonly view = new Container();
  /** Rendered art, drawn under the canvas art (which is hidden once the part is all art). */
  readonly art = new Container();
  private canvas: CanvasLayer | null = null;
  /** For parts that only change with resolution (archer, chariot): skip redraws. */
  private drawnAt = 0;

  constructor(private readonly box: Box) {
    this.view.addChild(this.art);
  }

  /** Hide the canvas art (the part is drawn entirely from rendered art). */
  hideCanvas(): void {
    if (this.canvas) this.canvas.sprite.visible = false;
  }

  /** Draw with the canvas art. `still` parts are redrawn only when the resolution changes. */
  paint(res: number, paint: (g: CanvasRenderingContext2D) => void, still = false): void {
    if (!this.canvas) {
      this.canvas = new CanvasLayer();
      this.view.addChild(this.canvas.sprite);
    }
    this.canvas.sprite.visible = true;
    if (still && this.drawnAt === res) return;
    this.drawnAt = res;
    const b = this.box;
    this.canvas.draw(res, b.x, b.y, b.w, b.h, paint);
  }

  destroy(): void {
    this.canvas?.destroy();
    this.view.destroy({ children: true });
  }
}

/**
 * One side's chariot, horses, banner, charioteer and archer in the WebGL
 * scene, built part by part. Each part is drawn from its pre-rendered atlas
 * when the archer's art set has one (added through the vertical slice), and
 * otherwise with today's canvas art, so the actor always looks complete.
 * Mirrored for the enemy; the archer and his arms lean about the hips.
 */
export class ChariotActor {
  readonly root = new Container();
  private readonly lean = { archer: new Container(), arms: new Container(), wounds: new Container() };
  private readonly parts = {
    banner: new Part(BOX.banner),
    horses: new Part(BOX.horses),
    wheel: new Part(BOX.wheel),
    archer: new Part(BOX.archer),
    chariot: new Part(BOX.chariot),
    arms: new Part(BOX.arms),
  };
  /** Rendered ratha parts, once its atlas has loaded. */
  private ratha: { wheel: Sprite; blur: Sprite } | null = null;
  private pennant: Pennant | null = null;
  /** Arrows stuck in the chariot (local space) and in the body (leaning with it). */
  private readonly chariotArrows = new Graphics();
  private readonly bodyArrows = new Graphics();

  constructor(
    readonly side: Side,
    private readonly art: ArtSet,
    private readonly atlases: ReadonlyMap<string, Atlas>,
  ) {
    const { lean, parts } = this;
    lean.archer.addChild(parts.archer.view);
    lean.arms.addChild(parts.arms.view);
    lean.wounds.addChild(this.bodyArrows);
    for (const c of Object.values(lean)) {
      c.pivot.set(LEAN_PIVOT.x, LEAN_PIVOT.y);
      c.position.set(LEAN_PIVOT.x, LEAN_PIVOT.y);
    }
    this.root.addChild(
      parts.banner.view,
      parts.horses.view,
      parts.wheel.view,
      lean.archer,
      parts.chariot.view,
      lean.arms,
      this.chariotArrows,
      lean.wounds,
    );
  }

  /** The atlas for a part, when the set has one and it has loaded. */
  atlasFor(part: ArtPart): Atlas | undefined {
    const name = this.art[part];
    return name ? this.atlases.get(name) : undefined;
  }

  update(
    f: Fighter,
    look: ArcherDef,
    shooter: ArcherDef,
    stuck: readonly StuckArrow[],
    time: number,
    simTime: number,
    wind: number,
    wounds: boolean,
    res: number,
  ): void {
    const pose: FighterPose = fighterPose(f, wind);
    this.root.position.set(f.x, GROUND_Y);
    this.root.scale.set(f.facing, 1);
    const lean = archerLean(f, simTime);
    for (const c of Object.values(this.lean)) c.rotation = lean;

    const { parts } = this;
    const ratha = this.buildRatha();
    const pennant = this.buildPennant(look);
    if (pennant) {
      pennant.update(time, pose.stream, pose.strength);
      parts.banner.hideCanvas();
    } else {
      parts.banner.paint(res, (g) => fighterParts.banner(g, look, time, pose, !ratha));
    }
    parts.horses.paint(res, (g) => fighterParts.horses(g, look, time, pose, !ratha));
    if (ratha) {
      // The wheel turns with the distance driven; at speed its spokes blur.
      const spin = f.wheel * f.facing;
      const blur = Math.min(1, Math.max(0, (Math.abs(f.vx) / CHARIOT_MAX_SPEED - 0.25) / 0.5));
      ratha.wheel.rotation = ratha.blur.rotation = spin;
      ratha.blur.alpha = blur;
      ratha.wheel.alpha = 1 - blur * 0.85;
      parts.wheel.hideCanvas();
      parts.chariot.hideCanvas();
    } else {
      parts.wheel.paint(res, (g) => fighterParts.wheel(g, f));
      parts.chariot.paint(res, (g) => fighterParts.chariot(g, look), true);
    }
    parts.archer.paint(res, (g) => fighterParts.archer(g, look), true);
    parts.arms.paint(res, (g) => fighterParts.arms(g, f, look, pose));

    this.drawStuck(f, shooter, stuck, simTime, wounds);
  }

  /**
   * The ratha's rendered parts, built once its atlas is in: the body, the
   * wheel (in front of the body, as on a real chariot) with its blurred
   * twin, the draught pole under the horses, and the banner staff.
   */
  private buildRatha(): { wheel: Sprite; blur: Sprite } | null {
    if (this.ratha) return this.ratha;
    const atlas = this.atlasFor("chariot");
    if (!atlas) return null;
    const { parts } = this;
    parts.chariot.art.addChild(frameSprite(atlas, "body"));
    const wheel = frameSprite(atlas, "wheel");
    const blur = frameSprite(atlas, "wheel_blur");
    for (const w of [wheel, blur]) w.position.set(-8, -28);
    parts.wheel.art.addChild(wheel, blur);
    // On the real chariot the wheel is outside the body: draw it over the side.
    this.root.setChildIndex(parts.wheel.view, this.root.getChildIndex(parts.chariot.view));
    parts.horses.art.addChild(frameSprite(atlas, "pole"));
    parts.banner.art.addChild(frameSprite(atlas, "staff"));
    this.ratha = { wheel, blur };
    return this.ratha;
  }

  /** The banner cloth as a live mesh, when the archer's banner is in the banners atlas. */
  private buildPennant(look: ArcherDef): Pennant | null {
    if (this.pennant) return this.pennant;
    const atlas = this.atlasFor("banner");
    if (!atlas || !atlas.manifest.frames[look.id]) return null;
    this.pennant = new Pennant(atlas.frame(look.id));
    this.parts.banner.art.addChild(this.pennant.mesh);
    return this.pennant;
  }

  /** Arrows in the chariot and the body, with wounds that drip (as in drawBodyArrows). */
  private drawStuck(f: Fighter, shooter: ArcherDef, stuck: readonly StuckArrow[], simTime: number, wounds: boolean): void {
    const c = this.chariotArrows.clear();
    const b = this.bodyArrows.clear();
    for (const s of stuck) {
      if (s.on !== this.side) continue;
      const lx = s.dx * f.facing;
      const ly = s.y - GROUND_Y;
      const angle = Math.atan2(Math.sin(s.angle), f.facing * Math.cos(s.angle));
      if (s.zone === "chariot") {
        arrowPath(c, lx, ly, angle, shooter.banner, 38, 7);
        continue;
      }
      if (wounds) {
        const drip = Math.min(16, (simTime - s.at) * 9);
        b.circle(lx, ly, 3.2).fill({ color: 0x6e080c, alpha: 0.9 });
        b.moveTo(lx, ly).lineTo(lx + 0.6, ly + drip).stroke({ width: 2, color: 0x6e080c, alpha: 0.8, cap: "round" });
      }
      arrowPath(b, lx, ly, angle, shooter.banner, 38, 7);
    }
  }

  destroy(): void {
    this.pennant?.destroy();
    for (const p of Object.values(this.parts)) p.destroy();
    this.root.destroy({ children: true });
  }
}
