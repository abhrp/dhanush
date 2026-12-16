import type { Input } from "./input";

export interface GameContext<E> {
  /** Logical resolution — draw and simulate in these units, not pixels. */
  readonly width: number;
  readonly height: number;
  readonly input: Input;
  /** Send an event up to the UI layer (HUD, menus). */
  emit(event: E): void;
}

/**
 * Implement this to make a game. The engine owns the canvas, loop, input
 * and scaling; a Game only simulates and draws. E is the game's event type.
 */
export interface Game<E> {
  /** Put the game back to its starting state. Called before every run. */
  reset(ctx: GameContext<E>): void;
  /** Fixed-rate simulation step. dt is in seconds. */
  update(dt: number, ctx: GameContext<E>): void;
  /** Draw the current state. The 2D context is already scaled to logical units. */
  render(g: CanvasRenderingContext2D, ctx: GameContext<E>): void;
}
