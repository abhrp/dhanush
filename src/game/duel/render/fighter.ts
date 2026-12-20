import type { ArcherDef } from "../../data/archers";
import { seatOf, type EarthSplit } from "./fissure";
import { woundBlood, woundSeed } from "./wound";
import { GROUND_Y, LOCAL } from "../layout";
import { lodged, type Fighter, type StuckArrow } from "../sim";
import { poleEnd, poleRest } from "./pole";

/** Hips: the point the archer leans and falls around (local space). */
const PIVOT = { x: -6, y: -76 };
const FALL_TIME = 0.5; // sim seconds to slump fully
const FALL_ANGLE = -1.2; // radians, backward over the chariot

/** Backward lean from a hit (brief) or from falling (permanent). */
export function archerLean(f: Fighter, simTime: number): number {
  if (f.fallenAt !== null) {
    const t = Math.min(1, (simTime - f.fallenAt) / FALL_TIME);
    return FALL_ANGLE * (1 - (1 - t) ** 3);
  }
  if (f.stun > 0 && f.afflicted === "sammohana") return 0.3 + 0.06 * Math.sin(simTime * 2); // slumped in a trance
  return f.recoil > 0 ? -0.22 * (f.recoil / 0.35) : 0;
}

/** Apply the fighter's local frame plus its lean (for things attached to the body). */
function bodyFrame(g: CanvasRenderingContext2D, f: Fighter, simTime: number): void {
  g.translate(f.x, GROUND_Y);
  g.scale(f.facing, 1);
  g.translate(PIVOT.x, PIVOT.y);
  g.rotate(archerLean(f, simTime));
  g.translate(-PIVOT.x, -PIVOT.y);
}

/** World position of a point stuck in the body, following the lean. */
export function bodyPointToWorld(f: Fighter, dx: number, y: number, simTime: number): { x: number; y: number } {
  const lx = dx * f.facing - PIVOT.x;
  const ly = y - GROUND_Y - PIVOT.y;
  const a = archerLean(f, simTime);
  const rx = lx * Math.cos(a) - ly * Math.sin(a) + PIVOT.x;
  const ry = lx * Math.sin(a) + ly * Math.cos(a) + PIVOT.y;
  return { x: f.x + rx * f.facing, y: GROUND_Y + ry };
}

/** Resting aim when not drawing: bow held slightly raised. */
const IDLE_ANGLE = -0.35;

/** Everything the part painters need about a fighter this frame (local space, facing +x). */
export interface FighterPose {
  /** Aim angle in local (mirrored) space. */
  angle: number;
  power: number;
  /** Gallop rate: faster the faster the chariot moves. */
  pace: number;
  /** Which way the banner streams (local), and how hard the wind blows it (0–1). */
  stream: number;
  strength: number;
}

export function fighterPose(f: Fighter, wind: number): FighterPose {
  // World draw angle → local (mirrored) angle.
  const worldAngle = f.draw?.angle;
  const angle =
    worldAngle === undefined ? IDLE_ANGLE : Math.atan2(Math.sin(worldAngle), f.facing * Math.cos(worldAngle));
  return {
    angle,
    power: f.draw?.power ?? 0,
    pace: 1 + Math.abs(f.vx) / 40,
    // Banners stream downwind (in local space, so mirrored for the enemy).
    stream: wind === 0 ? -1 : Math.sign(wind) * f.facing,
    strength: Math.min(1, Math.abs(wind) / 200),
  };
}

/**
 * The parts of a fighter, each drawn in local space (origin at the chariot
 * centre on the ground, facing +x). `archer` and `arms` are drawn in the
 * body frame, which leans about the hips (PIVOT). The WebGL renderer draws
 * them one by one, so each can be swapped for rendered art on its own.
 */
export const fighterParts = {
  /** `staff`: also draw the staff (false when it is rendered art). */
  banner: (g: CanvasRenderingContext2D, look: ArcherDef, time: number, p: FighterPose, staff = true) =>
    drawBanner(g, look, time, p.stream, p.strength, staff),
  /** `pole`: also draw the draught pole (false when it is rendered art); `team`: horses left (I4). */
  horses: (g: CanvasRenderingContext2D, look: ArcherDef, time: number, p: FighterPose, pole = true, team = 4) =>
    drawHorses(g, look, time, p.pace, pole, team),
  wheel: (g: CanvasRenderingContext2D, f: Fighter) => drawWheel(g, f.wheel * f.facing),
  archer: (g: CanvasRenderingContext2D, look: ArcherDef) => drawArcher(g, look),
  chariot: (g: CanvasRenderingContext2D, look: ArcherDef) => drawChariotBody(g, look),
  arms: (g: CanvasRenderingContext2D, f: Fighter, look: ArcherDef, p: FighterPose) => {
    drawArms(g, f, look, p.angle, p.power);
    drawBow(g, f, p.angle, p.power, look.banner);
  },
};

/** The hips, about which the archer leans (local space). */
export const LEAN_PIVOT = PIVOT;

/**
 * Draw a fighter (horses, chariot, banner, archer, bow) facing right in
 * local space, mirrored for the enemy.
 */
export function drawFighter(
  g: CanvasRenderingContext2D,
  f: Fighter,
  look: ArcherDef,
  time: number,
  wind = 0,
  simTime = 0,
  split: EarthSplit | null = null,
): void {
  const pose = fighterPose(f, wind);
  g.save();
  seat(g, f, split);
  g.save();
  g.translate(f.x, GROUND_Y);
  g.scale(f.facing, 1);
  fighterParts.banner(g, look, time, pose);
  fighterParts.horses(g, look, time, pose, true, f.horses);
  fighterParts.wheel(g, f);
  g.restore();

  g.save();
  bodyFrame(g, f, simTime);
  fighterParts.archer(g, look);
  g.restore();

  g.save();
  g.translate(f.x, GROUND_Y);
  g.scale(f.facing, 1);
  fighterParts.chariot(g, look);
  g.restore();

  g.save();
  bodyFrame(g, f, simTime);
  fighterParts.arms(g, f, look, pose);
  g.restore();
  g.restore();
}

/** Seat what is drawn next (a chariot at its usual place, and what is on it) in the split earth. */
export function seat(g: CanvasRenderingContext2D, f: Fighter, split: EarthSplit | null): void {
  const s = seatOf(f, split);
  if (s.turn === 0) return;
  g.translate(s.x, s.y);
  g.rotate(s.turn);
  g.translate(-f.x, -GROUND_Y);
}

/**
 * Arrows embedded in an archer's body, with wounds that drip over time.
 * Drawn in the body frame so they lean and fall with the archer.
 */
export function drawBodyArrows(
  g: CanvasRenderingContext2D,
  f: Fighter,
  stuck: readonly StuckArrow[],
  fletch: string,
  simTime: number,
  wounds = true,
): void {
  g.save();
  bodyFrame(g, f, simTime);
  for (const s of stuck) {
    const lx = s.dx * f.facing;
    const ly = s.y - GROUND_Y;
    const angle = Math.atan2(Math.sin(s.angle), f.facing * Math.cos(s.angle));
    const inBody = lodged(s, f, simTime); // else worked loose and falling (drawn by the renderer) or fallen
    if (!wounds) {
      if (inBody) drawArrowShape(g, lx, ly, angle, fletch, 38, 7);
      continue;
    }
    // The wound's blood (render/wound.ts): soaking in, running down toward the ground.
    const w = woundBlood(woundSeed(s.at, s.dx, s.y), simTime - s.at, -archerLean(f, simTime));
    const rgb = `${(w.color >> 16) & 255},${(w.color >> 8) & 255},${w.color & 255}`;
    for (const o of w.blots) {
      g.fillStyle = `rgba(${rgb},${o.alpha})`;
      g.beginPath();
      g.arc(lx + o.x, ly + o.y, o.r, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = `rgba(${rgb},0.9)`;
    g.lineCap = "round";
    for (let i = 1; i < w.run.length; i++) {
      g.lineWidth = w.run[i].w;
      g.beginPath();
      g.moveTo(lx + w.run[i - 1].x, ly + w.run[i - 1].y);
      g.lineTo(lx + w.run[i].x, ly + w.run[i].y);
      g.stroke();
    }
    if (w.bead) {
      g.fillStyle = `rgba(${rgb},0.95)`;
      g.beginPath();
      g.arc(lx + w.bead.x, ly + w.bead.y, w.bead.r, 0, Math.PI * 2);
      g.fill();
    }
    if (inBody) drawArrowShape(g, lx, ly, angle, fletch, 38, 7);
  }
  g.restore();
}

/** The pennant's shape this frame (local px, facing +x): top and bottom edge at u (0 at the staff, 1 at the tip). */
export function pennantEdges(time: number, dir: number, strength: number, u: number): { top: [number, number]; bottom: [number, number] } {
  const px = -40;
  // Flutters faster and flies straighter in a stronger wind.
  const speed = 4 + strength * 6;
  const amp = 3 + strength * 3;
  const droop = 10 * (1 - strength);
  const wave = Math.sin(time * speed + u * 4) * amp * u + droop * u;
  return {
    top: [px + dir * (4 + u * 52), -218 + wave],
    bottom: [px + dir * (4 + u * 52 - u * 8), -188 + wave - u * 10],
  };
}

function drawBanner(g: CanvasRenderingContext2D, look: ArcherDef, time: number, dir: number, strength: number, staff = true): void {
  const px = -40;
  if (staff) drawStaff(g, px);

  // Pennant
  g.fillStyle = look.banner;
  g.beginPath();
  g.moveTo(px, -218);
  for (let i = 0; i <= 8; i++) {
    const [x, y] = pennantEdges(time, dir, strength, i / 8).top;
    g.lineTo(x, y);
  }
  for (let i = 8; i >= 0; i--) {
    const [x, y] = pennantEdges(time, dir, strength, i / 8).bottom;
    g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  // Emblem
  const speed = 4 + strength * 6;
  const droop = 10 * (1 - strength);
  g.fillStyle = "rgba(255,255,255,0.75)";
  g.beginPath();
  g.arc(px + dir * 22, -204 + Math.sin(time * speed + 1.6) * 1.2 + droop * 0.4, 5, 0, Math.PI * 2);
  g.fill();
}

function drawStaff(g: CanvasRenderingContext2D, px: number): void {
  g.strokeStyle = "#3b2412";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(px, -74);
  g.lineTo(px, -222);
  g.stroke();
  g.fillStyle = "#e3b53c";
  g.beginPath();
  g.arc(px, -224, 3.5, 0, Math.PI * 2);
  g.fill();
}

function drawHorse(
  g: CanvasRenderingContext2D, x: number, y: number, coat: string, time: number, phase: number, pace: number,
): void {
  const t = time * pace;
  const bob = Math.sin(t * 2 + phase) * 1.2 * Math.min(2.5, pace);
  const stride = 1.5 * Math.min(6, pace * pace);
  g.save();
  g.translate(x, y + bob);
  // legs
  g.strokeStyle = shade(coat, -0.35);
  g.lineWidth = 5;
  g.lineCap = "round";
  g.beginPath();
  for (const lx of [-28, -18, 22, 32]) {
    g.moveTo(lx, 8);
    g.lineTo(lx + Math.sin(t * 6 + phase + lx) * stride, 56 - bob);
  }
  g.stroke();
  // body
  g.fillStyle = coat;
  g.beginPath();
  g.ellipse(0, 0, 40, 17, 0, 0, Math.PI * 2);
  g.fill();
  // neck + head
  g.beginPath();
  g.moveTo(24, -8);
  g.lineTo(44, -38);
  g.lineTo(56, -34);
  g.lineTo(40, 2);
  g.closePath();
  g.fill();
  g.beginPath();
  g.ellipse(56, -32, 14, 7, 0.5, 0, Math.PI * 2);
  g.fill();
  // mane + tail
  g.strokeStyle = shade(coat, -0.5);
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(26, -12);
  g.lineTo(44, -40);
  g.moveTo(-38, -4);
  g.quadraticCurveTo(-52, 8, -48, 28);
  g.stroke();
  // harness
  g.strokeStyle = "#e3b53c";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(30, -14);
  g.lineTo(34, 10);
  g.stroke();
  g.restore();
}

/** The canvas team is a pair: the far horse while two or more are left, the near one while any are. */
function drawHorses(g: CanvasRenderingContext2D, look: ArcherDef, time: number, pace: number, pole = true, team = 4): void {
  if (pole) {
    g.strokeStyle = "#4a2c14";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(30, -42);
    const end = team > 0 ? { x: 140, y: -66 } : poleEnd(poleRest()); // with no horses the yoke is on the ground
    g.lineTo(end.x, end.y);
    g.stroke();
  }
  if (team >= 2) drawHorse(g, 116, -66, shade(look.horse, -0.15), time, 1.3, pace); // far horse
  if (team >= 1) drawHorse(g, 104, -58, look.horse, time, 0, pace);
}

function drawWheel(g: CanvasRenderingContext2D, spin: number): void {
  const { x, y, r } = LOCAL.wheel;
  g.strokeStyle = "#3b2412";
  g.lineWidth = 5;
  g.beginPath();
  g.arc(x, y, r - 2, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 2.5;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + spin;
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3));
  }
  g.stroke();
  g.fillStyle = "#e3b53c";
  g.beginPath();
  g.arc(x, y, 5, 0, Math.PI * 2);
  g.fill();
}

function drawChariotBody(g: CanvasRenderingContext2D, look: ArcherDef): void {
  const { x0, y0, x1, y1 } = LOCAL.chariot;
  g.fillStyle = "#7a4a1f";
  g.beginPath();
  g.moveTo(x0, y1);
  g.lineTo(x0 + 4, y0 + 8);
  g.quadraticCurveTo(x1 - 6, y0 - 6, x1 + 4, y0 + 4); // swept-up front rail
  g.lineTo(x1, y1);
  g.closePath();
  g.fill();
  // gold bands
  g.strokeStyle = look.trim;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x0 + 2, y0 + 14);
  g.quadraticCurveTo(x1 - 8, y0 + 2, x1 + 2, y0 + 10);
  g.moveTo(x0 + 1, y1 - 6);
  g.lineTo(x1, y1 - 6);
  g.stroke();
  // lotus medallion
  g.fillStyle = look.trim;
  g.beginPath();
  g.arc((x0 + x1) / 2 + 4, (y0 + y1) / 2 + 2, 6, 0, Math.PI * 2);
  g.fill();
}

function drawArcher(g: CanvasRenderingContext2D, look: ArcherDef): void {
  const { head } = LOCAL;
  // Torso (armour + robe)
  const w = look.broad ? 7 : 0; // broad shoulders
  g.fillStyle = look.robe;
  g.beginPath();
  g.roundRect(-19 - w / 2, -124, 26 + w, 56, 8);
  g.fill();
  g.strokeStyle = look.trim;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-17, -120);
  g.lineTo(5, -86); // sash
  g.stroke();
  g.fillStyle = look.trim;
  g.fillRect(-19 - w / 2, -96, 26 + w, 4); // belt

  // Head
  g.fillStyle = look.hair;
  g.beginPath();
  g.arc(head.x - 7, head.y + 2, 7, 0, Math.PI * 2); // hair at the nape
  g.fill();
  g.fillStyle = look.skin;
  g.beginPath();
  g.arc(head.x, head.y, head.r, 0, Math.PI * 2);
  g.fill();
  if (look.beard) {
    g.fillStyle = look.hair;
    g.beginPath();
    g.moveTo(head.x - 4, head.y + 3);
    g.quadraticCurveTo(head.x + 12, head.y + 2, head.x + 9, head.y + 6);
    g.quadraticCurveTo(head.x + 4, head.y + 22, head.x - 3, head.y + 14);
    g.closePath();
    g.fill();
  }
  if (look.topknot) {
    // A brahmin's tied-up hair and a band of trim.
    g.fillStyle = look.hair;
    g.beginPath();
    g.arc(head.x - 2, head.y - head.r - 4, 6, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(head.x - 1, head.y - 4, head.r, Math.PI, Math.PI * 2);
    g.fill();
    g.fillStyle = look.trim;
    g.fillRect(head.x - 8, head.y - head.r - 1, 12, 3);
  } else {
    // Crown (mukut)
    g.fillStyle = look.trim;
    g.beginPath();
    g.moveTo(head.x - 10, head.y - 6);
    g.lineTo(head.x - 6, head.y - 22);
    g.lineTo(head.x, head.y - 12);
    g.lineTo(head.x + 5, head.y - 22);
    g.lineTo(head.x + 10, head.y - 6);
    g.closePath();
    g.fill();
  }
  if (look.gem) {
    g.shadowColor = "#9ff6ff";
    g.shadowBlur = 8;
    g.fillStyle = "#c9fbff";
    g.beginPath();
    g.arc(head.x + 6, head.y - 4, 2.5, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
  }
  // Eye, looking along the aim
  g.fillStyle = "#1c120c";
  g.beginPath();
  g.arc(head.x + 6, head.y - 1, 1.5, 0, Math.PI * 2);
  g.fill();
}

/** Bow geometry for an aim angle and draw power (local space). */
function bowPose(angle: number, power: number) {
  const { shoulder } = LOCAL;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const nx = -dy; // perpendicular
  const ny = dx;
  const hand = { x: shoulder.x + dx * 30, y: shoulder.y + dy * 30 };
  const pull = 8 - 22 * power;
  const drawHand = { x: shoulder.x + dx * pull, y: shoulder.y + dy * pull };
  const bend = 14 + 6 * power;
  const tipA = { x: hand.x + nx * 34 - dx * bend, y: hand.y + ny * 34 - dy * bend };
  const tipB = { x: hand.x - nx * 34 - dx * bend, y: hand.y - ny * 34 - dy * bend };
  return { dx, dy, nx, ny, hand, drawHand, tipA, tipB };
}

function drawArms(g: CanvasRenderingContext2D, f: Fighter, look: ArcherDef, angle: number, power: number): void {
  const { shoulder } = LOCAL;
  const { hand, drawHand } = bowPose(angle, power);
  g.strokeStyle = look.skin;
  g.lineWidth = 6;
  g.lineCap = "round";
  g.beginPath();
  // Rear arm (draws the string), then front arm (holds the bow)
  g.moveTo(shoulder.x - 4, shoulder.y + 2);
  g.lineTo(drawHand.x, drawHand.y);
  g.moveTo(shoulder.x, shoulder.y);
  g.lineTo(hand.x, hand.y);
  g.stroke();
}

function drawBow(g: CanvasRenderingContext2D, f: Fighter, angle: number, power: number, fletch: string): void {
  const { dx, dy, nx, ny, hand, drawHand, tipA, tipB } = bowPose(angle, power);

  // Bow limbs
  g.strokeStyle = "#5a3416";
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(tipA.x, tipA.y);
  g.quadraticCurveTo(hand.x + dx * 10 + nx * 20, hand.y + dy * 10 + ny * 20, hand.x, hand.y);
  g.quadraticCurveTo(hand.x + dx * 10 - nx * 20, hand.y + dy * 10 - ny * 20, tipB.x, tipB.y);
  g.stroke();

  // String
  const nocked = f.nock <= 0 && f.fallenAt === null;
  const stringAt = f.draw || nocked ? drawHand : null;
  g.strokeStyle = "rgba(240,230,210,0.9)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(tipA.x, tipA.y);
  if (stringAt) g.lineTo(stringAt.x, stringAt.y);
  g.lineTo(tipB.x, tipB.y);
  g.stroke();

  // Nocked arrow
  if (nocked) {
    const tail = stringAt ?? drawHand;
    drawArrowShape(g, tail.x + dx * 38, tail.y + dy * 38, angle, fletch);
  }
}

/** Arrow with its tip at (x, y) pointing along angle. Shared with flying/stuck arrows. */
export function drawArrowShape(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  fletch: string,
  length = 38,
  embedded = 0,
): void {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const tipX = x - dx * embedded;
  const tipY = y - dy * embedded;
  const tailX = x - dx * length;
  const tailY = y - dy * length;
  g.strokeStyle = "#d9c7a3";
  g.lineWidth = 2;
  g.lineCap = "butt";
  g.beginPath();
  g.moveTo(tailX, tailY);
  g.lineTo(tipX, tipY);
  g.stroke();
  if (!embedded) {
    g.fillStyle = "#dfe6f2";
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - dx * 9 - dy * 4, y - dy * 9 + dx * 4);
    g.lineTo(x - dx * 9 + dy * 4, y - dy * 9 - dx * 4);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = fletch;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(tailX + dx * 2, tailY + dy * 2);
  g.lineTo(tailX + dx * 9, tailY + dy * 9);
  g.stroke();
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) =>
    Math.round(Math.min(255, Math.max(0, amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  const r = ch((n >> 16) & 255);
  const gr = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `rgb(${r},${gr},${b})`;
}
