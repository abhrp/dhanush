import { Input } from "./input";
import { createLoop, type Loop } from "./loop";
import { FrameStats } from "./stats";
import type { Game, GameContext } from "./types";

export interface EngineOptions<E> {
  /** Logical resolution. The canvas is scaled to fit while keeping this aspect ratio. */
  width: number;
  height: number;
  onEvent?: (event: E) => void;
}

/**
 * Glue between a Game and the browser: owns the canvas, a fixed-step loop,
 * input and high-DPI scaling. Framework-agnostic — React only mounts it.
 */
export class Engine<E> {
  readonly input: Input;
  /** Frame timing (for the perf overlay and benchmarks). */
  readonly stats = new FrameStats();
  private lastFrame = 0;
  private readonly g: CanvasRenderingContext2D;
  private readonly loop: Loop;
  private readonly ctx: GameContext<E>;
  private readonly resizeObserver: ResizeObserver;
  private scale = 1;
  private paused = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly game: Game<E>,
    private readonly opts: EngineOptions<E>,
  ) {
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Canvas 2D context unavailable");
    this.g = g;

    this.input = new Input((clientX, clientY) => {
      const r = canvas.getBoundingClientRect();
      return { x: (clientX - r.left) / this.scale, y: (clientY - r.top) / this.scale };
    });
    this.input.attach(canvas);

    this.ctx = {
      width: opts.width,
      height: opts.height,
      input: this.input,
      emit: (e) => opts.onEvent?.(e),
    };

    this.loop = createLoop({
      update: (dt) => {
        const t0 = performance.now();
        if (!this.paused) this.game.update(dt, this.ctx);
        this.input.endStep();
        this.stats.updateMs = performance.now() - t0;
      },
      render: () => {
        const t0 = performance.now();
        if (!this.paused && this.lastFrame) this.stats.frame(t0 - this.lastFrame);
        this.lastFrame = t0;
        this.render();
        this.stats.renderMs = performance.now() - t0;
      },
    });

    this.game.reset(this.ctx);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();

    this.loop.start(); // keep rendering while paused so the scene stays visible
  }

  /** Reset the game and start simulating. */
  start(): void {
    this.game.reset(this.ctx);
    this.paused = false;
  }

  /** Reset the game without starting it: a fresh scene behind menus. */
  preview(): void {
    this.game.reset(this.ctx);
    this.paused = true;
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  destroy(): void {
    this.loop.stop();
    this.input.detach();
    this.resizeObserver.disconnect();
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const cssWidth = this.canvas.clientWidth;
    const cssHeight = this.canvas.clientHeight;
    if (cssWidth === 0 || cssHeight === 0) return;
    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.scale = cssWidth / this.opts.width;
    this.render();
  }

  private render(): void {
    const k = this.scale * (window.devicePixelRatio || 1);
    this.g.setTransform(k, 0, 0, k, 0, 0);
    this.game.render(this.g, this.ctx);
  }
}
