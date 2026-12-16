import { Container, Graphics, autoDetectRenderer, type Renderer } from "pixi.js";
import { GROUND_Y, STAGE_H, STAGE_W } from "../../layout";
import { opponentOf } from "../../sim";
import { applyCamera, type DuelView } from "../../view";
import { drawBackground } from "../background";
import { drawArrowShape, drawBodyArrows, drawFighter } from "../fighter";
import type { WorldRenderer } from "../renderer";
import { ArrowLayer } from "./arrows";
import { CanvasLayer } from "./bridge";
import { ParticleLayer, StainLayer } from "./particles";

/** Pixels per logical unit are capped here: sharper costs fill rate for little gain. */
const MAX_RES = 2;
/** The background changes slowly (drifting dust): redraw it at 30 Hz. */
const BACKGROUND_EVERY = 2;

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
 * `onLost` is called if the GPU context is lost later.
 */
export async function createWebglRenderer(canvas: HTMLCanvasElement, onLost: () => void): Promise<WebglRenderer | null> {
  if (!webgl2Available()) return null;
  try {
    const renderer = await autoDetectRenderer({
      canvas,
      preference: "webgl",
      width: STAGE_W,
      height: STAGE_H,
      resolution: resolutionFor(canvas),
      antialias: true,
      backgroundColor: 0x2a1636,
    });
    return new WebglRenderer(renderer, canvas, onLost);
  } catch {
    return null;
  }
}

function resolutionFor(canvas: HTMLCanvasElement): number {
  const css = canvas.clientWidth || STAGE_W;
  return Math.min(MAX_RES, (css / STAGE_W) * (window.devicePixelRatio || 1));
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
  private readonly stains = new StainLayer();
  private readonly arrows = new ArrowLayer();
  private readonly particles = new ParticleLayer();
  /** The sky darkening under a Brahmastra: over the chariots, under arrows and sparks. */
  private readonly dim = new Graphics().rect(-200, -200, STAGE_W + 400, GROUND_Y + 400).fill(0x0c0616);
  private res: number;
  private frame = 0;
  private readonly lost = (e: Event) => {
    e.preventDefault();
    this.onLost();
  };

  constructor(
    private readonly renderer: Renderer,
    private readonly canvas: HTMLCanvasElement,
    private readonly onLost: () => void,
  ) {
    this.res = resolutionFor(canvas);
    this.world.addChild(
      this.background.sprite,
      this.stains.view,
      this.arrows.ground,
      this.fighters.enemy.sprite,
      this.fighters.player.sprite,
      this.dim,
      this.arrows.flying,
      this.particles.view,
    );
    this.stage.addChild(this.world);
    canvas.addEventListener("webglcontextlost", this.lost);
  }

  drawWorld(view: DuelView, g: CanvasRenderingContext2D): void {
    this.syncSize();
    const { sim, looks, time, wind, drift } = view;
    const res = this.res;

    if (this.frame++ % BACKGROUND_EVERY === 0) {
      this.background.draw(res, 0, 0, STAGE_W, STAGE_H, (bg) => drawBackground(bg, time, drift, wind));
    }
    for (const side of ["enemy", "player"] as const) {
      const f = sim.fighters[side];
      const shooter = looks[opponentOf(side)];
      this.fighters[side].draw(res, f.x - 210, GROUND_Y - 290, 420, 330, (fg) => {
        drawFighter(fg, f, looks[side], time, wind, sim.time);
        for (const s of sim.stuck) {
          if (s.on === side && s.zone === "chariot") drawArrowShape(fg, f.x + s.dx, s.y, s.angle, shooter.banner, 38, 7);
        }
        drawBodyArrows(fg, f, sim.stuck.filter((s) => s.on === side && s.zone === "body"), shooter.banner, sim.time, view.blood !== "off");
      });
    }

    this.stains.update(view.fx.stains);
    this.arrows.update(view);
    this.particles.update(view.fx.particles);
    this.dim.alpha = view.astraFx.darkness;
    this.dim.visible = this.dim.alpha > 0.01;

    const c = view.camera;
    this.world.pivot.set(c.fx, c.fy);
    this.world.position.set(c.fx + c.dx, c.fy + c.dy);
    this.world.scale.set(c.zoom);
    this.renderer.render(this.stage);

    // The 2D canvas above is now an overlay: clear it, then draw what is
    // not yet in the WebGL scene.
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.restore();
    g.save();
    applyCamera(g, c);
    for (const a of sim.arrows) {
      if (a.from) {
        view.astraFx.renderArrow(g, a, time, () => drawArrowShape(g, a.x, a.y, Math.atan2(a.vy, a.vx), looks[a.side].banner));
      }
    }
    view.astraFx.renderWorld(g, time);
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
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.background.destroy();
    this.fighters.enemy.destroy();
    this.fighters.player.destroy();
    this.particles.destroy();
    this.stage.destroy({ children: true });
    this.renderer.destroy();
  }

  /** Follow the canvas's on-screen size (window resize, rotation). */
  private syncSize(): void {
    const res = resolutionFor(this.canvas);
    if (Math.abs(res - this.res) > 0.01) {
      this.res = res;
      this.renderer.resize(STAGE_W, STAGE_H, res);
      this.frame = 0; // redraw the background at the new size
    }
  }
}
