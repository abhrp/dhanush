import { AdjustmentFilter, AdvancedBloomFilter, ColorMapFilter, OldFilmFilter } from "pixi-filters";
import { Container, Graphics, Matrix, Rectangle, Sprite, Texture, autoDetectRenderer, type Filter, type Renderer } from "pixi.js";
import { FULL_RES_FILTERS } from "./filters";
import type { Pass } from "@/game/assets/manifest";
import { ASTRA_ATLAS, FX_ATLAS, lateAtlases, sceneAtlases, type DuelScene } from "@/game/data/art";
import { emberGrade, emberRig } from "../ember";
import { GRADES, lutStrip, type Grade } from "../grade";
import { ATMOSPHERE } from "../atmosphere";
import { LIGHTS, strongest } from "../lights";
import { FACING, GROUND_Y, STAGE_H, STAGE_W, type Side } from "../../layout";
import { opponentOf, stuckFade } from "../../sim";
import { applyCamera, type DuelView } from "../../view";
import { drawBackground } from "../background";
import { drawArrowShape, drawBodyArrows, drawFighter, seat } from "../fighter";
import { AdaptiveQuality, DEFAULT_GRAPHICS, grainOn, pixelsPerUnit, type Graphics as GraphicsSettings, type Quality } from "../quality";
import type { WorldRenderer } from "../renderer";
import { ChariotActor } from "./actor";
import { EnvLayer } from "./env";
import { ArrowLayer } from "./arrows";
import type { Atlas } from "./atlas";
import { CanvasLayer } from "./bridge";
import { ActorLighting } from "./lighting";
import { AstraLayer } from "./astralayer";
import { Flipbooks } from "./flipbooks";
import { Shockwaves } from "./shockwave";
import { GlowLayer } from "./glow";
import { ShadowLayer } from "./shadows";
import { SplitLayer } from "./splitlayer";
import { ParticleLayer, StainLayer } from "./particles";

/** The background changes slowly (drifting dust): redraw it at 30 Hz. */
const BACKGROUND_EVERY = 2;
/** Steps in which the colour grade and the light turn ember red. */
const EMBER_STEPS = 24;

export function webgl2Available(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/**
 * Create the WebGL renderer on `canvas` (under the 2D overlay canvas), or
 * null when WebGL2 is missing or fails: the caller keeps the fallback.
 * `onLost` is called if the GPU context is lost later. `measure` is an
 * element of the same on-screen size that is visible now (the 2D canvas):
 * the GL canvas may still be hidden, and the renderer should start at its
 * final resolution (an early resize can leave PixiJS's filter passes at the
 * old size).
 */
export async function createWebglRenderer(
  canvas: HTMLCanvasElement,
  onLost: () => void,
  quality: GraphicsSettings | Quality = DEFAULT_GRAPHICS,
  measure: HTMLElement = canvas,
): Promise<WebglRenderer | null> {
  if (!webgl2Available()) return null;
  try {
    const renderer = await autoDetectRenderer({
      canvas,
      preference: "webgl",
      width: STAGE_W,
      height: STAGE_H,
      resolution: resolutionFor(measure, new AdaptiveQuality(quality)),
      antialias: true,
      backgroundColor: 0x2a1636,
    });
    return new WebglRenderer(renderer, canvas, measure, onLost, quality);
  } catch {
    return null;
  }
}

/** Pixels per logical unit: the screen's, capped by the quality tier, times the adaptive scale. */
function resolutionFor(el: HTMLElement, q: AdaptiveQuality): number {
  return pixelsPerUnit(el.clientWidth || STAGE_W, window.devicePixelRatio || 1, STAGE_W, q);
}

/**
 * The world drawn with WebGL (PixiJS): the existing art carried over as
 * canvas layers, with stains, arrows and particles drawn natively on the
 * GPU. Astra arrows and effects are still drawn on the 2D overlay above it
 * (until they are rebuilt as GPU effects); the Brahmastra's darkening sky
 * is a WebGL layer, so it stays under arrows and sparks as before.
 */
export class WebglRenderer implements WorldRenderer {
  readonly kind = "webgl" as const;
  private readonly stage = new Container();
  private readonly world = new Container();
  private readonly background = new CanvasLayer();
  private readonly fighters = { enemy: new CanvasLayer(), player: new CanvasLayer() };
  /** Rendered-art chariots (duels where both archers have art), in place of the canvas fighters. */
  private readonly actorLayer = new Container();
  private actors: Record<Side, ChariotActor> | null = null;
  /** Lights the actors from their normal maps (loaded after the duel's colour pages). */
  private readonly lighting: ActorLighting;
  private readonly layerToScreen = new Matrix();
  private readonly shadows = new ShadowLayer();
  private readonly glow = new GlowLayer();
  /** The astras' fire, smoke, dust and mist (fx-astra, after Begin). */
  private readonly flipbooks = new Flipbooks();
  private readonly shock = new Shockwaves();
  private readonly astraLayer = new AstraLayer(this.flipbooks, this.shock);
  /** ?flipbooks: every flipbook playing on the field, for review. */
  private flipbookPreview = false;
  /** The scene whose late atlases were asked for, and the normal maps' arrival. */
  private lateFor: string | null = null;
  private normals: Promise<void> = Promise.resolve();
  private lastLit = 0;
  /** ?nolight: the actors as rendered, for comparison. */
  private readonly noLight: boolean;
  /** The scene whose normal maps have been asked for. */
  private normalsFor = "";
  private artKey = "";
  private readonly atlases = new Map<string, Atlas>();
  private atlasLoader: ((name: string) => Promise<Atlas>) | null = null;
  /** The rendered backdrop, in place of the canvas background, once its atlas has loaded. */
  private env: EnvLayer | null = null;
  private readonly stains = new StainLayer();
  private readonly arrows = new ArrowLayer();
  private readonly particles = new ParticleLayer();
  /** The sky darkening under a Brahmastra: over the chariots, under arrows and sparks. */
  private readonly dim = new Graphics().rect(-200, -200, STAGE_W + 400, GROUND_Y + 400).fill(0x0c0616);
  /** The ember sky and the split earth, after two Brahmastras have met. */
  private readonly split = new SplitLayer();
  /** How ember the grade, the light and the air are now (they follow the sky in steps). */
  private emberAt = 0;
  private res: number;
  private frame = 0;
  private quality: AdaptiveQuality;
  private lastFrame = 0;
  private readonly bloom = new AdvancedBloomFilter({ threshold: 0.95, bloomScale: 0.6, brightness: 1, blur: 5, quality: 4 });
  private readonly grade = new AdjustmentFilter({ contrast: 1.08, saturation: 1.12, gamma: 0.98 });
  /** Rendered-art duels: the time of day's colour grade as a LUT (render/grade.ts), in place of `grade`. */
  private lut: ColorMapFilter | null = null;
  private lutCanvas: HTMLCanvasElement | null = null;
  private readonly film = new OldFilmFilter({
    sepia: 0, noise: 0.035, noiseSize: 1, scratch: 0, vignetting: 0.3, vignettingAlpha: 0.55, vignettingBlur: 0.4,
  });
  private readonly lost = (e: Event) => {
    e.preventDefault();
    this.onLost();
  };

  constructor(
    private readonly renderer: Renderer,
    private readonly canvas: HTMLCanvasElement,
    private readonly measure: HTMLElement,
    private readonly onLost: () => void,
    quality: GraphicsSettings | Quality,
  ) {
    if (!FULL_RES_FILTERS) throw new Error("filters would render at 1 px per unit");
    this.quality = new AdaptiveQuality(quality);
    this.res = resolutionFor(measure, this.quality);
    this.stage.filterArea = new Rectangle(0, 0, STAGE_W, STAGE_H);
    this.lighting = new ActorLighting(renderer);
    const q = new URLSearchParams(location.search);
    this.lighting.debug = q.has("lightdebug");
    this.noLight = q.has("nolight");
    this.flipbookPreview = q.has("flipbooks");
    if (q.has("astratest")) Object.assign(window, { __astraLayer: this.astraLayer }); // dev: inspect the GPU astras
    this.actorLayer.filters = [this.lighting.filter];
    this.shadows.setResolution(this.res);
    this.applyFilters();
    this.world.addChild(
      this.background.sprite,
      this.split.sky,
      this.stains.view,
      this.split.ground,
      this.arrows.ground,
      this.shadows.view,
      this.glow.ground,
      this.fighters.enemy.sprite,
      this.fighters.player.sprite,
      this.actorLayer,
      this.split.lip,
      this.glow.flames,
      this.dim,
      this.flipbooks.view,
      this.astraLayer.view,
      this.arrows.flying,
      this.particles.view,
    );
    this.stage.addChild(this.world);
    canvas.addEventListener("webglcontextlost", this.lost);
  }

  /** The player's graphics settings (from the settings dialog). */
  setGraphics(g: GraphicsSettings): void {
    this.quality = new AdaptiveQuality(g);
    this.syncSize();
    this.applyFilters();
  }

  private drawCalls = 0;
  private drawCallsLast = 0;
  private counting = false;

  /** Count WebGL draw calls per frame (perf overlay only: wraps the GL context). */
  countDrawCalls(): void {
    if (this.counting) return;
    const gl = (this.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    if (!gl) return;
    this.counting = true;
    for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"] as const) {
      const fn = gl[name].bind(gl) as (...args: unknown[]) => void;
      (gl as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
        this.drawCalls++;
        fn(...args);
      };
    }
  }

  /** Draw calls in the last frame (0 unless counting). */
  get lastDrawCalls(): number {
    return this.drawCallsLast;
  }

  private testAtlas: { atlas: Atlas; pass: Pass; sprites: Record<"player" | "enemy", Sprite> } | null = null;

  /**
   * Pipeline check (?atlas=name): play an atlas's first animation at both
   * chariots' origins, over today's art, mirrored for the enemy. With
   * ?hitboxes the pivot can be checked against the simulation.
   */
  showTestAtlas(atlas: Atlas, pass: Pass = "beauty"): void {
    this.testAtlas?.atlas.destroy();
    const sprites = { player: new Sprite(), enemy: new Sprite() };
    const above = this.world.getChildIndex(this.fighters.player.sprite) + 1;
    this.world.addChildAt(sprites.enemy, above);
    this.world.addChildAt(sprites.player, above + 1);
    this.testAtlas = { atlas, pass, sprites };
  }

  /** How to load an atlas by name (through the page's shared asset loader). */
  setAtlasLoader(load: (name: string) => Promise<Atlas>): void {
    this.atlasLoader = load;
  }

  /**
   * Follow the duel's scene: build actors for both sides when the duel has
   * rendered art (else keep the canvas fighters), load the atlases it needs
   * and release the ones it no longer does.
   */
  private syncScene(scene: DuelScene): void {
    const key = JSON.stringify([scene.art, scene.env]);
    if (key === this.artKey) return;
    this.artKey = key;
    this.env?.destroy();
    this.env = null;
    if (this.actors) {
      this.actors.enemy.destroy();
      this.actors.player.destroy();
      this.actors = null;
    }
    this.emberAt = 0;
    this.useGrade(scene);
    this.lighting.setRig(LIGHTS[scene.light]);
    const wanted = new Set(sceneAtlases(scene));
    const late = new Set(lateAtlases(scene));
    if (!late.has(ASTRA_ATLAS)) this.flipbooks.useAtlas(null);
    if (!wanted.has(FX_ATLAS)) {
      this.particles.useAtlas(null);
      this.stains.useAtlas(null);
      this.arrows.useAtlas(null);
    }
    for (const [name, atlas] of this.atlases) {
      if (!wanted.has(name) && !late.has(name)) {
        atlas.destroy();
        this.atlases.delete(name);
      }
    }
    const art = scene.art;
    if (art) {
      this.actors = {
        enemy: new ChariotActor("enemy", art.enemy, this.atlases),
        player: new ChariotActor("player", art.player, this.atlases),
      };
      this.actorLayer.addChild(this.actors.enemy.root, this.actors.player.root);
    }
    this.scene = scene;
    for (const name of wanted) {
      const have = this.atlases.get(name);
      if (have) this.attach(name, have); // kept from the scene before (e.g. the same backdrop)
      else void this.ensureAtlas(name);
    }
    for (const name of late) {
      const have = this.atlases.get(name);
      if (have) this.attach(name, have);
    }
  }

  /** The scene being drawn (whose fx and backdrop an arriving atlas serves). */
  private scene: DuelScene | null = null;
  /** Atlases on their way, shared by syncScene and prepare(). */
  private readonly loading = new Map<string, Promise<void>>();

  /** Load an atlas once (if not already in or on its way) and put it to use. */
  private ensureAtlas(name: string): Promise<void> {
    if (this.atlases.has(name) || !this.atlasLoader) return Promise.resolve();
    let p = this.loading.get(name);
    if (!p) {
      p = this.atlasLoader(name).then(
        (atlas) => {
          this.loading.delete(name);
          if (this.destroyed || this.atlases.has(name)) return void atlas.destroy();
          this.atlases.set(name, atlas);
          this.attach(name, atlas);
        },
        (e: unknown) => {
          this.loading.delete(name);
          console.warn(`Atlas ${name}:`, e);
        },
      );
      this.loading.set(name, p);
    }
    return p;
  }

  /** Put a newly loaded atlas to work if the scene being drawn uses it (fx, backdrop). */
  private attach(name: string, atlas: Atlas): void {
    const scene = this.scene;
    if (!scene || !(sceneAtlases(scene).includes(name) || lateAtlases(scene).includes(name))) return;
    if (name === ASTRA_ATLAS) this.flipbooks.useAtlas(atlas);
    if (name === FX_ATLAS) {
      this.particles.useAtlas(atlas);
      this.stains.useAtlas(atlas);
      this.arrows.useAtlas(atlas);
    }
    if (name === scene.env && !this.env) {
      this.env = new EnvLayer(atlas, ATMOSPHERE[scene.light]);
      this.env.setEmber(this.emberAt);
      this.world.addChildAt(this.env.view, this.world.getChildIndex(this.background.sprite) + 1);
      this.world.addChild(this.env.front); // over the chariots, arrows and particles
    }
  }

  /**
   * Load and build every atlas a scene needs (textures transcoded and ready
   * to draw): what Begin waits for, so a duel opens with its art. Failures
   * resolve too; the parts they would draw keep the canvas art.
   */
  prepare(scene: DuelScene): Promise<void> {
    return Promise.all(sceneAtlases(scene).map((n) => this.ensureAtlas(n))).then(() => undefined);
  }

  private destroyed = false;

  /** Current tier and render scale, for the perf overlay and the settings' readout. */
  get qualityState(): { setting: Quality; tier: string; scale: number; res: number; width: number; height: number; fps: number } {
    return {
      setting: this.quality.setting,
      tier: this.quality.tier,
      scale: this.quality.scale * this.quality.graphics.scale,
      res: this.res,
      width: Math.round(STAGE_W * this.res),
      height: Math.round(STAGE_H * this.res),
      fps: this.frameMs > 0 ? 1000 / this.frameMs : 0,
    };
  }

  /** Smoothed frame interval (ms), for the readout. */
  private frameMs = 0;

  drawWorld(view: DuelView, g: CanvasRenderingContext2D): void {
    const now = performance.now();
    if (this.lastFrame) {
      const ms = now - this.lastFrame;
      if (ms > 0 && ms < 250) this.frameMs = this.frameMs ? this.frameMs * 0.95 + ms * 0.05 : ms;
      if (this.quality.frame(ms)) {
        this.syncSize();
        this.applyFilters();
      }
    }
    this.lastFrame = now;
    this.syncSize();
    const { sim, looks, time, wind, drift } = view;
    const res = this.res;

    this.syncScene(view.scene);
    this.background.sprite.visible = !this.env;
    if (this.env) this.env.update(time, drift, wind);
    else if (this.frame++ % BACKGROUND_EVERY === 0) {
      this.background.draw(res, 0, 0, STAGE_W, STAGE_H, (bg) => drawBackground(bg, time, drift, wind));
    }
    for (const side of ["enemy", "player"] as const) {
      const f = sim.fighters[side];
      const shooter = looks[opponentOf(side)];
      this.fighters[side].sprite.visible = !this.actors;
      if (this.actors) {
        this.actors[side].update(f, looks[side], shooter, sim.stuck, time, sim.time, wind, view.blood !== "off", res, view.astraFx.earthSplit);
        continue;
      }
      this.fighters[side].draw(res, f.x - 210, GROUND_Y - 290, 420, 330, (fg) => {
        drawFighter(fg, f, looks[side], time, wind, sim.time, view.astraFx.earthSplit);
        seat(fg, f, view.astraFx.earthSplit);
        for (const s of sim.stuck) {
          if (s.on !== side || (s.zone !== "chariot" && s.zone !== "horses")) continue;
          fg.globalAlpha = stuckFade(s, sim.time);
          drawArrowShape(fg, f.x + s.dx, s.y, s.angle, shooter.banner, 38, 7);
        }
        fg.globalAlpha = 1;
        drawBodyArrows(fg, f, sim.stuck.filter((s) => s.on === side && s.zone === "body"), shooter.banner, sim.time, view.blood !== "off");
      });
    }

    this.split.update(view);
    this.followEmber(view);
    this.stains.update(view.fx.stains);
    this.arrows.update(view, this.astraLayer.drawsShaft);
    this.particles.update(view.fx.particles);
    if (this.testAtlas) {
      const { atlas, pass, sprites } = this.testAtlas;
      const name = Object.keys(atlas.manifest.animations)[0];
      const anim = atlas.manifest.animations[name];
      const frame = anim.frames[Math.floor(view.time * anim.fps) % anim.frames.length];
      for (const side of ["player", "enemy"] as const) {
        const s = sprites[side];
        s.texture = atlas.frame(frame, pass);
        s.anchor.copyFrom(s.texture.defaultAnchor ?? { x: 0, y: 0 });
        s.position.set(view.sim.fighters[side].x, GROUND_Y);
        s.scale.set(FACING[side] / atlas.manifest.scale, 1 / atlas.manifest.scale);
      }
    }
    this.dim.alpha = view.astraFx.darkness;
    this.dim.visible = this.dim.alpha > 0.01;

    const c = view.camera;
    this.world.pivot.set(c.fx, c.fy);
    this.world.position.set(c.fx + c.dx, c.fy + c.dy);
    this.world.scale.set(c.zoom);
    this.light(view);
    this.playFlipbooks(view);
    if (this.film.enabled) this.film.seed = Math.random();
    this.drawCalls = 0;
    this.renderer.render(this.stage);
    this.drawCallsLast = this.drawCalls;

    // The 2D canvas above is now an overlay: clear it, then draw what is
    // not yet in the WebGL scene.
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.restore();
    g.save();
    applyCamera(g, c);
    for (const a of sim.arrows) {
      if (a.from && !this.astraLayer.drawsArrow(a)) {
        view.astraFx.renderArrow(g, a, time, () => drawArrowShape(g, a.x, a.y, Math.atan2(a.vy, a.vx), looks[a.side].banner));
      }
    }
    view.astraFx.renderWorld(g, time, this.astraLayer.handles);
    g.restore();
  }

  drawScreen(view: DuelView, g: CanvasRenderingContext2D): void {
    if (view.flash > 0) {
      g.fillStyle = `rgba(255,245,220,${view.flash * 0.6})`;
      g.fillRect(0, 0, view.width, view.height);
    }
    view.astraFx.renderScreen(g, view.width, view.height);
  }

  destroy(): void {
    this.destroyed = true;
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    // The GPU side first, so no texture is destroyed while still bound.
    this.stage.filters = null;
    this.actorLayer.filters = null;
    this.lighting.destroy();
    this.shadows.destroy();
    this.split.destroy();
    this.glow.destroy();
    this.astraLayer.destroy();
    this.flipbooks.destroy();
    this.renderer.destroy();
    this.background.destroy();
    this.fighters.enemy.destroy();
    this.fighters.player.destroy();
    this.particles.destroy();
    this.testAtlas?.atlas.destroy();
    this.actors?.enemy.destroy();
    this.actors?.player.destroy();
    this.env?.destroy();
    for (const atlas of this.atlases.values()) atlas.destroy();
    this.atlases.clear();
    this.stage.destroy({ children: true });
  }

  /**
   * Rendered art is graded by the scene's time of day (a LUT), and its bloom
   * catches the bright sky: the flat canvas art keeps the gentle defaults.
   */
  private useGrade(scene: DuelScene): void {
    this.lut?.colorMap?.destroy(true);
    this.lut?.destroy();
    this.lut = null;
    if (scene.art) {
      const c = (this.lutCanvas = document.createElement("canvas"));
      this.drawLut(GRADES[scene.light]);
      this.lut = new ColorMapFilter({ colorMap: Texture.from(c), nearest: false, mix: 1 });
    }
    this.bloom.threshold = scene.art ? 0.9 : 0.95;
    this.bloom.bloomScale = scene.art ? 0.35 : 0.6;
    this.applyFilters();
  }

  /** Draw a grade into the LUT's canvas. */
  private drawLut(grade: Grade): void {
    const c = this.lutCanvas!;
    const { data, width, height } = lutStrip(grade);
    if (c.width !== width) [c.width, c.height] = [width, height];
    c.getContext("2d")!.putImageData(new ImageData(data, width, height), 0, 0);
  }

  /** The grade, the actors' light and the air turn with the ember sky, in steps (a LUT is redrawn at each). */
  private followEmber(view: DuelView): void {
    const k = Math.round(view.astraFx.ember * EMBER_STEPS) / EMBER_STEPS;
    if (k === this.emberAt) return;
    this.emberAt = k;
    const { light } = view.scene;
    this.lighting.setRig(emberRig(LIGHTS[light], k));
    this.env?.setEmber(k);
    if (!this.lut) return;
    this.drawLut(emberGrade(GRADES[light], k));
    this.lut.colorMap?.source.update();
  }

  /** Post-processing for the current tier: bloom, colour grade, vignette and grain. */
  private applyFilters(): void {
    const spec = this.quality.spec;
    const filters: Filter[] = [];
    if (spec.bloom) {
      this.bloom.quality = spec.bloomQuality;
      filters.push(this.bloom);
    }
    if (spec.grade) filters.push(this.lut ?? this.grade);
    this.film.enabled = spec.film;
    // Vignette with the film effect; its grain by the player's setting (off above 1440p by default).
    this.film.noise = grainOn(this.quality.graphics, spec, this.res) ? 0.035 : 0;
    if (spec.film) filters.push(this.film);
    this.stage.filters = filters;
  }

  /**
   * Normal-map lighting of the actors: ask for the normal maps once the
   * scene's colour pages are in (they are large, so the duel never waits for
   * them), then draw the normal buffer for this frame.
   */
  private light(view: DuelView): void {
    const now = performance.now();
    const dt = this.lastLit ? Math.min(0.1, (now - this.lastLit) / 1000) : 0;
    this.lastLit = now;
    const on = !!this.actors && this.quality.spec.lighting && !this.noLight;
    const scene = view.scene;
    if (on && scene && this.normalsFor !== this.artKey) {
      this.normalsFor = this.artKey;
      const names = sceneAtlases(scene);
      this.normals = Promise.all(names.map((n) => this.ensureAtlas(n))).then(async () => {
        // One at a time, so each set lights up as it arrives rather than all at the end.
        // A set whose normal maps fail stays flat; the others, and the astras after them, still come.
        for (const n of names.filter((n) => n !== scene.env)) {
          await this.atlases
            .get(n)
            ?.loadPass("normal")
            .catch((e: unknown) => console.warn(`Normal maps of ${n}:`, e));
        }
      });
    }
    if (scene && this.lateFor !== this.artKey) {
      // After the scene's art and its normal maps (if lit): the astras' flipbooks.
      this.lateFor = this.artKey;
      const names = sceneAtlases(scene);
      void Promise.all(names.map((n) => this.ensureAtlas(n)))
        .then(() => (on ? this.normals : undefined))
        .then(async () => {
          for (const n of lateAtlases(scene)) {
            await this.ensureAtlas(n);
            if (n === ASTRA_ATLAS) continue;
            // A death: its trunk mask (the blood keeps to it), and lit like the archer it replaces, its normal maps.
            await this.atlases.get(n)?.loadPass("mask").catch((e: unknown) => console.warn(`Mask of ${n}:`, e));
            if (on) await this.atlases.get(n)?.loadPass("normal").catch((e: unknown) => console.warn(`Normal maps of ${n}:`, e));
          }
        });
    }
    this.world.updateLocalTransform();
    this.layerToScreen.copyFrom(this.world.localTransform);
    const { player, enemy } = view.sim.fighters;
    const [left, right] = player.x <= enemy.x ? [player, enemy] : [enemy, player];
    const split = this.layerToScreen.apply({ x: (left.x + right.x) / 2, y: 0 }).x;
    // Point lights: the astras' fire and glowing arrows, and torches at night.
    const torches = this.glow.torches(!!this.actors && scene?.light === "night", view.sim.fighters, view.time);
    const points = strongest([...view.astraFx.lights(view.sim.arrows), ...torches, ...this.astraLayer.lights()]);
    this.glow.update(this.actors ? points : []);
    this.lighting.setPoints(points, this.layerToScreen);
    this.lighting.update(this.actorLayer, this.layerToScreen, split, [left.facing < 0, right.facing < 0], dt, on);
    this.shadows.update(!!this.actors && !!scene, emberRig(LIGHTS[scene?.light ?? "noon"], this.emberAt), view.sim.fighters, this.lighting.silhouette, this.layerToScreen);
  }

  /** Advance the astras' flipbooks in game time (they slow with the duel); with ?flipbooks, play every one for review. */
  private playFlipbooks(view: DuelView): void {
    const dt = this.flipTime === null ? 0 : Math.max(0, Math.min(0.1, view.gameTime - this.flipTime));
    this.flipTime = view.gameTime;
    const books = this.flipbooks;
    if (view.scene) this.astraLayer.update(view, dt, ATMOSPHERE[view.scene.light]);
    books.update(dt);
    this.shock.update(dt, this.layerToScreen);
    const ripple = this.shock.active && this.quality.spec.lighting; // Medium and up
    if (ripple !== this.rippling) {
      this.rippling = ripple;
      this.world.filters = ripple ? [this.shock.filter] : [];
    }
    if (!this.flipbookPreview || !books.ready || books.count) return;
    const anims = ["fireball_smoke", "fireball_fire", "flame_fire", "smoke_smoke", "dust_smoke", "mist_smoke"];
    anims.forEach((anim, i) => {
      const x = 130 + i * 140;
      const add = anim.endsWith("_fire");
      books.play(anim, x, GROUND_Y + 20, { scale: 0.6, blend: add ? "add" : "normal", tint: add ? 0xffffff : 0xd8c8b8, life: 4, speed: 1 });
    });
  }
  private flipTime: number | null = null;
  private rippling = false;

  /** Follow the canvas's on-screen size (window resize, rotation) and the quality's resolution. */
  private syncSize(): void {
    const res = resolutionFor(this.measure, this.quality);
    if (Math.abs(res - this.res) > 0.01) {
      this.res = res;
      this.renderer.resize(STAGE_W, STAGE_H, res);
      this.shadows.setResolution(res);
      this.frame = 0; // redraw the background at the new size
      this.applyFilters(); // grain follows the resolution
    }
  }
}
