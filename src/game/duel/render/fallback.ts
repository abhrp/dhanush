import { MISS_SINK, fellBounce, looseArrow, opponentOf, stuckFade } from "../sim";
import { applyCamera, type DuelView } from "../view";
import { drawBackground } from "./background";
import { paintEmber } from "./ember";
import { drawArrowShape, drawBodyArrows, drawFighter, seat } from "./fighter";
import { cracksOf, fissureFills, lipFills, paintFills, type EarthSplit } from "./fissure";
import { flicker } from "./lights";
import type { WorldRenderer } from "./renderer";

/** The original Canvas 2D look: used when WebGL2 is unavailable. */
export class FallbackRenderer implements WorldRenderer {
  readonly kind = "canvas" as const;

  drawWorld(view: DuelView, g: CanvasRenderingContext2D): void {
    const { sim, looks, fx, astraFx, time, wind, drift } = view;
    g.save();
    applyCamera(g, view.camera);
    drawBackground(g, time, drift, wind);
    paintEmber(g, astraFx.ember);

    fx.renderStains(g);
    const split = astraFx.earthSplit;
    if (split) this.drawSplit(g, split, time);
    for (const s of sim.stuck) {
      if (s.on !== "ground") continue;
      const k = stuckFade(s, sim.time);
      g.globalAlpha = k;
      if (s.fell) {
        const fletch = looks[s.by ?? "player"].banner;
        drawArrowShape(g, s.dx, s.y - fellBounce(s, sim.time), s.angle, fletch, 38, 0);
      } else drawArrowShape(g, s.dx, s.y + (1 - k) * MISS_SINK, s.angle, "#888", 38, 8);
    }
    g.globalAlpha = 1;
    drawFighter(g, sim.fighters.enemy, looks.enemy, time, wind, sim.time, split);
    drawFighter(g, sim.fighters.player, looks.player, time, wind, sim.time, split);
    for (const side of ["enemy", "player"] as const) {
      const f = sim.fighters[side];
      const shooter = looks[opponentOf(side)];
      g.save();
      seat(g, f, split);
      for (const s of sim.stuck) {
        if (s.on !== side || (s.zone !== "chariot" && s.zone !== "horses")) continue;
        g.globalAlpha = stuckFade(s, sim.time);
        drawArrowShape(g, f.x + s.dx, s.y, s.angle, shooter.banner, 38, 7);
      }
      g.globalAlpha = 1;
      drawBodyArrows(g, f, sim.stuck.filter((s) => s.on === side && s.zone === "body"), shooter.banner, sim.time, view.blood !== "off");
      g.restore();
      paintFills(g, lipFills(f, split));
    }
    for (const s of sim.stuck) {
      if (s.on === "ground" || s.zone !== "body") continue;
      const p = looseArrow(s, sim.fighters[s.on], sim.time);
      if (p) drawArrowShape(g, p.x, p.y, p.angle, looks[opponentOf(s.on)].banner, 38, 0);
    }
    astraFx.renderUnder(g);
    for (const a of sim.arrows) {
      astraFx.renderArrow(g, a, time, () => drawArrowShape(g, a.x, a.y, Math.atan2(a.vy, a.vx), looks[a.side].banner));
    }
    astraFx.renderWorld(g, time);
    fx.render(g);
    g.restore();
  }

  private cracks: { seed: number; nodes: ReturnType<typeof cracksOf> } | null = null;

  /** The split earth: the chasm, and the fire in it. */
  private drawSplit(g: CanvasRenderingContext2D, split: EarthSplit, time: number): void {
    if (this.cracks?.seed !== split.seed) this.cracks = { seed: split.seed, nodes: cracksOf(split) };
    const { dark, glow } = fissureFills(split, this.cracks.nodes);
    paintFills(g, dark);
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = flicker(time, 2);
    paintFills(g, glow);
    g.restore();
  }

  drawScreen(view: DuelView, g: CanvasRenderingContext2D): void {
    if (view.flash > 0) {
      g.fillStyle = `rgba(255,245,220,${view.flash * 0.6})`;
      g.fillRect(0, 0, view.width, view.height);
    }
    view.astraFx.renderScreen(g, view.width, view.height);
  }

  destroy(): void {}
}
