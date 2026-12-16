export interface LoopHandlers {
  /** Called at a fixed rate with a constant dt (seconds). Put game logic here. */
  update(dt: number): void;
  /** Called once per animation frame. alpha ∈ [0,1) is how far between updates we are. */
  render(alpha: number): void;
}

export interface Loop {
  start(): void;
  stop(): void;
  readonly running: boolean;
}

/**
 * Fixed-timestep game loop driven by requestAnimationFrame.
 * Logic runs at `hz` regardless of display refresh rate, so physics behave
 * the same on 60Hz and 144Hz screens.
 */
export function createLoop({ update, render }: LoopHandlers, hz = 60): Loop {
  const step = 1 / hz;
  const maxFrame = 0.25; // clamp long frames (tab switch, breakpoint) to avoid a spiral of death
  let raf = 0;
  let last = 0;
  let acc = 0;
  let running = false;

  const frame = (now: number) => {
    if (!running) return;
    const t = now / 1000;
    acc += Math.min(t - last, maxFrame);
    last = t;
    while (acc >= step) {
      update(step);
      acc -= step;
    }
    render(acc / step);
    raf = requestAnimationFrame(frame);
  };

  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now() / 1000;
      acc = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    get running() {
      return running;
    },
  };
}
