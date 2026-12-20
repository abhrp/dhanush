import { Container, Graphics, Sprite, Texture, TilingSprite } from "pixi.js";
import { GROUND_Y, STAGE_H, STAGE_W } from "../../layout";
import type { Atmosphere } from "../atmosphere";
import { mixColour } from "../ember";
import { DUST, STREAKS, dustX, wrap } from "../background";
import type { Atlas } from "./atlas";

/** Where the horizon sits on the stage (tools/blender/env_scene.py). */
const HORIZON_Y = 360;
/** How far past the stage the atmosphere reaches (camera shake and zoom). */
const BLEED = 40;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** Height fog: opaque at the horizon, thinning upward over half `depth` and downward over `depth` (white, tinted). */
function fogTexture(depth: number): Texture {
  const up = Math.round(depth / 2);
  const [c, g] = canvas(4, up + depth);
  const grad = g.createLinearGradient(0, 0, 0, up + depth);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(up / (up + depth), "rgba(255,255,255,1)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, up + depth);
  return Texture.from(c);
}

/** A horizontally seamless sheet of soft dust (white), for a tiling sprite. */
function dustTexture(): Texture {
  const W = 512;
  const H = 96;
  const [c, g] = canvas(W, H);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = H * (0.3 + rnd() * 0.5);
    const rx = 30 + rnd() * 90;
    const ry = 6 + rnd() * 14;
    const a = 0.08 + rnd() * 0.18;
    for (const dx of [-W, 0, W]) {
      const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, rx);
      grad.addColorStop(0, `rgba(255,255,255,${a})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.save();
      g.translate(x + dx, y);
      g.scale(1, ry / rx);
      g.translate(-(x + dx), -y);
      g.fillStyle = grad;
      g.fillRect(x + dx - rx, y - rx, rx * 2, rx * 2);
      g.restore();
    }
  }
  return Texture.from(c);
}

/** Shafts of light fanning from the sun at (sx, sy) on the stage, above the horizon, soft (white, tinted). */
function raysTexture(sx: number, sy: number): Texture {
  const W = STAGE_W + 2 * BLEED;
  const H = HORIZON_Y + BLEED;
  const [c, g] = canvas(W, H);
  const x0 = sx + BLEED;
  const y0 = sy + BLEED;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.filter = "blur(6px)";
  g.globalCompositeOperation = "lighter";
  const reach = Math.hypot(W, H);
  for (let i = 0; i < 22; i++) {
    const angle = -Math.PI * (0.04 + 0.92 * rnd()); // upward half-plane
    const width = 0.012 + 0.035 * rnd();
    const grad = g.createRadialGradient(x0, y0, 0, x0, y0, reach * (0.35 + 0.4 * rnd()));
    const a = 0.1 + 0.25 * rnd();
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 + Math.cos(angle - width) * reach, y0 + Math.sin(angle - width) * reach);
    g.lineTo(x0 + Math.cos(angle + width) * reach, y0 + Math.sin(angle + width) * reach);
    g.closePath();
    g.fill();
  }
  // Fade out toward the horizon, so no shaft lies on the hills.
  g.filter = "none";
  g.globalCompositeOperation = "destination-out";
  const fade = g.createLinearGradient(0, H - 70, 0, H);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,1)");
  g.fillStyle = fade;
  g.fillRect(0, H - 70, W, 70);
  return Texture.from(c);
}

interface Mote {
  sprite: Sprite;
  x: number;
  y: number;
  speed: number;
  phase: number;
}

/** A soft round puff (white, fading out), tinted per use. */
function puffTexture(): Texture {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  return Texture.from(c);
}

/**
 * The field behind the duel for rendered-art scenes: a backdrop rendered in
 * Blender for the duel's time of day (sky, hills, armies, ground), with the
 * dust and wind streaks drawn live over it, driven by the gameplay wind as
 * in the canvas look, and the time of day's atmosphere (render/atmosphere.ts):
 * god rays and height fog over the backdrop, a dust sheet behind the
 * chariots, and in `front` (drawn over everything in the world) a fainter
 * dust sheet and motes drifting past the camera.
 */
export class EnvLayer {
  readonly view = new Container();
  private readonly backdrop: Sprite;
  private readonly dust: Sprite[];
  private readonly streaks = new Graphics();
  private readonly puff = puffTexture();
  /** Drawn over the chariots: a thin dust sheet and drifting motes. */
  readonly front = new Container();
  private readonly fog: Sprite;
  private readonly rays: Sprite | null = null;
  private readonly backDust: TilingSprite;
  private readonly frontDust: TilingSprite;
  private readonly motes: Mote[] = [];
  private readonly textures: Texture[] = [];

  constructor(atlas: Atlas, private readonly air: Atmosphere) {
    const t = atlas.frame("backdrop");
    this.backdrop = new Sprite(t);
    this.backdrop.anchor.copyFrom(t.defaultAnchor ?? { x: 0, y: 0 });
    this.backdrop.scale.set(1 / atlas.manifest.scale);
    this.dust = DUST.map((d) => {
      const s = new Sprite(this.puff);
      s.anchor.set(0.5);
      s.width = s.height = d.r * 2;
      s.tint = 0xe6b478;
      s.alpha = 0.07; // fainter than on canvas: the rendered ground is darker
      return s;
    });
    this.view.addChild(this.backdrop);

    const sun = atlas.manifest.frames.backdrop?.anchors?.sun;
    if (air.rays > 0 && sun) {
      // The anchor is in render px from the frame's corner; the frame's pivot is the stage origin.
      const f = atlas.manifest.frames.backdrop;
      const sx = (sun[0] - f.pivot[0]) / atlas.manifest.scale;
      const sy = (sun[1] - f.pivot[1]) / atlas.manifest.scale;
      if (sx > -BLEED && sx < STAGE_W + BLEED && sy > -BLEED && sy < HORIZON_Y) {
        const t = raysTexture(sx, sy);
        this.textures.push(t);
        this.rays = new Sprite(t);
        this.rays.position.set(-BLEED, -BLEED);
        this.rays.tint = air.raysColour;
        this.rays.blendMode = "add";
        this.view.addChild(this.rays);
      }
    }

    const fogT = fogTexture(air.fog.depth);
    this.textures.push(fogT);
    this.fog = new Sprite(fogT);
    this.fog.position.set(-BLEED, HORIZON_Y - air.fog.depth / 2);
    this.fog.width = STAGE_W + 2 * BLEED;
    this.fog.height = fogT.height;
    this.fog.tint = air.fog.colour;
    this.fog.alpha = air.fog.alpha;

    const dustT = dustTexture();
    this.textures.push(dustT);
    const sheet = (y: number, h: number, alpha: number) => {
      const t = new TilingSprite({ texture: dustT, width: STAGE_W + 2 * BLEED, height: h });
      t.position.set(-BLEED, y);
      t.tileScale.set(1, h / dustT.height);
      t.tint = air.dust.colour;
      t.alpha = alpha;
      return t;
    };
    this.backDust = sheet(HORIZON_Y - 10, 120, air.dust.alpha);
    this.frontDust = sheet(GROUND_Y - 70, 130, air.dust.alpha * 0.5);
    this.view.addChild(this.fog, this.backDust, ...this.dust, this.streaks);

    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < air.motes.count; i++) {
      const sprite = new Sprite(this.puff);
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = 3 + rnd() * 6;
      sprite.tint = air.motes.colour;
      sprite.alpha = air.motes.alpha * (0.4 + 0.6 * rnd());
      this.motes.push({ sprite, x: rnd() * STAGE_W, y: 40 + rnd() * (STAGE_H - 80), speed: 0.6 + rnd() * 0.8, phase: rnd() * 6.28 });
    }
    this.front.addChild(this.frontDust, ...this.motes.map((m) => m.sprite));
  }

  /** The air under the ember sky (`k`, 0–1): its fog, dust, shafts and motes turn red. */
  setEmber(k: number): void {
    const { air } = this;
    this.fog.tint = mixColour(air.fog.colour, 0x7c2a1a, k);
    this.backDust.tint = this.frontDust.tint = mixColour(air.dust.colour, 0x7a4034, k);
    if (this.rays) this.rays.tint = mixColour(air.raysColour, 0xff4a1a, k);
    for (const m of this.motes) m.sprite.tint = mixColour(air.motes.colour, 0xff7a30, k);
  }

  update(time: number, drift: number, wind: number): void {
    DUST.forEach((d, i) => this.dust[i].position.set(dustX(d, time, drift), d.y));
    // Sheets drift with the wind (the front one faster: nearer the camera).
    this.backDust.tilePosition.x = drift * 0.35 + time * 4;
    this.frontDust.tilePosition.x = drift * 0.8 + time * 9;
    if (this.rays) this.rays.alpha = this.air.rays * (0.85 + 0.15 * Math.sin(time * 0.35));
    for (const m of this.motes) {
      const x = wrap(m.x + drift * 1.2 * m.speed + time * 6 * m.speed, BLEED);
      m.sprite.position.set(x, m.y + Math.sin(time * 0.7 * m.speed + m.phase) * 6);
    }
    const g = this.streaks.clear();
    const strength = Math.min(1, Math.abs(wind) / 250);
    if (strength <= 0.05) return;
    const dir = Math.sign(wind);
    for (const s of STREAKS) {
      const x = wrap(s.x + drift * s.speed, 120);
      g.moveTo(x, s.y).lineTo(x - dir * s.len * strength, s.y);
    }
    g.stroke({ width: 1.2, color: 0xfff0d7, alpha: 0.18 * strength });
  }

  destroy(): void {
    this.view.destroy({ children: true });
    this.front.destroy({ children: true });
    for (const t of this.textures) t.destroy(true);
    this.puff.destroy(true);
  }
}
