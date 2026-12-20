import { ASTRA, type AstraId } from "../../data/astras";
import type { Arrow } from "../sim";

/*
 * How each astra looks in flight. Every one is drawn differently from an
 * ordinary arrow (and from each other), so the player can tell at a glance
 * what is coming:
 *
 *   Agneyastra     a charred shaft with a burning arrowhead
 *   Varunastra     a shaft of water with a droplet head and ripples
 *   Vayavyastra    wind coiling round the shaft
 *   Sammohanastra  no arrow at all: an orb of light with a turning star
 *   Nagastra       a serpent (body drawn by the caller) with a striking head
 *   Aindrastra     a golden vajra-headed arrow crackling with lightning
 *   Narayanastra   a golden arrow with a spinning chakra at its tip
 *   Brahmastra     a blazing shaft inside a corona of rays
 *   Anjalikastra   a broad crescent blade, its horns forward, on a shaft of light
 */

interface Frame {
  /** Tip. */
  x: number;
  y: number;
  /** Unit direction of flight, and its normal. */
  dx: number;
  dy: number;
  nx: number;
  ny: number;
}

const LEN = 46;

function frameOf(a: Arrow): Frame {
  const sp = Math.hypot(a.vx, a.vy) || 1;
  const dx = a.vx / sp;
  const dy = a.vy / sp;
  return { x: a.x, y: a.y, dx, dy, nx: -dy, ny: dx };
}

/** Point `back` px behind the tip and `side` px off the shaft. */
function at(f: Frame, back: number, side = 0): [number, number] {
  return [f.x - f.dx * back + f.nx * side, f.y - f.dy * back + f.ny * side];
}

function shaft(g: CanvasRenderingContext2D, f: Frame, color: string, width: number, from = 6, to = LEN): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(...at(f, to));
  g.lineTo(...at(f, from));
  g.stroke();
}

function head(g: CanvasRenderingContext2D, f: Frame, color: string, len = 11, half = 4.5): void {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(f.x, f.y);
  g.lineTo(...at(f, len, half));
  g.lineTo(...at(f, len * 0.7, 0));
  g.lineTo(...at(f, len, -half));
  g.closePath();
  g.fill();
}

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, inner: string, outer: string): void {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

/** A jagged line from p to q, freshly random each frame (crackle). */
function zigzag(g: CanvasRenderingContext2D, p: [number, number], q: [number, number], jag: number, steps = 6): void {
  g.beginPath();
  g.moveTo(...p);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    g.lineTo(p[0] + (q[0] - p[0]) * t + (Math.random() - 0.5) * jag, p[1] + (q[1] - p[1]) * t + (Math.random() - 0.5) * jag);
  }
  g.lineTo(...q);
  g.stroke();
}

function agneya(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  shaft(g, f, "#3a1a0c", 2.6);
  shaft(g, f, "rgba(255,120,30,0.55)", 1, 8, LEN - 6); // embers glowing in the cracks
  g.globalCompositeOperation = "lighter";
  glow(g, f.x - f.dx * 4, f.y - f.dy * 4, 22, "rgba(255,200,90,0.85)", "rgba(255,80,10,0)");
  // Tongues of flame streaming back from the head.
  for (let k = 0; k < 5; k++) {
    const flick = Math.sin(time * 40 + k * 1.7);
    const len = 20 + 10 * Math.abs(flick) + k * 3;
    const side = (k - 2) * 2.5;
    const w = 5 - Math.abs(k - 2);
    g.fillStyle = k % 2 ? "rgba(255,170,40,0.75)" : "rgba(255,90,20,0.7)";
    g.beginPath();
    g.moveTo(...at(f, 2, side * 0.4));
    g.quadraticCurveTo(...at(f, len * 0.5, side + w + flick * 2), ...at(f, len, side * 1.6 + flick * 3));
    g.quadraticCurveTo(...at(f, len * 0.5, side - w + flick * 2), ...at(f, 2, side * 0.4));
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  head(g, f, "#fff3b0", 10, 4);
}

function varuna(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  // Ripples spreading back from the head.
  for (let k = 0; k < 3; k++) {
    const t = (time * 2.5 + k / 3) % 1;
    const [cx, cy] = at(f, 6 + t * 30);
    g.strokeStyle = `rgba(190,228,255,${0.6 * (1 - t)})`;
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(cx, cy, 3 + t * 5, 6 + t * 12, Math.atan2(f.dy, f.dx), 0, Math.PI * 2);
    g.stroke();
  }
  shaft(g, f, "rgba(58,160,255,0.85)", 3);
  shaft(g, f, "rgba(220,242,255,0.9)", 1, 10, LEN - 4);
  // A droplet for a head.
  const [bx, by] = at(f, 9);
  g.fillStyle = "#7cc4ff";
  g.beginPath();
  g.moveTo(f.x + f.dx * 3, f.y + f.dy * 3);
  g.quadraticCurveTo(...at(f, 4, 7), bx + f.nx * 6, by + f.ny * 6);
  g.arc(bx, by, 6, Math.atan2(f.ny, f.nx), Math.atan2(-f.ny, -f.nx));
  g.quadraticCurveTo(...at(f, 4, -7), f.x + f.dx * 3, f.y + f.dy * 3);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.beginPath();
  g.arc(...at(f, 7, 2.5), 1.6, 0, Math.PI * 2);
  g.fill();
}

function vayavya(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  shaft(g, f, "#e8efe9", 2);
  head(g, f, "#ffffff");
  // Two strands of wind winding round the shaft and trailing behind it.
  for (const phase of [0, Math.PI]) {
    g.strokeStyle = "rgba(225,245,235,0.8)";
    g.lineWidth = 1.6;
    g.beginPath();
    for (let s = 0; s <= 36; s++) {
      const back = 4 + s * 2.4;
      const amp = 4 + s * 0.35;
      const p = at(f, back, Math.sin(s * 0.55 - time * 30 + phase) * amp);
      if (s === 0) g.moveTo(...p);
      else g.lineTo(...p);
    }
    g.stroke();
  }
  // Gust lines peeling away behind.
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const off = ((time * 3 + k * 0.25) % 1) * 40;
    const side = (k - 1.5) * 9;
    g.beginPath();
    g.moveTo(...at(f, 60 + off, side));
    g.lineTo(...at(f, 90 + off, side * 1.3));
    g.stroke();
  }
}

function sammohana(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  g.globalCompositeOperation = "lighter";
  glow(g, f.x, f.y, 34, "rgba(233,216,255,0.6)", "rgba(160,120,255,0)");
  glow(g, f.x, f.y, 12, "rgba(255,255,255,1)", "rgba(255,255,255,0)");
  // A turning four-pointed star.
  g.save();
  g.translate(f.x, f.y);
  g.rotate(time * 2.5);
  for (let k = 0; k < 4; k++) {
    g.rotate(Math.PI / 2);
    const len = 26 + 6 * Math.sin(time * 9 + k);
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.beginPath();
    g.moveTo(0, -2);
    g.lineTo(len, 0);
    g.lineTo(0, 2);
    g.closePath();
    g.fill();
  }
  g.restore();
  // A ghost of light where the shaft would be.
  shaft(g, f, "rgba(233,216,255,0.35)", 3, 10, LEN + 10);
  g.globalCompositeOperation = "source-over";
}

function naga(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  // Head: hooded, with eyes and a flicking forked tongue.
  const tongue = (Math.sin(time * 14) + 1) / 2;
  if (tongue > 0.3) {
    g.strokeStyle = "#ff3b5c";
    g.lineWidth = 1.2;
    const base: [number, number] = [f.x + f.dx * 4, f.y + f.dy * 4];
    const tip: [number, number] = [f.x + f.dx * (6 + 8 * tongue), f.y + f.dy * (6 + 8 * tongue)];
    g.beginPath();
    g.moveTo(...base);
    g.lineTo(...tip);
    g.lineTo(tip[0] + f.dx * 3 + f.nx * 2.5, tip[1] + f.dy * 3 + f.ny * 2.5);
    g.moveTo(...tip);
    g.lineTo(tip[0] + f.dx * 3 - f.nx * 2.5, tip[1] + f.dy * 3 - f.ny * 2.5);
    g.stroke();
  }
  g.fillStyle = "#1e9e58";
  g.beginPath();
  g.ellipse(...at(f, 5), 10, 6.5, Math.atan2(f.dy, f.dx), 0, Math.PI * 2);
  g.fill();
  // The hood.
  g.fillStyle = "#3ddc84";
  g.beginPath();
  g.ellipse(...at(f, 14), 7, 11, Math.atan2(f.dy, f.dx), 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffe066";
  for (const s of [-3, 3]) {
    g.beginPath();
    g.arc(...at(f, 3, s), 1.6, 0, Math.PI * 2);
    g.fill();
  }
}

function aindra(g: CanvasRenderingContext2D, f: Frame, shard: boolean): void {
  const len = shard ? 34 : LEN;
  shaft(g, f, "#d9a521", shard ? 1.8 : 2.6, 6, len);
  // Vajra head: a central blade flanked by two curved prongs.
  head(g, f, "#fff3a8", 12, 3);
  if (!shard) {
    g.strokeStyle = "#ffe08a";
    g.lineWidth = 1.6;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(...at(f, 12, 0));
      g.quadraticCurveTo(...at(f, 8, s * 9), ...at(f, 1, s * 4));
      g.stroke();
    }
  }
  // Lightning crackling along it.
  g.globalCompositeOperation = "lighter";
  g.strokeStyle = "rgba(200,225,255,0.9)";
  g.lineWidth = 1.2;
  for (let k = 0; k < (shard ? 1 : 3); k++) zigzag(g, at(f, 2, 0), at(f, len + 8, (Math.random() - 0.5) * 10), 9);
  g.globalCompositeOperation = "source-over";
}

function narayana(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  shaft(g, f, "#c88a12", 2.6, 14);
  g.globalCompositeOperation = "lighter";
  glow(g, f.x, f.y, 26, "rgba(255,220,120,0.7)", "rgba(255,140,0,0)");
  g.globalCompositeOperation = "source-over";
  // The Sudarshana-like chakra spinning at the tip.
  g.save();
  g.translate(...at(f, 4));
  g.rotate(time * 22);
  g.strokeStyle = "#ffe08a";
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(0, 0, 10, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#fff6c8";
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const k = (i / 12) * Math.PI * 2;
    g.moveTo(Math.cos(k) * 10, Math.sin(k) * 10);
    g.lineTo(Math.cos(k + 0.18) * 16, Math.sin(k + 0.18) * 16);
    g.lineTo(Math.cos(k + 0.36) * 10, Math.sin(k + 0.36) * 10);
  }
  g.fill();
  g.beginPath();
  g.arc(0, 0, 3, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function brahma(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  g.globalCompositeOperation = "lighter";
  glow(g, f.x, f.y, 60, "rgba(255,248,224,0.75)", "rgba(255,200,80,0)");
  // Rays turning slowly round the head.
  g.save();
  g.translate(f.x, f.y);
  g.rotate(time * 0.8);
  for (let i = 0; i < 12; i++) {
    g.rotate((Math.PI * 2) / 12);
    const len = 50 + 18 * Math.sin(time * 6 + i * 1.3);
    g.fillStyle = "rgba(255,240,200,0.45)";
    g.beginPath();
    g.moveTo(0, -3);
    g.lineTo(len, 0);
    g.lineTo(0, 3);
    g.closePath();
    g.fill();
  }
  g.restore();
  shaft(g, f, "rgba(255,230,160,0.7)", 9, 6, LEN + 14);
  g.globalCompositeOperation = "source-over";
  shaft(g, f, "#fffaf0", 3.5, 6, LEN + 10);
  head(g, f, "#ffffff", 15, 6.5);
}

/** Anjalikastra: a crescent blade, horns forward, edged with light, its wake two threads of gold. */
function anjalika(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  g.globalCompositeOperation = "lighter";
  glow(g, ...at(f, 4), 44, "rgba(255,226,150,0.6)", "rgba(255,150,40,0)");
  shaft(g, f, "rgba(255,200,97,0.45)", 7, 12, LEN + 10);
  // The wake: two threads winding about the shaft.
  g.lineWidth = 1.4;
  g.strokeStyle = "rgba(255,236,180,0.8)";
  for (const s of [-1, 1]) {
    g.beginPath();
    for (let i = 0; i <= 12; i++) g.lineTo(...at(f, 16 + i * 4.5, s * (2 + i * 0.45) * Math.sin(i * 0.8 - time * 4 * Math.PI)));
    g.stroke();
  }
  g.globalCompositeOperation = "source-over";
  shaft(g, f, "#fff8e4", 3, 8, LEN + 6);
  // The blade: an outer curve behind, an inner one before, meeting at two horns.
  g.beginPath();
  g.moveTo(...at(f, -9, -15));
  g.quadraticCurveTo(...at(f, 23, 0), ...at(f, -9, 15));
  g.quadraticCurveTo(...at(f, 7, 0), ...at(f, -9, -15));
  g.closePath();
  g.fillStyle = "#fffdf4";
  g.fill();
  g.strokeStyle = "#ffc861";
  g.lineWidth = 1.2;
  g.stroke();
}

/** Prajnastra: a clear blue shaft carrying an open, unblinking eye of wisdom. */
function prajna(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  g.globalCompositeOperation = "lighter";
  glow(g, f.x, f.y, 24, "rgba(155,231,255,0.5)", "rgba(155,231,255,0)");
  g.globalCompositeOperation = "source-over";
  shaft(g, f, "#bfefff", 2.4, 12);
  // Clear rays streaming back along the shaft.
  g.strokeStyle = "rgba(230,251,255,0.6)";
  g.lineWidth = 1;
  for (let k = -1; k <= 1; k += 2) {
    const ph = (time * 3) % 1;
    g.beginPath();
    g.moveTo(...at(f, 14 + ph * 10, k * 5));
    g.lineTo(...at(f, 34 + ph * 10, k * 8));
    g.stroke();
  }
  // The eye: an almond across the line of flight, with a dark pupil.
  const [ex, ey] = at(f, 6);
  const ang = Math.atan2(f.dy, f.dx) + Math.PI / 2;
  g.save();
  g.translate(ex, ey);
  g.rotate(ang);
  g.fillStyle = "#f2fdff";
  g.beginPath();
  g.moveTo(-10, 0);
  g.quadraticCurveTo(0, -8, 10, 0);
  g.quadraticCurveTo(0, 8, -10, 0);
  g.fill();
  g.fillStyle = "#1d6f9a";
  g.beginPath();
  g.arc(0, 0, 3.4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(-1, -1, 1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Sauparnastra: Garuda himself, a golden eagle with beating wings and a fiery tail. */
function sauparna(g: CanvasRenderingContext2D, f: Frame, time: number): void {
  g.globalCompositeOperation = "lighter";
  glow(g, ...at(f, 14), 30, "rgba(255,204,77,0.45)", "rgba(255,140,30,0)");
  g.globalCompositeOperation = "source-over";
  // Tail feathers of flame.
  for (let k = -2; k <= 2; k++) {
    g.strokeStyle = k % 2 ? "#ff8a1a" : "#ffcc4d";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(...at(f, 26));
    g.lineTo(...at(f, 44 + Math.abs(k) * -3 + Math.sin(time * 20 + k) * 2, k * 5));
    g.stroke();
  }
  // Wings beating up and down across the line of flight.
  const beat = Math.sin(time * 16);
  g.fillStyle = "#e0a020";
  for (const side of [-1, 1]) {
    const reach = side * (16 + 6 * beat * side);
    g.beginPath();
    g.moveTo(...at(f, 12));
    g.quadraticCurveTo(...at(f, 8, reach * 0.8), ...at(f, 24, reach));
    g.quadraticCurveTo(...at(f, 22, reach * 0.4), ...at(f, 26));
    g.closePath();
    g.fill();
  }
  // Body and head.
  g.fillStyle = "#ffcc4d";
  g.beginPath();
  g.ellipse(...at(f, 16), 12, 4.5, Math.atan2(f.dy, f.dx), 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(...at(f, 5), 4.5, 0, Math.PI * 2);
  g.fill();
  // Hooked beak and an eye.
  g.fillStyle = "#c0461a";
  g.beginPath();
  g.moveTo(...at(f, -4, 1));
  g.lineTo(...at(f, 2, -2.5));
  g.lineTo(...at(f, 3, 2));
  g.closePath();
  g.fill();
  g.fillStyle = "#1a0d05";
  g.beginPath();
  g.arc(...at(f, 5, -1.8), 1.1, 0, Math.PI * 2);
  g.fill();
}

/**
 * Draw a divine arrow. Shards and discs (no `astra`, only `from`) that
 * aren't handled here return false, for the caller to draw.
 */
export function drawAstraArrow(g: CanvasRenderingContext2D, a: Arrow, time: number): boolean {
  const id: AstraId | undefined = a.astra ?? (a.from === "aindra" ? "aindra" : undefined);
  if (!id) return false;
  const f = frameOf(a);
  g.save();
  g.shadowColor = ASTRA[id].glow;
  g.shadowBlur = id === "brahma" ? 0 : 10;
  switch (id) {
    case "agneya": agneya(g, f, time); break;
    case "varuna": varuna(g, f, time); break;
    case "vayavya": vayavya(g, f, time); break;
    case "sammohana": sammohana(g, f, time); break;
    case "naga": naga(g, f, time); break;
    case "aindra": aindra(g, f, !a.astra); break;
    case "narayana": narayana(g, f, time); break;
    case "brahma": brahma(g, f, time); break;
    case "anjalika": anjalika(g, f, time); break;
    case "prajna": prajna(g, f, time); break;
    case "sauparna": sauparna(g, f, time); break;
  }
  g.restore();
  return true;
}
