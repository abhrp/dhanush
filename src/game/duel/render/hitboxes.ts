import { GROUND_Y, type HitShape, type Side } from "../layout";

const COLOR: Record<HitShape["zone"], string> = { body: "rgba(255,60,60,0.9)", chariot: "rgba(255,200,40,0.9)", horses: "rgba(120,255,120,0.9)", guard: "rgba(120,200,255,0.9)" };

/**
 * Debug overlay (?hitboxes): every shape an arrow can strike, and each
 * chariot's origin on the ground, for lining rendered art up with the
 * simulation (art pivots must sit on these origins).
 */
export function drawHitboxes(
  g: CanvasRenderingContext2D,
  shapesOf: (side: Side) => readonly HitShape[],
  originOf: (side: Side) => number,
): void {
  g.save();
  g.lineWidth = 1.5;
  for (const side of ["player", "enemy"] as const) {
    for (const { zone, shape: s } of shapesOf(side)) {
      g.strokeStyle = COLOR[zone];
      g.fillStyle = COLOR[zone].replace("0.9", "0.12");
      g.beginPath();
      if (s.kind === "circle") g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      else if (s.kind === "box") g.rect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      else {
        const a = Math.atan2(s.by - s.ay, s.bx - s.ax);
        g.arc(s.ax, s.ay, s.r, a + Math.PI / 2, a - Math.PI / 2);
        g.arc(s.bx, s.by, s.r, a - Math.PI / 2, a + Math.PI / 2);
        g.closePath();
      }
      g.fill();
      g.stroke();
    }
    const x = originOf(side);
    g.strokeStyle = "rgba(120,220,255,0.95)";
    g.beginPath();
    g.moveTo(x - 8, GROUND_Y);
    g.lineTo(x + 8, GROUND_Y);
    g.moveTo(x, GROUND_Y - 8);
    g.lineTo(x, GROUND_Y + 8);
    g.stroke();
  }
  g.restore();
}
