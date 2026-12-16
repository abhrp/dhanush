import { ASTRA, type AstraDef, type AstraId } from "../../data/astras";
import type { Rng } from "../../engine/rng";
import { SCORCH_RGB, type Fx } from "../fx";
import { GROUND_Y, LOCAL, STAGE_W, aimPointOf } from "../layout";
import type { Arrow, Fighter } from "../sim";

/*
 * Astra spectacle: fireballs, deluges, gales, blinding light, thunder and
 * the Brahmastra's white-out. Effects live here, separate from the rules;
 * the game adds them on sim events and draws them each frame.
 */

type Kind = "fireball" | "deluge" | "gale" | "rays" | "venom" | "bolt" | "glory" | "brahma" | "ring";

interface Effect {
  kind: Kind;
  x: number;
  y: number;
  age: number;
  dur: number;
  color: string;
  /** Lightning path, gale direction, etc. */
  pts?: { x: number; y: number }[];
  dir?: number;
}

interface ScreenFlash {
  color: string;
  alpha: number;
  /** Alpha lost per second. */
  fade: number;
  /** Seconds at full strength before fading. */
  hold: number;
}

const FIRE = ["#fff3b0", "#ffd36b", "#ff9a2a", "#ff6a10", "#e2420c"];
const SMOKE = ["rgba(40,30,28,0.32)", "rgba(60,48,44,0.28)", "rgba(28,22,22,0.35)"];
const WATER = ["#bfe4ff", "#7cc4ff", "#3aa0ff", "#e8f6ff"];
const VENOM = ["#3ddc84", "#9dffb0", "#1e9e58"];
const GOLD = ["#fff6c8", "#ffe08a", "#ffb21a"];

export class AstraFx {
  private effects: Effect[] = [];
  private flashes: ScreenFlash[] = [];
  /** Positions of serpent arrows, for drawing their bodies. */
  private trails = new Map<number, { x: number; y: number }[]>();
  shake = 0;

  constructor(
    private readonly fx: Fx,
    private readonly rng: Rng,
  ) {}

  flash(color: string, alpha: number, fade: number, hold = 0): void {
    this.flashes.push({ color, alpha, fade, hold });
  }

  /** An astra lands at (x, y), on `target` (whose heart may be far away if it missed). */
  burst(id: AstraId, x: number, y: number, target: Fighter, struck: boolean): void {
    const def = ASTRA[id];
    const fx = this.fx;
    const heart = aimPointOf(target.side, target.x);
    switch (id) {
      case "agneya":
        this.add("fireball", x, y, 1.3, def.color);
        fx.burst(x, y, 70, FIRE, { speed: 320, life: 1, size: 5, gravity: -80, glow: true, jitter: 10 });
        fx.burst(x, y - 10, 24, SMOKE, { speed: 70, life: 2.2, size: 14, gravity: -45, grow: 0.6, jitter: 16 });
        fx.stain(x, Math.max(GROUND_Y + 6, Math.min(GROUND_Y + 30, y + 10)), 10, 0.55, 46, SCORCH_RGB);
        this.flash("#ffb060", 0.45, 1.2);
        this.shake = 9;
        break;
      case "varuna":
        this.add("deluge", struck ? heart.x : x, 0, 4, def.color);
        this.add("ring", x, y, 0.9, def.glow);
        fx.burst(x, y, 60, WATER, { speed: 300, life: 1.1, size: 3.5, gravity: 700, dir: -Math.PI / 2, spread: 2.6 });
        this.flash("#7cc4ff", 0.35, 0.9);
        this.shake = 6;
        break;
      case "vayavya":
        this.add("gale", x, y, 1.8, def.color);
        this.add("ring", x, y, 0.8, def.glow);
        fx.burst(x, GROUND_Y - 10, 50, ["rgba(210,180,140,0.6)", "rgba(190,160,120,0.5)"], {
          speed: 420, dir: Math.sign(x - STAGE_W / 2) >= 0 ? 0 : Math.PI, spread: 0.9, life: 1.4, size: 9, gravity: -30,
          grow: 0.8, jitter: 40,
        });
        this.shake = 8;
        break;
      case "sammohana":
        this.add("rays", x, y, 1.8, def.glow);
        fx.burst(x, y, 80, ["#ffffff", "#e9d8ff", "#cbb2ff"], { speed: 360, life: 1.2, size: 3.5, gravity: 0, glow: true });
        this.flash("#ffffff", 1, 0.55, 0.35); // blinding
        this.shake = 4;
        break;
      case "naga":
        this.add("venom", x, y, 1, def.color);
        fx.burst(x, y, 40, VENOM, { speed: 240, life: 0.9, size: 3.5, gravity: 500, glow: true });
        break;
      case "aindra":
        fx.burst(x, y, 24, GOLD, { speed: 220, life: 0.5, size: 3, gravity: 0, glow: true });
        break;
      case "narayana":
        this.add("glory", heart.x, 70, 2.6, def.color);
        this.add("fireball", x, y, 1.0, def.color);
        fx.burst(x, y, 50, FIRE.concat(GOLD), { speed: 300, life: 0.9, size: 4.5, gravity: -60, glow: true });
        this.flash("#ffd36b", 0.4, 1);
        this.shake = 8;
        break;
      case "brahma":
        this.add("brahma", x, y, 3.2, def.color);
        fx.burst(x, y, 140, ["#ffffff", ...GOLD], { speed: 600, life: 2, size: 5, gravity: -40, glow: true, jitter: 20 });
        fx.burst(x, y, 50, SMOKE, { speed: 160, life: 3, size: 20, gravity: -60, grow: 0.8, jitter: 40 });
        fx.stain(x, GROUND_Y + 14, 20, 0.7, 120, SCORCH_RGB);
        this.flash("#ffffff", 1, 0.9, 0.35);
        this.flash("#ffe08a", 0.5, 0.35, 0.6);
        this.shake = 18;
        break;
    }
  }

  /** Aindrastra multiplies with a thunderbolt from the sky. */
  split(x: number, y: number): void {
    const pts = [{ x: x + (this.rng() - 0.5) * 120, y: -10 }];
    const n = 9;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      pts.push({
        x: pts[0].x + (x - pts[0].x) * t + (i < n ? (this.rng() - 0.5) * 40 : 0),
        y: -10 + (y + 10) * t,
      });
    }
    const e = this.add("bolt", x, y, 0.5, "#ffffff");
    e.pts = pts;
    this.fx.burst(x, y, 40, GOLD.concat("#ffffff"), { speed: 260, life: 0.6, size: 3, gravity: 0, glow: true });
    this.flash("#ffffff", 0.7, 2.2);
    this.shake = 7;
  }

  /** A Narayanastra disc lands. */
  discLands(x: number, y: number): void {
    this.add("fireball", x, y, 0.6, "#ffb21a");
    this.fx.burst(x, y, 18, FIRE, { speed: 200, life: 0.6, size: 3.5, gravity: -60, glow: true });
    if (y >= GROUND_Y - 2) this.fx.stain(x, GROUND_Y + 8 + this.rng() * 20, 5, 0.45, 16, SCORCH_RGB);
    this.shake = Math.max(this.shake, 4);
  }

  /** Ongoing effects on an afflicted fighter: flames, dripping string, trance. */
  afflict(f: Fighter, dt: number, time: number): void {
    if (!f.afflicted || (f.stun <= 0 && f.disarm <= 0)) return;
    const chance = (perSecond: number) => this.rng() < perSecond * dt;
    const chest = aimPointOf(f.side, f.x);
    if (f.afflicted === "agneya" && chance(40)) {
      this.fx.burst(f.x + (this.rng() - 0.5) * 70, GROUND_Y - 40 - this.rng() * 50, 1, FIRE, {
        speed: 40, dir: -Math.PI / 2, spread: 0.6, life: 0.6, size: 6, gravity: -120, glow: true,
      });
    }
    if (f.afflicted === "varuna" && chance(14)) {
      this.fx.burst(chest.x - f.facing * 12, chest.y - 10, 1, WATER, { dir: Math.PI / 2, spread: 0.2, speed: 30, life: 1, size: 2.5 });
    }
    if (f.afflicted === "sammohana" && chance(10)) {
      const a = time * 3 + this.rng() * 6;
      const head = { x: f.x + f.facing * LOCAL.head.x, y: GROUND_Y + LOCAL.head.y - 18 };
      this.fx.burst(head.x + Math.cos(a) * 16, head.y + Math.sin(a) * 5, 1, ["#ffffff", "#e9d8ff"], {
        speed: 8, life: 0.8, size: 3, gravity: -10, glow: true,
      });
    }
  }

  /** Glow trails behind divine arrows, and serpent bodies. */
  trail(a: Arrow, dt: number): void {
    const from = a.from;
    if (!from) return;
    const def = ASTRA[from];
    if (from === "naga") {
      const t = this.trails.get(a.id) ?? [];
      t.push({ x: a.x, y: a.y });
      if (t.length > 22) t.shift();
      this.trails.set(a.id, t);
    }
    const rate = from === "aindra" && !a.astra ? 30 : 90;
    if (this.rng() > rate * dt) return;
    const colors =
      from === "agneya" || from === "narayana" ? FIRE : from === "varuna" ? WATER : from === "naga" ? VENOM : [def.glow, def.color];
    this.fx.burst(a.x, a.y, 1, colors, {
      speed: 30, life: from === "brahma" ? 0.9 : 0.5, size: from === "brahma" ? 7 : 4,
      gravity: from === "varuna" ? 300 : -40, glow: true, jitter: 2,
    });
  }

  /** Forget trails of arrows that are gone. */
  prune(alive: readonly Arrow[]): void {
    if (!this.trails.size) return;
    const ids = new Set(alive.map((a) => a.id));
    for (const id of this.trails.keys()) if (!ids.has(id)) this.trails.delete(id);
  }

  /** dt: game time (slowed in the ending); realDt: wall time, for screen flashes. */
  update(dt: number, realDt = dt): void {
    for (const e of this.effects) {
      e.age += dt;
      if (e.kind === "deluge" && e.age < e.dur - 0.6 && this.rng() < dt * 30) {
        // Rain landing around the target.
        const x = e.x + (this.rng() - 0.5) * 180;
        this.fx.burst(x, GROUND_Y + this.rng() * 30, 3, WATER, { speed: 90, dir: -Math.PI / 2, spread: 1.6, life: 0.4, size: 2, gravity: 600 });
      }
    }
    this.effects = this.effects.filter((e) => e.age < e.dur);
    for (const f of this.flashes) {
      if (f.hold > 0) f.hold -= realDt;
      else f.alpha -= f.fade * realDt;
    }
    this.flashes = this.flashes.filter((f) => f.alpha > 0);
    this.shake = Math.max(0, this.shake - realDt * 25);
  }

  /** Effects in the world (inside the camera). */
  renderWorld(g: CanvasRenderingContext2D, time: number): void {
    for (const e of this.effects) {
      const t = e.age / e.dur;
      g.save();
      switch (e.kind) {
        case "fireball": {
          const r = 90 * easeOut(Math.min(1, e.age / 0.35)) * (e.dur < 1 ? 0.45 : 1);
          const a = 1 - t;
          g.globalCompositeOperation = "lighter";
          const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
          grad.addColorStop(0, `rgba(255,250,220,${a})`);
          grad.addColorStop(0.35, `rgba(255,190,80,${0.9 * a})`);
          grad.addColorStop(0.7, `rgba(240,90,20,${0.6 * a})`);
          grad.addColorStop(1, "rgba(200,40,10,0)");
          g.fillStyle = grad;
          g.beginPath();
          g.arc(e.x, e.y, r, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case "ring": {
          g.strokeStyle = e.color;
          g.globalAlpha = 1 - t;
          g.lineWidth = 4 * (1 - t) + 1;
          g.beginPath();
          g.arc(e.x, e.y, 20 + 140 * easeOut(t), 0, Math.PI * 2);
          g.stroke();
          break;
        }
        case "deluge": {
          const a = Math.min(1, e.age / 0.3, (e.dur - e.age) / 0.6);
          // A dark cloud over him, and sheets of rain.
          g.fillStyle = `rgba(30,40,70,${0.75 * a})`;
          for (let i = -2; i <= 2; i++) {
            g.beginPath();
            g.ellipse(e.x + i * 38, 70 + Math.abs(i) * 6, 52, 26, 0, 0, Math.PI * 2);
            g.fill();
          }
          g.strokeStyle = `rgba(170,215,255,${0.6 * a})`;
          g.lineWidth = 1.5;
          g.beginPath();
          for (let i = 0; i < 60; i++) {
            const rx = e.x - 100 + ((i * 37.3) % 200);
            const ry = 90 + ((time * 900 + i * 53) % (GROUND_Y - 90));
            g.moveTo(rx, ry);
            g.lineTo(rx - 3, ry + 18);
          }
          g.stroke();
          g.fillStyle = `rgba(58,160,255,${0.12 * a})`;
          g.fillRect(e.x - 110, 90, 220, GROUND_Y - 90);
          break;
        }
        case "gale": {
          const a = Math.min(1, (e.dur - e.age) / 0.6);
          g.strokeStyle = `rgba(235,245,240,${0.55 * a})`;
          g.lineWidth = 2;
          g.beginPath();
          for (let i = 0; i < 26; i++) {
            const y = 60 + ((i * 97) % (GROUND_Y - 60));
            const x = ((time * 1400 + i * 211) % (STAGE_W + 300)) - 150;
            g.moveTo(x, y);
            g.lineTo(x + 60 + (i % 3) * 30, y - 2);
          }
          g.stroke();
          // Swirls where it struck.
          g.strokeStyle = `rgba(255,255,255,${0.7 * a})`;
          for (let k = 0; k < 3; k++) {
            g.beginPath();
            for (let s = 0; s < 40; s++) {
              const ang = s * 0.35 + time * 8 + k * 2.1;
              const rr = 6 + s * 1.6 * (0.5 + t);
              const px = e.x + Math.cos(ang) * rr;
              const py = e.y - 20 + Math.sin(ang) * rr * 0.6;
              if (s === 0) g.moveTo(px, py);
              else g.lineTo(px, py);
            }
            g.stroke();
          }
          break;
        }
        case "rays": {
          const a = 1 - t;
          g.globalCompositeOperation = "lighter";
          g.translate(e.x, e.y);
          g.rotate(time * 0.6);
          for (let i = 0; i < 16; i++) {
            g.rotate((Math.PI * 2) / 16);
            const len = 200 + 500 * easeOut(Math.min(1, e.age / 0.4));
            const grad = g.createLinearGradient(0, 0, len, 0);
            grad.addColorStop(0, `rgba(255,255,255,${0.8 * a})`);
            grad.addColorStop(1, "rgba(233,216,255,0)");
            g.fillStyle = grad;
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(len, -14);
            g.lineTo(len, 14);
            g.closePath();
            g.fill();
          }
          break;
        }
        case "venom": {
          const a = 1 - t;
          g.strokeStyle = `rgba(61,220,132,${a})`;
          g.lineWidth = 3;
          // A serpent coiling once around the point of impact.
          g.beginPath();
          for (let s = 0; s <= 60; s++) {
            const ang = (s / 60) * Math.PI * 4 + time * 5;
            const rr = 34 * (1 - s / 70) * (0.6 + 0.4 * easeOut(t));
            const px = e.x + Math.cos(ang) * rr;
            const py = e.y + Math.sin(ang) * rr * 0.5;
            if (s === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.stroke();
          break;
        }
        case "bolt": {
          const flicker = Math.sin(e.age * 70) > -0.3 ? 1 : 0.3;
          g.globalCompositeOperation = "lighter";
          for (const [w, c] of [[9, `rgba(180,200,255,${0.35 * (1 - t) * flicker})`], [3, `rgba(255,255,255,${(1 - t) * flicker})`]] as const) {
            g.strokeStyle = c;
            g.lineWidth = w;
            g.lineJoin = "round";
            g.beginPath();
            e.pts!.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
            g.stroke();
          }
          break;
        }
        case "glory": {
          const a = Math.min(1, e.age / 0.3, (e.dur - e.age) / 0.8);
          g.globalCompositeOperation = "lighter";
          const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, 160);
          grad.addColorStop(0, `rgba(255,240,180,${0.8 * a})`);
          grad.addColorStop(0.5, `rgba(255,178,26,${0.35 * a})`);
          grad.addColorStop(1, "rgba(255,120,0,0)");
          g.fillStyle = grad;
          g.fillRect(e.x - 160, e.y - 160, 320, 320);
          break;
        }
        case "brahma": {
          // A pillar of light, and a shockwave rolling over the field.
          const a = Math.min(1, (e.dur - e.age) / 1.2);
          g.globalCompositeOperation = "lighter";
          const w = 50 + 40 * Math.sin(e.age * 20) * (1 - t);
          const grad = g.createLinearGradient(e.x - w, 0, e.x + w, 0);
          grad.addColorStop(0, "rgba(255,224,138,0)");
          grad.addColorStop(0.5, `rgba(255,255,240,${a})`);
          grad.addColorStop(1, "rgba(255,224,138,0)");
          g.fillStyle = grad;
          g.fillRect(e.x - w, 0, w * 2, GROUND_Y + 10);
          g.globalCompositeOperation = "source-over";
          const r = 1300 * easeOut(Math.min(1, e.age / 1.8));
          g.strokeStyle = `rgba(255,240,200,${0.8 * a})`;
          g.lineWidth = 10 * a + 1;
          g.beginPath();
          g.ellipse(e.x, e.y, r, r * 0.45, 0, 0, Math.PI * 2);
          g.stroke();
          break;
        }
      }
      g.restore();
    }
  }

  /** Serpent bodies and divine arrows. Replaces the plain arrow for divine ones. */
  renderArrow(g: CanvasRenderingContext2D, a: Arrow, time: number, plain: () => void): void {
    const from = a.from;
    if (!from) return plain();
    const def = ASTRA[from];
    const angle = Math.atan2(a.vy, a.vx);
    g.save();
    if (from === "narayana" && !a.astra) {
      // A spinning disc of fire.
      g.translate(a.x, a.y);
      g.rotate(time * 18);
      g.shadowColor = def.glow;
      g.shadowBlur = 16;
      g.strokeStyle = "#ffe08a";
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(0, 0, 9, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const k = (i / 8) * Math.PI * 2;
        g.moveTo(Math.cos(k) * 9, Math.sin(k) * 9);
        g.lineTo(Math.cos(k) * 14, Math.sin(k) * 14);
      }
      g.stroke();
      g.restore();
      return;
    }
    if (from === "naga") {
      const t = this.trails.get(a.id);
      if (t && t.length > 2) {
        g.strokeStyle = def.color;
        g.lineCap = "round";
        for (let i = 1; i < t.length; i++) {
          const k = i / t.length;
          const wob = Math.sin(time * 18 - i * 0.9) * 5 * k;
          const nx = -(t[i].y - t[i - 1].y);
          const ny = t[i].x - t[i - 1].x;
          const nl = Math.hypot(nx, ny) || 1;
          g.lineWidth = 1 + 5 * k;
          g.beginPath();
          g.moveTo(t[i - 1].x, t[i - 1].y);
          g.lineTo(t[i].x + (nx / nl) * wob, t[i].y + (ny / nl) * wob);
          g.stroke();
        }
      }
    }
    g.shadowColor = def.glow;
    g.shadowBlur = from === "brahma" ? 30 : 14;
    if (a.astra) {
      // The astra itself burns brighter than its shards.
      g.globalCompositeOperation = "lighter";
      g.fillStyle = def.glow;
      g.beginPath();
      g.arc(a.x, a.y, from === "brahma" ? 14 : 7, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = "source-over";
    }
    plain();
    g.strokeStyle = def.color;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(a.x - Math.cos(angle) * 30, a.y - Math.sin(angle) * 30);
    g.stroke();
    g.restore();
  }

  /** Full-screen flashes (outside the camera). */
  renderScreen(g: CanvasRenderingContext2D, w: number, h: number): void {
    for (const f of this.flashes) {
      g.globalAlpha = Math.min(1, f.alpha);
      g.fillStyle = f.color;
      g.fillRect(0, 0, w, h);
    }
    g.globalAlpha = 1;
  }

  clear(): void {
    this.effects = [];
    this.flashes = [];
    this.trails.clear();
    this.shake = 0;
  }

  private add(kind: Kind, x: number, y: number, dur: number, color: string): Effect {
    const e: Effect = { kind, x, y, age: 0, dur, color };
    this.effects.push(e);
    return e;
  }
}

/**
 * The invocation guide: a ring on the enemy's heart whose inner circle is
 * the tolerance, filling as the mantra gathers, and a marker where the
 * arrow would pass.
 */
export function drawInvocation(
  g: CanvasRenderingContext2D,
  def: AstraDef,
  heart: { x: number; y: number },
  closest: { x: number; y: number } | null,
  progress: number,
  aligned: boolean,
  invoked: boolean,
  shoulder: { x: number; y: number },
  time: number,
): void {
  g.save();
  // Aura around the archer, growing with the mantra.
  const pulse = invoked ? 0.5 + 0.5 * Math.sin(time * 18) : 0;
  const auraR = 30 + 40 * progress + 10 * pulse;
  g.globalCompositeOperation = "lighter";
  const aura = g.createRadialGradient(shoulder.x, shoulder.y, 0, shoulder.x, shoulder.y, auraR);
  aura.addColorStop(0, hexA(def.glow, 0.15 + 0.45 * progress + 0.2 * pulse));
  aura.addColorStop(1, hexA(def.color, 0));
  g.fillStyle = aura;
  g.beginPath();
  g.arc(shoulder.x, shoulder.y, auraR, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = "source-over";

  // Where the arrow would pass, and how far that is from true.
  if (closest && !aligned) {
    g.strokeStyle = "rgba(255,255,255,0.45)";
    g.lineWidth = 1;
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(closest.x, closest.y);
    g.lineTo(heart.x, heart.y);
    g.stroke();
    g.setLineDash([]);
  }
  if (closest) {
    g.fillStyle = aligned ? def.glow : "rgba(255,255,255,0.8)";
    g.beginPath();
    g.moveTo(closest.x, closest.y - 4);
    g.lineTo(closest.x + 4, closest.y);
    g.lineTo(closest.x, closest.y + 4);
    g.lineTo(closest.x - 4, closest.y);
    g.closePath();
    g.fill();
  }

  // Tolerance circle: the arrow's path must pass inside it.
  g.strokeStyle = aligned ? def.glow : hexA(def.color, 0.7);
  g.lineWidth = aligned ? 2 : 1.2;
  g.beginPath();
  g.arc(heart.x, heart.y, def.tolerance, 0, Math.PI * 2);
  g.stroke();

  // Mantra ring.
  const R = 26;
  g.strokeStyle = "rgba(255,255,255,0.18)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(heart.x, heart.y, R, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = invoked ? "#ffffff" : def.color;
  g.shadowColor = def.glow;
  g.shadowBlur = invoked ? 18 : 6;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(heart.x, heart.y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  g.stroke();
  g.shadowBlur = 0;
  // Turning marks, like a yantra.
  g.strokeStyle = hexA(def.glow, 0.6);
  g.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const k = time * (aligned ? 1.5 : 0.4) + (i * Math.PI) / 4;
    g.beginPath();
    g.moveTo(heart.x + Math.cos(k) * (R + 4), heart.y + Math.sin(k) * (R + 4));
    g.lineTo(heart.x + Math.cos(k) * (R + 9), heart.y + Math.sin(k) * (R + 9));
    g.stroke();
  }
  g.restore();
}

/** The astra's name, top centre, while it is being invoked or as it flies. */
export function drawAstraTitle(
  g: CanvasRenderingContext2D,
  def: AstraDef,
  hint: string,
  alpha: number,
): void {
  g.save();
  g.globalAlpha = alpha;
  g.textAlign = "center";
  g.shadowColor = def.glow;
  g.shadowBlur = 12;
  g.fillStyle = def.glow;
  g.font = "600 22px Palatino, 'Palatino Linotype', serif";
  g.fillText(`${def.devanagari}  ·  ${def.name}`, STAGE_W / 2, 104);
  g.shadowBlur = 0;
  g.font = "500 12px system-ui, sans-serif";
  g.fillStyle = "rgba(246,236,216,0.85)";
  g.fillText(hint, STAGE_W / 2, 124);
  g.restore();
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

