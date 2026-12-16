import { KEYS } from "../engine/input";
import type { Game, GameContext } from "../engine/types";

/**
 * Sample game: dodge falling arrows. Replace this file with your own game —
 * anything implementing the Game interface plugs into the engine.
 */

interface Arrow {
  x: number;
  y: number;
  vy: number;
}

interface Star {
  x: number;
  y: number;
  speed: number;
  size: number;
}

const PLAYER_W = 44;
const PLAYER_H = 20;
const PLAYER_SPEED = 520; // logical px / s
const ARROW_LEN = 34;
const GROUND = 40; // distance of the player from the bottom edge

export function createDodgeGame(): Game {
  let playerX = 0;
  let arrows: Arrow[] = [];
  let stars: Star[] = [];
  let spawnTimer = 0;
  let elapsed = 0;
  let score = 0;
  let alive = true;

  const spawnInterval = () => Math.max(0.12, 0.7 - elapsed * 0.015);
  const arrowSpeed = () => 260 + elapsed * 12 + Math.random() * 120;

  return {
    reset({ width, height }: GameContext) {
      playerX = width / 2;
      arrows = [];
      spawnTimer = 0;
      elapsed = 0;
      score = 0;
      alive = true;
      stars = Array.from({ length: 80 }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        speed: 10 + Math.random() * 40,
        size: Math.random() < 0.15 ? 2 : 1,
      }));
    },

    update(dt, { width, height, input, emit }) {
      for (const s of stars) {
        s.y += s.speed * dt;
        if (s.y > height) s.y -= height;
      }
      if (!alive) return;

      elapsed += dt;

      // Movement: keyboard axis, or follow the pointer/finger while it is held.
      const dir = input.axis(KEYS.LEFT, KEYS.RIGHT);
      if (dir !== 0) {
        playerX += dir * PLAYER_SPEED * dt;
      } else if (input.pointer.down) {
        const delta = input.pointer.x - playerX;
        const maxStep = PLAYER_SPEED * dt;
        playerX += Math.max(-maxStep, Math.min(maxStep, delta));
      }
      playerX = Math.max(PLAYER_W / 2, Math.min(width - PLAYER_W / 2, playerX));

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = spawnInterval();
        arrows.push({ x: 16 + Math.random() * (width - 32), y: -ARROW_LEN, vy: arrowSpeed() });
      }

      const playerTop = height - GROUND - PLAYER_H;
      for (const a of arrows) {
        a.y += a.vy * dt;
        const tipY = a.y + ARROW_LEN;
        if (
          tipY >= playerTop &&
          a.y <= playerTop + PLAYER_H &&
          Math.abs(a.x - playerX) <= PLAYER_W / 2
        ) {
          alive = false;
          emit({ type: "gameover", score });
          return;
        }
      }
      arrows = arrows.filter((a) => a.y < height);

      const next = Math.floor(elapsed * 10);
      if (next !== score) {
        score = next;
        emit({ type: "score", score });
      }
    },

    render(g, { width, height }) {
      g.fillStyle = "#0b1020";
      g.fillRect(0, 0, width, height);

      g.fillStyle = "#3a4466";
      for (const s of stars) g.fillRect(s.x, s.y, s.size, s.size);

      // Ground line
      g.fillStyle = "#1f2a48";
      g.fillRect(0, height - GROUND + 4, width, 2);

      // Arrows: shaft + head + fletching
      for (const a of arrows) {
        g.strokeStyle = "#d9c7a3";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(a.x, a.y + ARROW_LEN - 6);
        g.stroke();
        g.fillStyle = "#e8eefc";
        g.beginPath();
        g.moveTo(a.x - 5, a.y + ARROW_LEN - 8);
        g.lineTo(a.x + 5, a.y + ARROW_LEN - 8);
        g.lineTo(a.x, a.y + ARROW_LEN);
        g.closePath();
        g.fill();
        g.fillStyle = "#ff6b6b";
        g.fillRect(a.x - 4, a.y, 3, 7);
        g.fillRect(a.x + 1, a.y, 3, 7);
      }

      // Player shield
      const top = height - GROUND - PLAYER_H;
      g.fillStyle = alive ? "#ffb347" : "#ff6b6b";
      g.beginPath();
      g.roundRect(playerX - PLAYER_W / 2, top, PLAYER_W, PLAYER_H, 6);
      g.fill();
    },
  };
}
