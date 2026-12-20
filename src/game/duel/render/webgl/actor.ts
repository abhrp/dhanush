import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { ArcherDef } from "@/game/data/archers";
import { FX_ATLAS, type ArtPart, type ArtSet } from "@/game/data/art";
import { GROUND_Y, type Side } from "../../layout";
import { CHARIOT_MAX_SPEED, lodged, stuckFade, type Fighter, type StuckArrow } from "../../sim";
import { seatOf, type EarthSplit } from "../fissure";
import { woundBlood, woundSeed, type WoundBlood } from "../wound";
import { LEAN_PIVOT, archerLean, fighterParts, fighterPose, type FighterPose } from "../fighter";
import { arrowPath, ArrowSprites } from "./arrows";
import { twin, type Atlas } from "./atlas";
import { TeamMask, fallenIndex, standing } from "./teammask";
import { POLE, poleAngle } from "../pole";
import { aimFrame, aimGeometry, type AimAnchors } from "../aim";
import { gaitFor, type Gait } from "../gait";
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

/**
 * Four horses abreast, far to near, rendered together as one sprite
 * (tools/blender/horse.py) so they occlude and shade one another: four
 * copies of one horse sprite read as a ghosted echo of one horse. Each one
 * further off stands higher and a little smaller, out of step with the
 * others. Where each horse is (from its offsets in horse.py), for the
 * reins; the sprite's pivot is the near horse.
 */
/** Where a horse's bit is, from its sprite's pivot (measured from the renders). */
const BIT = { x: 74, y: -62 };

const TEAM = [
  { x: 128, y: -33, scale: 0.86 },
  { x: 94, y: -22, scale: 0.9 },
  { x: 120, y: -11, scale: 0.95 },
  { x: 104, y: 0, scale: 1 },
];
const NEAR = TEAM[3];

/** A fallen horse goes down where it fell: it sinks and tips over FALL_TIME s, fading after FALL_HOLD s. */
const FALL_TIME = 0.8;
const FALL_HOLD = 0.3;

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
  /** Far horses, the pole, near horses (inside the horses part). */
  private readonly team = { pole: new Container(), horses: new Container() };
  private horses: {
    sprite: Sprite;
    frames: Record<Gait, Texture[]>;
    phase: number;
    /** The team as drawn: how many horses, and the mask that draws fewer than four. */
    shown: number;
    filter: TeamMask | null;
    askedMask: boolean;
    /** Horses going down, each alone (a copy of the team's frame, masked to it), fixed in the world. */
    fallen: { sprite: Sprite; filter: TeamMask; at: number; x: number }[];
    /** Sim time the last horse fell (the pole drops), or null. */
    strandedAt: number | null;
  } | null = null;
  private lastTime = 0;
  /** Rendered ratha parts, once its atlas has loaded. */
  private ratha: { wheel: Sprite; blur: Sprite } | null = null;
  private pennant: Pennant | null = null;
  /**
   * The charioteer, drawn over the car and any arrows stuck in it, under the
   * archer's arms. He is never hit (no hit zone), and nothing is drawn on him.
   */
  private readonly charioteer = new Container();
  private sarathi: { hands: { x: number; y: number }; reins: Graphics } | null = null;
  /** The rendered archer: arms, head and bow by aim (frames, with their anchors), and the live string. */
  private archer: { body: Sprite; aim: Sprite; frames: Texture[]; anchors: AimAnchors[]; string: Graphics } | null = null;
  /** His death (I7), once its atlas is in: the clip, its rate, and the chest anchor in each frame (local px). */
  private fall: { sprite: Sprite; frames: Texture[]; fps: number; chest: { x: number; y: number }[]; turn: number[] } | null = null;
  /** The ground's direction in the wounds' frame (from straight down): blood runs that way. */
  private woundDown = 0;
  /** How this archer is falling: by the clip, or (its atlas not in when he fell) by the lean. */
  private falling: "clip" | "lean" | null = null;
  /** Arrows stuck in the chariot (local space) and in the body (leaning with it). */
  private readonly chariotArrows = new Graphics();
  private readonly bodyArrows = new Graphics();
  /**
   * The wounds' blood, kept on him: clipped to his rendered figure (the body,
   * and the arms and head, each by its own mask; the fall alone while he
   * falls), so a wound where the arrow met his outline never shows in the air.
   */
  private readonly blood = { body: new Graphics(), arms: new Graphics() };
  private bloodMasks: { body: Sprite; arms: Sprite } | null = null;
  private readonly chariotStuck = new Container();
  /** The same, as rendered arrows once the fx atlas is in. */
  private stuckSprites: { chariot: ArrowSprites; body: ArrowSprites } | null = null;

  constructor(
    readonly side: Side,
    private readonly art: ArtSet,
    private readonly atlases: ReadonlyMap<string, Atlas>,
  ) {
    const { lean, parts } = this;
    parts.horses.art.addChild(this.team.pole, this.team.horses); // the pole runs between them, hidden but for its ends
    lean.archer.addChild(parts.archer.view);
    lean.arms.addChild(parts.arms.view);
    lean.wounds.addChild(this.blood.body, this.blood.arms, this.bodyArrows);
    this.chariotStuck.addChild(this.chariotArrows);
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
      this.chariotStuck,
      // Arrows lodged in the archer go behind the charioteer: a shaft pointing
      // forward from him passes behind the man at the reins, never into him.
      lean.wounds,
      this.charioteer,
      lean.arms,
    );
  }

  /** The atlas for a part, when the set has one and it has loaded. */
  atlasFor(part: ArtPart | "fall"): Atlas | undefined {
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
    split: EarthSplit | null = null,
  ): void {
    const pose: FighterPose = fighterPose(f, wind);
    const seat = seatOf(f, split); // sunk into the split earth, or just on the ground
    this.root.position.set(seat.x, seat.y);
    this.root.rotation = seat.turn;
    this.root.scale.set(f.facing, 1);
    const lean = archerLean(f, simTime);
    for (const c of Object.values(this.lean)) c.rotation = lean;
    const clip = this.playFall(f, simTime); // (turns the wounds itself)
    if (clip) {
      this.lean.archer.rotation = 0;
      this.lean.arms.rotation = 0;
    }
    this.woundDown = -this.lean.wounds.rotation;

    const { parts } = this;
    const ratha = this.buildRatha();
    const pennant = this.buildPennant(look);
    if (pennant) {
      pennant.update(time, pose.stream, pose.strength);
      parts.banner.hideCanvas();
    } else {
      parts.banner.paint(res, (g) => fighterParts.banner(g, look, time, pose, !ratha));
    }
    const dt = this.lastTime ? Math.min(0.1, Math.max(0, time - this.lastTime)) : 0;
    this.lastTime = time;
    if (this.buildHorses()) {
      this.driveHorses(Math.abs(f.vx), dt);
      this.syncTeam(f, simTime);
      parts.horses.hideCanvas();
    } else {
      parts.horses.paint(res, (g) => fighterParts.horses(g, look, time, pose, !ratha, f.horses));
    }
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
    if (this.buildCharioteer()) this.drive(f, time);
    if (this.buildArcher()) {
      if (!clip) this.aim(f, pose, look);
      parts.archer.hideCanvas();
      parts.arms.hideCanvas();
    } else {
      parts.archer.paint(res, (g) => fighterParts.archer(g, look), true);
      parts.arms.paint(res, (g) => fighterParts.arms(g, f, look, pose));
    }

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
    this.team.pole.addChild(frameSprite(atlas, "pole"));
    parts.banner.art.addChild(frameSprite(atlas, "staff"));
    this.ratha = { wheel, blur };
    return this.ratha;
  }

  /** The charioteer, once his atlas is in: seated at the front, the reins from his hands to each horse. */
  private buildCharioteer(): boolean {
    if (this.sarathi) return true;
    const atlas = this.atlasFor("charioteer");
    if (!atlas) return false;
    const { manifest } = atlas;
    const fr = manifest.frames.body;
    const a = fr.anchors?.reins ?? fr.pivot;
    const reins = new Graphics();
    this.charioteer.addChild(frameSprite(atlas, "body"), reins);
    this.sarathi = { hands: { x: (a[0] - fr.pivot[0]) / manifest.scale, y: (a[1] - fr.pivot[1]) / manifest.scale }, reins };
    return true;
  }

  /** He rides the car's jolts; the reins run to the bits, a little slack. */
  private drive(f: Fighter, time: number): void {
    const s = this.sarathi!;
    const speed = Math.abs(f.vx);
    const jolt = speed > 15 ? Math.sin(time * (6 + speed / 20)) * Math.min(1, speed / 120) : 0;
    this.charioteer.position.set(0, jolt);
    const g = s.reins.clear();
    const hx = s.hands.x;
    const hy = s.hands.y;
    // Two reins in his hands: one to the near pair's bits, one to the far pair's; with horses
    // fallen (far side first), to those still standing, and with none they hang slack.
    const left = this.horses ? Math.max(0, Math.min(4, f.horses)) : 4;
    if (left === 0) {
      for (const [dx, dy] of [[16, 20], [22, 16]]) g.moveTo(hx, hy).quadraticCurveTo(hx + dx * 0.3, hy + dy, hx + dx, hy + dy * 0.8);
    } else {
      const far = TEAM[left >= 3 ? 1 : 4 - left];
      for (const [i, h] of [TEAM[3], far].entries()) {
        const bx = h.x + BIT.x * h.scale;
        const by = h.y + BIT.y * h.scale - jolt; // in the charioteer's (jolting) frame
        const sag = 4 - i - Math.min(2, speed / 80);
        g.moveTo(hx, hy).quadraticCurveTo((hx + bx) / 2, (hy + by) / 2 + sag, bx, by);
      }
    }
    g.stroke({ width: 1.2, color: 0x24130a });
  }

  /**
   * The archer, once his atlas is in: the body (still; it leans with the
   * lean container) and the aim sprite, whose frames follow the aim angle
   * and draw, with the string and the nocked arrow drawn live behind it.
   */
  private buildArcher(): boolean {
    if (this.archer) return true;
    const atlas = this.atlasFor("archer");
    if (!atlas) return false;
    const body = frameSprite(atlas, "body");
    this.parts.archer.art.addChild(body);
    const bodyMask = frameSprite(atlas, "body");
    this.parts.archer.art.addChild(bodyMask);
    this.blood.body.setMask({ mask: bodyMask, channel: "alpha" });
    const { manifest } = atlas;
    const names = manifest.animations.aim.frames;
    const anchors = names.map((n) => {
      const fr = manifest.frames[n];
      const at = (k: string) => {
        const a = fr.anchors?.[k] ?? fr.pivot;
        return { x: (a[0] - fr.pivot[0]) / manifest.scale, y: (a[1] - fr.pivot[1]) / manifest.scale };
      };
      return { tipA: at("tipA"), tipB: at("tipB"), nock0: at("nock0"), nock1: at("nock1") };
    });
    const frames = atlas.animation("aim");
    const aim = new Sprite(frames[0]);
    aim.scale.set(1 / manifest.scale);
    const string = new Graphics();
    this.parts.arms.art.addChild(string, aim);
    const armsMask = new Sprite(frames[0]);
    armsMask.scale.set(1 / manifest.scale);
    this.parts.arms.art.addChild(armsMask);
    this.blood.arms.setMask({ mask: armsMask, channel: "alpha" });
    this.bloodMasks = { body: bodyMask, arms: armsMask };
    this.archer = { body, aim, frames, anchors, string };
    return true;
  }

  /** His death, once its atlas is in (it comes after the duel has begun). */
  private buildFall(): boolean {
    if (this.fall) return true;
    const atlas = this.atlasFor("fall");
    if (!atlas || !atlas.manifest.animations.fall) return false;
    const { manifest } = atlas;
    const names = manifest.animations.fall.frames;
    const point = (n: string, k: string) => {
      const fr = manifest.frames[n];
      const a = fr.anchors?.[k] ?? fr.pivot;
      return { x: (a[0] - fr.pivot[0]) / manifest.scale, y: (a[1] - fr.pivot[1]) / manifest.scale };
    };
    const chest = names.map((n) => point(n, "chest"));
    // The trunk's turn in each frame (pelvis to chest), from where it stood.
    const trunk = names.map((n, i) => Math.atan2(chest[i].y - point(n, "pelvis").y, chest[i].x - point(n, "pelvis").x));
    const turn = trunk.map((a) => a - trunk[0]);
    const frames = atlas.animation("fall");
    const sprite = new Sprite(frames[0]);
    sprite.scale.set(1 / manifest.scale);
    sprite.visible = false;
    this.parts.archer.art.addChild(sprite);
    this.fall = { sprite, frames, fps: manifest.animations.fall.fps, chest, turn };
    return true;
  }

  /**
   * When he falls: his death in place of his body and aim, in sim time (so
   * the ending's slow motion slows it), if its atlas was in as he fell; if
   * not, the lean, to the end. The arrows in him (the deciding one stays)
   * move with his chest, and go behind the car's front panel with him.
   * True while the clip is playing.
   */
  private playFall(f: Fighter, simTime: number): boolean {
    const { lean } = this;
    if (f.fallenAt === null) {
      if (this.falling === "clip") {
        // A new duel: stand him back up.
        this.fall!.sprite.visible = false;
        this.archer!.body.visible = true;
        this.parts.arms.art.visible = true;
        const masks = this.bloodMasks!;
        const body = this.archer!.body;
        masks.body.texture = body.texture;
        masks.body.anchor.copyFrom(body.anchor);
        masks.body.scale.copyFrom(body.scale);
        this.blood.body.setMask({ mask: masks.body, channel: "alpha" });
        this.blood.arms.visible = true;
        lean.wounds.pivot.set(LEAN_PIVOT.x, LEAN_PIVOT.y);
        lean.wounds.position.set(LEAN_PIVOT.x, LEAN_PIVOT.y);
        this.root.removeChild(lean.wounds);
        this.root.addChildAt(lean.wounds, this.root.getChildIndex(this.chariotStuck) + 1); // where it was
      }
      this.falling = null;
      return false;
    }
    this.falling ??= this.archer && this.buildFall() ? "clip" : "lean";
    if (this.falling !== "clip") return false;
    const fl = this.fall!;
    const i = Math.min(fl.frames.length - 1, Math.max(0, Math.floor((simTime - f.fallenAt) * fl.fps)));
    const t = fl.frames[i];
    if (fl.sprite.texture !== t) {
      fl.sprite.texture = t;
      fl.sprite.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
    }
    fl.sprite.visible = true;
    this.archer!.body.visible = false;
    this.parts.arms.art.visible = false;
    // The blood keeps to his trunk as he falls, under his head and arms as they come
    // in front of it (the clip's mask pass); without it, to his whole figure.
    const mask = this.bloodMasks!.body;
    const trunk = twin(t, "mask");
    mask.texture = trunk ?? t;
    mask.anchor.copyFrom(fl.sprite.anchor);
    mask.scale.copyFrom(fl.sprite.scale);
    this.blood.body.setMask({ mask, channel: trunk ? "red" : "alpha" });
    this.blood.arms.visible = false;
    // The wounds (and the arrows in them) ride on his trunk: carried with the chest, turned with it.
    lean.wounds.pivot.set(fl.chest[0].x, fl.chest[0].y);
    lean.wounds.position.set(fl.chest[i].x, fl.chest[i].y);
    lean.wounds.rotation = fl.turn[i];
    if (this.root.getChildIndex(lean.wounds) > this.root.getChildIndex(this.parts.chariot.view)) {
      this.root.removeChild(lean.wounds);
      this.root.addChildAt(lean.wounds, this.root.getChildIndex(this.parts.chariot.view)); // behind the car, with him
    }
    return true;
  }

  /** Pose the aim sprite and draw the string (and the nocked arrow) for this frame. */
  private aim(f: Fighter, pose: FighterPose, look: ArcherDef): void {
    const a = this.archer!;
    const { index, rotation } = aimFrame(pose.angle, pose.power);
    const t = a.frames[index];
    if (a.aim.texture !== t) {
      a.aim.texture = t;
      a.aim.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
    }
    const g = aimGeometry(a.anchors[index], rotation, pose.power);
    a.aim.position.set(g.pivot.x, g.pivot.y);
    a.aim.rotation = rotation;
    const m = this.bloodMasks?.arms;
    if (m) {
      m.texture = a.aim.texture;
      m.anchor.copyFrom(a.aim.anchor);
      m.position.copyFrom(a.aim.position);
      m.rotation = rotation;
    }
    const nocked = f.nock <= 0 && f.fallenAt === null;
    const s = a.string.clear();
    s.moveTo(g.tipA.x, g.tipA.y);
    if (f.draw || nocked) s.lineTo(g.nock.x, g.nock.y);
    s.lineTo(g.tipB.x, g.tipB.y).stroke({ width: 1, color: 0xf0e6d2, alpha: 0.9 });
    if (nocked) {
      const len = 46;
      arrowPath(s, g.nock.x + Math.cos(pose.angle) * len, g.nock.y + Math.sin(pose.angle) * len, pose.angle, look.banner, len, 0);
    }
  }

  /** The team of four, once the horses' atlas is in. */
  private buildHorses(): boolean {
    if (this.horses) return true;
    const atlas = this.atlasFor("horses");
    if (!atlas) return false;
    const frames = { idle: atlas.animation("idle"), trot: atlas.animation("trot"), gallop: atlas.animation("gallop") };
    const sprite = new Sprite(frames.idle[0]);
    sprite.scale.set(1 / atlas.manifest.scale);
    sprite.position.set(NEAR.x, NEAR.y);
    this.team.horses.addChild(sprite);
    this.horses = { sprite, frames, phase: 0, shown: 4, filter: null, askedMask: false, fallen: [], strandedAt: null };
    return true;
  }

  /**
   * Draw the horses still standing (I4, I6). The mask pass is fetched once
   * the team is first struck (it is needed only if horses fall, four hits
   * later); until it is in, the team is drawn whole.
   */
  private syncTeam(f: Fighter, simTime: number): void {
    const h = this.horses!;
    if (f.horseHits > 0 && !h.askedMask) {
      h.askedMask = true;
      void this.atlasFor("horses")?.loadPass("mask").catch(() => {});
    }
    const colour = h.sprite.texture;
    const mask = twin(colour, "mask");
    const left = Math.max(0, Math.min(4, f.horses));
    if (left < h.shown && mask) {
      for (let n = h.shown - 1; n >= left; n--) this.dropHorse(colour, mask, fallenIndex(n), f, simTime);
    }
    h.shown = left;
    h.sprite.visible = left > 0;
    // No horses: the yoke drops to the ground.
    if (left > 0 || (h.strandedAt !== null && simTime < h.strandedAt)) h.strandedAt = null;
    else h.strandedAt ??= simTime;
    const pole = this.team.pole;
    pole.pivot.set(POLE.root.x, POLE.root.y);
    pole.position.set(POLE.root.x, POLE.root.y);
    pole.rotation = h.strandedAt === null ? 0 : poleAngle(simTime - h.strandedAt);
    if (left < 4 && mask) {
      h.filter ??= new TeamMask(h.sprite, mask);
      h.filter.set(mask, ...standing(left));
      if (h.sprite.filters?.[0] !== h.filter) h.sprite.filters = [h.filter];
    } else if (h.sprite.filters) h.sprite.filters = null;

    for (const d of [...h.fallen]) {
      const t = simTime - d.at;
      if (t < 0 || t >= FALL_TIME) {
        // Gone (or a new duel began): drop it.
        h.fallen.splice(h.fallen.indexOf(d), 1);
        d.sprite.destroy();
        d.filter.destroy();
        continue;
      }
      const k = t / FALL_TIME;
      const ease = k * k;
      // Fixed where it fell as the chariot drives on (the team's frame is mirrored for the enemy).
      d.sprite.position.set(NEAR.x + (d.x - f.x) * f.facing, NEAR.y + 10 * ease);
      d.sprite.rotation = 0.22 * ease; // its forelegs go: it pitches forward and down
      d.sprite.alpha = t < FALL_HOLD ? 1 : 1 - (t - FALL_HOLD) / (FALL_TIME - FALL_HOLD);
    }
  }

  /** Horse `index` (0 far … 3 near) goes down: a copy of this frame showing it alone, behind the team. */
  private dropHorse(colour: Texture, mask: Texture, index: number, f: Fighter, simTime: number): void {
    const h = this.horses!;
    const sprite = new Sprite(colour);
    sprite.anchor.copyFrom(h.sprite.anchor);
    sprite.scale.copyFrom(h.sprite.scale);
    sprite.position.copyFrom(h.sprite.position);
    const filter = new TeamMask(sprite, mask);
    filter.set(mask, index, index);
    sprite.filters = [filter];
    this.team.horses.addChildAt(sprite, 0);
    h.fallen.push({ sprite, filter, at: simTime, x: f.x });
  }

  /** Advance the team through its gait at the chariot's speed. */
  private driveHorses(speed: number, dt: number): void {
    const h = this.horses!;
    const { gait, fps } = gaitFor(speed);
    const frames = h.frames[gait];
    h.phase = (h.phase + (dt * fps) / frames.length) % 1;
    const t = frames[Math.floor(h.phase * frames.length) % frames.length];
    if (h.sprite.texture !== t) {
      h.sprite.texture = t;
      h.sprite.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
    }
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
    const onBody = this.blood.body.clear();
    const onArms = this.blood.arms.clear();
    const fx = this.atlases.get(FX_ATLAS);
    if (fx && !this.stuckSprites) {
      this.stuckSprites = { chariot: new ArrowSprites(fx), body: new ArrowSprites(fx) };
      this.chariotStuck.addChild(this.stuckSprites.chariot.view);
      this.lean.wounds.addChild(this.stuckSprites.body.view);
    }
    const sp = this.stuckSprites;
    sp?.chariot.begin();
    sp?.body.begin();
    for (const s of stuck) {
      if (s.on !== this.side) continue;
      const lx = s.dx * f.facing;
      const ly = s.y - GROUND_Y;
      const angle = Math.atan2(Math.sin(s.angle), f.facing * Math.cos(s.angle));
      if (s.zone === "chariot" || s.zone === "horses") {
        const k = stuckFade(s, simTime);
        if (sp) sp.chariot.add(lx, ly, angle, shooter.banner, true, k);
        else arrowPath(c, lx, ly, angle, shooter.banner, 38, 7, k);
        continue;
      }
      if (wounds) {
        const w = woundBlood(woundSeed(s.at, s.dx, s.y), simTime - s.at, this.woundDown);
        paintWound(onBody, lx, ly, w);
        if (this.bloodMasks && onArms.visible) paintWound(onArms, lx, ly, w);
      }
      if (!lodged(s, f, simTime)) continue; // worked loose: the arrow layer draws it falling
      if (sp) sp.body.add(lx, ly, angle, shooter.banner, true);
      else arrowPath(b, lx, ly, angle, shooter.banner, 38, 7);
    }
    sp?.chariot.end();
    sp?.body.end();
  }

  destroy(): void {
    this.pennant?.destroy();
    for (const p of Object.values(this.parts)) p.destroy();
    this.root.destroy({ children: true });
  }
}

/** A wound's blood (render/wound.ts) at (x, y): the soak, the trickle tapering as it runs, its bead. */
function paintWound(g: Graphics, x: number, y: number, w: WoundBlood): void {
  for (const o of w.blots) g.circle(x + o.x, y + o.y, o.r).fill({ color: w.color, alpha: o.alpha });
  for (let i = 1; i < w.run.length; i++) {
    const a = w.run[i - 1];
    const b = w.run[i];
    g.moveTo(x + a.x, y + a.y).lineTo(x + b.x, y + b.y).stroke({ width: b.w, color: w.color, alpha: 0.9, cap: "round" });
  }
  if (w.bead) g.circle(x + w.bead.x, y + w.bead.y, w.bead.r).fill({ color: w.color, alpha: 0.95 });
}
