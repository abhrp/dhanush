import type { Input } from "./input";

/** Events a game sends up to the React UI (HUD, menus). Extend as needed. */
export type GameEvent =
  | { type: "score"; score: number }
  | { type: "gameover"; score: number };

export interface GameContext {
  /** Logical resolution — draw and simulate in these units, not pixels. */
  readonly width: number;
  readonly height: number;
  readonly input: Input;
  emit(event: GameEvent): void;
}

/**
 * Implement this to make a game. The engine owns the canvas, loop, input
 * and scaling; a Game only simulates and draws.
 */
export interface Game {
  /** Put the game back to its starting state. Called before every run. */
  reset(ctx: GameContext): void;
  /** Fixed-rate simulation step. dt is in seconds. */
  update(dt: number, ctx: GameContext): void;
  /** Draw the current state. The 2D context is already scaled to logical units. */
  render(g: CanvasRenderingContext2D, ctx: GameContext): void;
}
