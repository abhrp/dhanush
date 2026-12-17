import { Graphics } from "pixi.js";
import type { DuelView } from "../../view";

const SHAFT = 0xd9c7a3;
const HEAD = 0xdfe6f2;

/**
 * Ordinary arrows in flight and arrows stuck in the ground, as vector
 * shapes (as in the canvas renderer). Astra arrows are drawn by the astra
 * effects. Rebuilt every frame: there are only ever a few dozen.
 */
export class ArrowLayer {
  readonly ground = new Graphics();
  readonly flying = new Graphics();

  update(view: DuelView): void {
    const g0 = this.ground.clear();
    for (const s of view.sim.stuck) {
      if (s.on === "ground") arrowPath(g0, s.dx, s.y, s.angle, "#888888", 38, 8);
    }
    const g = this.flying.clear();
    for (const a of view.sim.arrows) {
      if (a.from) continue;
      arrowPath(g, a.x, a.y, Math.atan2(a.vy, a.vx), view.looks[a.side].banner, 38, 0);
    }
  }
}

/** Same geometry as drawArrowShape in render/fighter.ts. */
export function arrowPath(g: Graphics, x: number, y: number, angle: number, fletch: string, length: number, embedded: number): void {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const tipX = x - dx * embedded;
  const tipY = y - dy * embedded;
  const tailX = x - dx * length;
  const tailY = y - dy * length;
  g.moveTo(tailX, tailY).lineTo(tipX, tipY).stroke({ width: 2, color: SHAFT });
  if (!embedded) {
    g.poly([x, y, x - dx * 9 - dy * 4, y - dy * 9 + dx * 4, x - dx * 9 + dy * 4, y - dy * 9 - dx * 4]).fill(HEAD);
  }
  // Fletching at the tail, in the archer's colour.
  g.moveTo(tailX + dx * 2, tailY + dy * 2).lineTo(tailX + dx * 9, tailY + dy * 9).stroke({ width: 3, color: fletch });
}
