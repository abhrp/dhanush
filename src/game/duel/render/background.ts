import { createRng } from "../../engine/rng";
import { GROUND_Y, STAGE_H, STAGE_W } from "../layout";

const HORIZON = 360;

// Fixed scenery, generated once with a constant seed so it never flickers.
const rng = createRng(7);
const HILLS = Array.from({ length: 14 }, (_, i) => ({
  x: (i / 13) * STAGE_W,
  h: 30 + rng() * 50,
}));
const ARMY = Array.from({ length: 140 }, () => {
  const left = rng() < 0.5;
  return {
    x: left ? rng() * 330 : STAGE_W - rng() * 330,
    y: HORIZON - 2 + rng() * 14,
    h: 10 + rng() * 10,
    banner: rng() < 0.12,
    hue: left ? "#4a2a2a" : "#2c2440",
  };
});
/** Drifting dust puffs over the ground (shared with the WebGL environment). */
export const DUST = Array.from({ length: 40 }, () => ({
  x: rng() * STAGE_W,
  y: HORIZON + rng() * (STAGE_H - HORIZON),
  r: 20 + rng() * 60,
  speed: 4 + rng() * 10,
}));

/** Wind streaks across the sky, shown in a strong wind (shared with the WebGL environment). */
export const STREAKS = Array.from({ length: 18 }, () => ({
  x: rng() * STAGE_W,
  y: 40 + rng() * (GROUND_Y - 60),
  len: 30 + rng() * 60,
  speed: 0.8 + rng() * 0.6,
}));

/** Wrap x into the stage with `pad` px off each side, so drifting things re-enter. */
export function wrap(x: number, pad: number): number {
  const span = STAGE_W + 2 * pad;
  return ((((x + pad) % span) + span) % span) - pad;
}

/** Where dust puff `d` is now. */
export function dustX(d: (typeof DUST)[number], time: number, drift: number): number {
  return wrap(d.x + time * d.speed + drift * d.speed * 0.1, 60);
}

/**
 * @param drift accumulated wind travel (px), moves dust and streaks downwind
 * @param wind current wind push, for streak strength and direction
 */
export function drawBackground(g: CanvasRenderingContext2D, time: number, drift = 0, wind = 0): void {
  // Dusk sky
  const sky = g.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, "#2a1636");
  sky.addColorStop(0.55, "#a8452c");
  sky.addColorStop(1, "#f0a64e");
  g.fillStyle = sky;
  g.fillRect(0, 0, STAGE_W, HORIZON);

  // Low sun with glow
  const sun = g.createRadialGradient(STAGE_W / 2, HORIZON - 30, 10, STAGE_W / 2, HORIZON - 30, 160);
  sun.addColorStop(0, "rgba(255,232,170,0.95)");
  sun.addColorStop(0.25, "rgba(255,190,110,0.5)");
  sun.addColorStop(1, "rgba(255,160,80,0)");
  g.fillStyle = sun;
  g.fillRect(0, 0, STAGE_W, HORIZON);

  // Distant hills
  g.fillStyle = "#5c2b35";
  g.beginPath();
  g.moveTo(0, HORIZON);
  for (const p of HILLS) g.lineTo(p.x, HORIZON - p.h);
  g.lineTo(STAGE_W, HORIZON);
  g.closePath();
  g.fill();

  // Armies watching from either flank
  for (const s of ARMY) {
    g.fillStyle = s.hue;
    g.fillRect(s.x - 2, s.y - s.h, 4, s.h);
    g.fillRect(s.x - 0.5, s.y - s.h - 8, 1, 8); // spear
    if (s.banner) g.fillRect(s.x, s.y - s.h - 16, 7, 5);
  }

  // Ground
  const ground = g.createLinearGradient(0, HORIZON, 0, STAGE_H);
  ground.addColorStop(0, "#b0743f");
  ground.addColorStop(0.5, "#8a5a32");
  ground.addColorStop(1, "#5a3a20");
  g.fillStyle = ground;
  g.fillRect(0, HORIZON, STAGE_W, STAGE_H - HORIZON);

  // Wheel ruts
  g.strokeStyle = "rgba(60,35,18,0.35)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, GROUND_Y + 2);
  g.lineTo(STAGE_W, GROUND_Y + 2);
  g.moveTo(0, GROUND_Y + 12);
  g.lineTo(STAGE_W, GROUND_Y + 12);
  g.stroke();

  // Drifting dust haze
  for (const d of DUST) {
    const x = dustX(d, time, drift);
    const haze = g.createRadialGradient(x, d.y, 0, x, d.y, d.r);
    haze.addColorStop(0, "rgba(230,180,120,0.10)");
    haze.addColorStop(1, "rgba(230,180,120,0)");
    g.fillStyle = haze;
    g.fillRect(x - d.r, d.y - d.r, d.r * 2, d.r * 2);
  }

  // Wind streaks
  const strength = Math.min(1, Math.abs(wind) / 250);
  if (strength > 0.05) {
    const dir = Math.sign(wind);
    g.strokeStyle = `rgba(255,240,215,${0.18 * strength})`;
    g.lineWidth = 1.2;
    g.beginPath();
    for (const s of STREAKS) {
      const x = wrap(s.x + drift * s.speed, 120);
      g.moveTo(x, s.y);
      g.lineTo(x - dir * s.len * strength, s.y);
    }
    g.stroke();
  }
}
