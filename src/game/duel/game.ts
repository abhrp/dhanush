import { ARCHERS, type ArcherDef } from "../data/archers";
import { difficultyFor, type Difficulty } from "../data/difficulty";
import type { DuelDef } from "../data/duels";
import { KEYS } from "../engine/input";
import { createRng, randomSeed } from "../engine/rng";
import type { Game, GameContext } from "../engine/types";
import { AiArcher } from "./ai";
import { tracePath } from "./ballistics";
import { Fx } from "./fx";
import type { SoundName, SoundSink } from "./sfx";
import { GROUND_Y, LOCAL, STAGE_W, aimPointOf, shoulderOf, type Side } from "./layout";
import { drawBackground } from "./render/background";
import { bodyPointToWorld, drawArrowShape, drawBodyArrows, drawFighter } from "./render/fighter";
import { DuelSim, NOCK_TIME, opponentOf, speedForPower } from "./sim";
import { createSway, swayOffset, tremor, updateSway, type SwayState } from "./sway";
import { createWind } from "./wind";

export interface DuelStats {
  shots: number;
  hits: number;
  taken: number;
  seconds: number;
}

/** Events the duel sends to the React UI. */
export type DuelEvent =
  | { type: "score"; player: number; enemy: number }
  | { type: "end"; winner: Side; stats: DuelStats };

export interface DuelOptions {
  duel: DuelDef;
  /** Override the duel's difficulty slot (dev / testing). */
  slot?: number;
  seed?: number;
  sound?: SoundSink;
}

/** Drag this far (logical px) for a full draw. */
const FULL_DRAW = 170;
/** Shorter drags are treated as a cancelled shot. */
const MIN_DRAW = 14;
/** Allowed launch angles for the player (world radians). */
const MIN_ANGLE = (-85 * Math.PI) / 180;
const MAX_ANGLE = (25 * Math.PI) / 180;
/** Keyboard draw: seconds to reach full power, aim speed in rad/s. */
const KEY_DRAW_TIME = 0.9;
/**
 * Seconds to bring the string to full draw with the mouse/touch. Power
 * can't build faster than this, and only once an arrow is nocked, so a
 * quick flick gives a weak shot (the AI obeys the same rule).
 */
const DRAW_TIME = 0.5;
const KEY_AIM_SPEED = 1.2;
const SLOW_MO = 0.3;
const END_DELAY = 1.8; // real seconds of slow-mo before the result screen

type Aim =
  | { mode: "pointer"; ax: number; ay: number }
  | { mode: "keys" };

export interface DuelGame extends Game<DuelEvent> {
  configure(options: Partial<DuelOptions>): void;
  /** Driving input from on-screen buttons: -1 left, 0 stop, 1 right. */
  setMove(dir: number): void;
}

export function createDuelGame(initial: DuelOptions): DuelGame {
  let options = initial;
  let difficulty: Difficulty;
  let looks: Record<Side, ArcherDef>;
  let sim: DuelSim;
  let ai: AiArcher;
  let fx: Fx;
  let aim: Aim | null = null;
  let keyAngle = -0.45;
  let keyPower = 0;
  /** How far the string has been drawn by time (0–1), for the current draw. */
  let drawn = 0;
  let queued: { angle: number; speed: number } | null = null;
  let prevPointerDown = false;
  let touchMove = 0;
  let sway: SwayState = createSway();
  /** Intended aim before sway, for the current draw. */
  let intended: { angle: number; power: number } | null = null;
  let dustTimer = 0;
  let dripTimer = 0;
  let shake = 0;
  let flash = 0;
  let endTimer = 0;
  let ended = false;
  let time = 0;
  let drift = 0;
  const wasDrawing: Record<Side, boolean> = { player: false, enemy: false };
  /** After the death call, the slow-motion ending plays in silence. */
  let silenced = false;

  /** Stereo position for a world x: left speaker for Arjuna's side. */
  function play(name: SoundName, x: number = STAGE_W / 2): void {
    if (silenced) return;
    options.sound?.play(name, ((x / STAGE_W) * 2 - 1) * 0.7);
  }

  /** Creak when either archer starts drawing. */
  function listenForDraws(): void {
    for (const f of Object.values(sim.fighters)) {
      const drawing = f.draw !== null && f.draw.power > 0.05;
      if (drawing && !wasDrawing[f.side]) play("draw", f.x);
      wasDrawing[f.side] = drawing;
    }
  }

  function clampAngle(a: number): number {
    return Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, a));
  }

  /** Current draw from the pointer: pull back from where you pressed. */
  function pointerDraw(ax: number, ay: number, px: number, py: number) {
    const dx = ax - px;
    const dy = ay - py;
    const len = Math.hypot(dx, dy);
    let angle = Math.atan2(dy, dx);
    if (dx < 0) angle = dy < 0 ? MIN_ANGLE : MAX_ANGLE; // pulled forward: pin to the nearest limit
    return { angle: clampAngle(angle), power: Math.min(1, len / FULL_DRAW), len };
  }

  function release(angle: number, power: number): void {
    const speed = speedForPower(power);
    if (!sim.fire("player", angle, speed)) queued = { angle, speed };
  }

  function updatePlayer(dt: number, ctx: GameContext<DuelEvent>): void {
    const { input } = ctx;
    const me = sim.fighters.player;
    const p = input.pointer;
    const pressed = p.down && !prevPointerDown;
    const released = !p.down && prevPointerDown;
    prevPointerDown = p.down;

    if (queued && sim.fire("player", queued.angle, queued.speed)) queued = null;

    // Drive: keyboard or on-screen buttons.
    me.move = input.axis(KEYS.LEFT, KEYS.RIGHT) || touchMove;

    // Start a draw: pointer on the left part of the field, or Space.
    if (!aim && pressed && p.x < STAGE_W * 0.6) aim = { mode: "pointer", ax: p.x, ay: p.y };
    if (!aim && input.wasPressed("Space")) {
      aim = { mode: "keys" };
      keyPower = 0;
    }

    let letGo = false;
    if (aim?.mode === "pointer") {
      const d = pointerDraw(aim.ax, aim.ay, p.x, p.y);
      if (me.nock <= 0 && d.len >= MIN_DRAW) drawn = Math.min(1, drawn + dt / DRAW_TIME);
      intended = d.len >= MIN_DRAW ? { angle: d.angle, power: Math.min(d.power, drawn) } : null;
      letGo = released;
    } else if (aim?.mode === "keys") {
      keyAngle = clampAngle(keyAngle + input.axis(KEYS.DOWN, KEYS.UP) * -KEY_AIM_SPEED * dt);
      if (me.nock <= 0) keyPower = Math.min(1, keyPower + dt / KEY_DRAW_TIME);
      intended = { angle: keyAngle, power: keyPower };
      letGo = !input.isDown("Space");
    } else {
      intended = null;
    }

    // The arm tires while drawing; the bow, preview and arrow use the swayed aim.
    updateSway(sway, dt, intended !== null, intended?.power ?? 0);
    me.draw = intended
      ? { angle: clampAngle(intended.angle + swayOffset(sway, intended.power, time)), power: intended.power }
      : null;
    if (letGo) {
      if (me.draw && me.draw.power > 0.05) release(me.draw.angle, me.draw.power); // barely drawn: no shot
      drawn = 0;
      aim = null;
      intended = null;
      me.draw = null;
    }
  }

  function onSimEvents(ctx: GameContext<DuelEvent>): void {
    for (const e of sim.drain()) {
      if (e.type === "score") ctx.emit(e);
      if (e.type === "shot") play("shoot", sim.fighters[e.side].x);
      if (e.type === "clash") {
        play("clash", e.x);
        fx.burst(e.x, e.y, 26, ["#fff6d8", "#ffd36b", "#ffffff"], { speed: 260, life: 0.35, size: 2.2, gravity: 150 });
        fx.burst(e.x, e.y, 6, ["#d9c7a3", "#8a5a32"], { speed: 120, life: 0.9, size: 3.5, gravity: 600 });
        shake = Math.max(shake, 3);
      }
      if (e.type === "won") {
        play(e.winner === "player" ? "victory" : "defeat");
        silenced = true; // stray arrows landing in slow motion stay quiet
        // The fallen archer: a heavier spray, and a pool spreading under the chariot.
        const loser = sim.fighters[opponentOf(e.winner)];
        const chest = aimPointOf(loser.side, loser.x);
        fx.burst(chest.x, chest.y, 40, BLOOD, {
          dir: -Math.PI / 2 - loser.facing * 0.6, spread: 1.6, speed: 220, gravity: 900, life: 3, size: 3.2,
          stainBand: [GROUND_Y + 2, GROUND_Y + 40],
        });
        fx.stain(loser.x - loser.facing * 30, GROUND_Y + 10, 4, 0.6, 34);
        flash = 1;
        shake = 10;
      }
      if (e.type === "hit") {
        const back = e.angle + Math.PI;
        play(e.zone === "body" ? "hitBody" : e.zone === "chariot" ? "hitWood" : "hitGround", e.x);
        if (e.zone === "body") {
          // Blood: most carries on along the arrow's path, some splashes back.
          const stainBand: [number, number] = [GROUND_Y - 2, GROUND_Y + 45];
          fx.burst(e.x, e.y, 24, BLOOD, { dir: e.angle, spread: 1.1, speed: 260, gravity: 900, life: 3, size: 3, stainBand });
          fx.burst(e.x, e.y, 10, BLOOD, { dir: back, spread: 1.4, speed: 120, gravity: 900, life: 3, size: 2.5, stainBand });
          fx.burst(e.x, e.y, 6, ["#fff1c1"], { dir: back, spread: 1.8, speed: 200, life: 0.15, size: 2 });
          shake = Math.max(shake, 6);
        } else if (e.zone === "chariot") {
          fx.burst(e.x, e.y, 10, ["#8a5a32", "#c08a58", "#e3b53c"], { dir: back, spread: 1.4, speed: 150 });
          shake = Math.max(shake, 2);
        } else {
          fx.burst(e.x, e.y, 12, ["rgba(200,160,110,0.8)", "rgba(160,120,80,0.7)"], {
            dir: -Math.PI / 2, spread: 1.6, speed: 90, gravity: 200, size: 4,
          });
        }
      }
    }
  }

  /** Fresh wounds keep dripping for a few seconds. */
  function bleed(dt: number): void {
    dripTimer -= dt;
    if (dripTimer > 0) return;
    dripTimer = 0.35;
    for (const s of sim.stuck) {
      if (s.zone !== "body" || s.on === "ground" || sim.time - s.at > 6) continue;
      const f = sim.fighters[s.on];
      const p = bodyPointToWorld(f, s.dx, s.y + 6, sim.time);
      fx.burst(p.x, p.y, 1, BLOOD, {
        dir: Math.PI / 2, spread: 0.3, speed: 30, gravity: 900, life: 3, size: 2.2,
        stainBand: [GROUND_Y + 2, GROUND_Y + 20],
      });
    }
  }

  /** Dust from the wheels of moving chariots. */
  function kickUpDust(dt: number): void {
    dustTimer -= dt;
    if (dustTimer > 0) return;
    dustTimer = 0.06;
    for (const f of Object.values(sim.fighters)) {
      if (Math.abs(f.vx) < 40) continue;
      const wheelX = f.x + f.facing * LOCAL.wheel.x;
      fx.burst(wheelX - Math.sign(f.vx) * 20, GROUND_Y - 4, 2, ["rgba(196,150,100,0.55)", "rgba(170,125,80,0.45)"], {
        dir: Math.sign(f.vx) > 0 ? Math.PI + 0.4 : -0.4, spread: 0.8, speed: 70, gravity: -20, life: 0.7, size: 6,
      });
    }
  }

  function drawPreview(g: CanvasRenderingContext2D): void {
    const draw = sim.fighters.player.draw;
    if (!draw) return;
    const s = shoulderOf("player", sim.fighters.player.x);
    const pts = tracePath(s.x, s.y, draw.angle, speedForPower(draw.power), sim.air, difficulty.previewTime, 1 / 60, GROUND_Y);
    // Dots warm toward red as the arm starts to tremble.
    const shake = tremor(sway, draw.power);
    const gb = Math.round(244 - 150 * shake);
    for (let i = 3; i < pts.length; i += 3) {
      const fade = 1 - i / pts.length;
      g.fillStyle = `rgba(255,${gb},${Math.round(214 - 150 * shake)},${0.75 * fade})`;
      g.beginPath();
      g.arc(pts[i].x, pts[i].y, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }

  function drawDragGuide(g: CanvasRenderingContext2D, ctx: GameContext<DuelEvent>): void {
    if (aim?.mode !== "pointer") return;
    const { x, y } = ctx.input.pointer;
    g.strokeStyle = "rgba(255,244,214,0.35)";
    g.lineWidth = 1.5;
    g.setLineDash([4, 5]);
    g.beginPath();
    g.moveTo(aim.ax, aim.ay);
    g.lineTo(x, y);
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = "rgba(255,244,214,0.6)";
    g.beginPath();
    g.arc(aim.ax, aim.ay, 7, 0, Math.PI * 2);
    g.stroke();
  }

  function drawNockRing(g: CanvasRenderingContext2D): void {
    const me = sim.fighters.player;
    if (me.nock <= 0 || sim.winner) return;
    const s = shoulderOf("player", me.x);
    g.strokeStyle = "rgba(255,244,214,0.7)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(s.x, s.y - 52, 7, -Math.PI / 2, -Math.PI / 2 + (1 - me.nock / NOCK_TIME) * Math.PI * 2);
    g.stroke();
  }

  return {
    configure(next) {
      options = { ...options, ...next };
    },

    setMove(dir) {
      touchMove = Math.max(-1, Math.min(1, dir));
    },

    reset() {
      const { duel } = options;
      difficulty = difficultyFor(options.slot ?? duel.slot);
      looks = { player: ARCHERS[duel.player], enemy: ARCHERS[duel.opponent] };
      const rng = createRng(options.seed ?? randomSeed());
      sim = new DuelSim(undefined, createWind(difficulty.wind, difficulty.gusting, rng));
      ai = new AiArcher(sim, "enemy", difficulty, rng);
      fx = new Fx(rng);
      aim = null;
      queued = null;
      keyPower = 0;
      drawn = 0;
      intended = null;
      sway = createSway(rng() * Math.PI * 2);
      shake = 0;
      flash = 0;
      endTimer = 0;
      ended = false;
      silenced = false;
      wasDrawing.player = false;
      wasDrawing.enemy = false;
    },

    update(dt, ctx) {
      time += dt;
      const scaled = sim.winner ? dt * SLOW_MO : dt;
      if (!sim.winner) updatePlayer(dt, ctx);
      else {
        aim = null;
        prevPointerDown = ctx.input.pointer.down;
        sim.fighters.player.move = 0;
      }
      ai.update(scaled);
      listenForDraws();
      sim.step(scaled);
      onSimEvents(ctx);
      fx.update(scaled);
      drift += sim.air.wind * scaled * 0.9;
      kickUpDust(scaled);
      bleed(scaled);
      shake = Math.max(0, shake - dt * 30);
      flash = Math.max(0, flash - dt * 2.5);

      if (sim.winner && !ended) {
        endTimer += dt;
        if (endTimer >= END_DELAY) {
          ended = true;
          const p = sim.fighters.player;
          const e = sim.fighters.enemy;
          ctx.emit({
            type: "end",
            winner: sim.winner,
            stats: { shots: p.shots, hits: p.score, taken: e.score, seconds: sim.time },
          });
        }
      }
    },

    render(g, ctx) {
      g.save();
      // Camera: shake on impacts; slow push-in on the defeated archer.
      if (shake > 0) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      if (sim.winner) {
        const loser = sim.fighters[sim.winner === "player" ? "enemy" : "player"];
        const z = 1 + 0.35 * easeOut(Math.min(1, endTimer / 1.2));
        const fx0 = loser.x;
        const fy0 = GROUND_Y - 110;
        g.translate(fx0, fy0);
        g.scale(z, z);
        g.translate(-fx0, -fy0);
      }

      const wind = sim.air.wind;
      drawBackground(g, time, drift, wind);

      fx.renderStains(g);
      for (const s of sim.stuck) {
        if (s.on === "ground") drawArrowShape(g, s.dx, s.y, s.angle, "#888", 38, 8);
      }
      drawFighter(g, sim.fighters.enemy, looks.enemy, time, wind, sim.time);
      drawFighter(g, sim.fighters.player, looks.player, time, wind, sim.time);
      for (const side of ["enemy", "player"] as const) {
        const f = sim.fighters[side];
        const shooter = looks[opponentOf(side)];
        for (const s of sim.stuck) {
          if (s.on === side && s.zone === "chariot") drawArrowShape(g, f.x + s.dx, s.y, s.angle, shooter.banner, 38, 7);
        }
        drawBodyArrows(g, f, sim.stuck.filter((s) => s.on === side && s.zone === "body"), shooter.banner, sim.time);
      }
      for (const a of sim.arrows) {
        drawArrowShape(g, a.x, a.y, Math.atan2(a.vy, a.vx), looks[a.side].banner);
      }
      fx.render(g);
      drawPreview(g);
      drawDragGuide(g, ctx);
      drawNockRing(g);
      g.restore();

      drawWindGauge(g, wind, sim.wind.peak);

      if (flash > 0) {
        g.fillStyle = `rgba(255,245,220,${flash * 0.6})`;
        g.fillRect(0, 0, ctx.width, ctx.height);
      }
    },
  };
}

/** Wind gauge, top centre under the pause button: arrow length ∝ strength. */
function drawWindGauge(g: CanvasRenderingContext2D, wind: number, peak: number): void {
  const cx = STAGE_W / 2;
  const cy = 64;
  g.font = "600 10px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillStyle = "rgba(246,236,216,0.75)";
  if (peak === 0) {
    g.fillText("CALM", cx, cy + 4);
    return;
  }
  g.fillText("WIND", cx, cy - 8);
  const len = 8 + 46 * Math.min(1, Math.abs(wind) / 250);
  const dir = Math.sign(wind) || 1;
  g.strokeStyle = "rgba(246,236,216,0.85)";
  g.fillStyle = "rgba(246,236,216,0.85)";
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(cx - (dir * len) / 2, cy + 4);
  g.lineTo(cx + (dir * len) / 2, cy + 4);
  g.stroke();
  g.beginPath();
  g.moveTo(cx + (dir * len) / 2 + dir * 6, cy + 4);
  g.lineTo(cx + (dir * len) / 2 - dir * 2, cy - 1);
  g.lineTo(cx + (dir * len) / 2 - dir * 2, cy + 9);
  g.closePath();
  g.fill();
}

const BLOOD = ["#7a0a0f", "#9b111e", "#5c0609", "#b3141f"];

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}
