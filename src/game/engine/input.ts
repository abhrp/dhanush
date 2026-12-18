export interface PointerState {
  /** Position in game (logical) coordinates. */
  x: number;
  y: number;
  down: boolean;
  /** True once the pointer has moved over or touched the canvas. */
  active: boolean;
}

/**
 * Polled input: the game asks "is this key down?" during update() rather
 * than reacting to events. Key names are KeyboardEvent.code values
 * ("ArrowLeft", "KeyA", "Space", ...), which are layout-independent.
 */
export class Input {
  readonly pointer: PointerState = { x: 0, y: 0, down: false, active: false };

  private held = new Set<string>();
  private pressedThisStep = new Set<string>();
  private toLogical: (clientX: number, clientY: number) => { x: number; y: number };
  private cleanup: (() => void) | null = null;

  constructor(toLogical: (clientX: number, clientY: number) => { x: number; y: number }) {
    this.toLogical = toLogical;
  }

  attach(canvas: HTMLCanvasElement): void {
    const onKeyDown = (e: KeyboardEvent) => {
      // Keys typed into a button, slider or radio are that control's (Space
      // and Enter press it, arrows move it), not the bow's.
      if (isControl(e.target)) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault(); // stop arrows/space scrolling the page
      if (!e.repeat) this.pressedThisStep.add(e.code);
      this.held.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => this.held.delete(e.code);
    const onBlur = () => this.held.clear();

    const setPointer = (e: PointerEvent) => {
      const p = this.toLogical(e.clientX, e.clientY);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.active = true;
    };
    const onPointerDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      setPointer(e);
      this.pointer.down = true;
    };
    const onPointerUp = (e: PointerEvent) => {
      setPointer(e);
      this.pointer.down = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", setPointer);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    this.cleanup = () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", setPointer);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
    };
  }

  detach(): void {
    this.cleanup?.();
    this.cleanup = null;
  }

  isDown(...codes: string[]): boolean {
    return codes.some((c) => this.held.has(c));
  }

  /** True only on the update step the key went down. */
  wasPressed(...codes: string[]): boolean {
    return codes.some((c) => this.pressedThisStep.has(c));
  }

  /** -1, 0 or 1 from two groups of keys, e.g. axis(LEFT, RIGHT). */
  axis(negative: readonly string[], positive: readonly string[]): number {
    return (this.isDown(...positive) ? 1 : 0) - (this.isDown(...negative) ? 1 : 0);
  }

  /** Called by the engine after each fixed update. */
  endStep(): void {
    this.pressedThisStep.clear();
  }
}

export const KEYS = {
  LEFT: ["ArrowLeft", "KeyA"],
  RIGHT: ["ArrowRight", "KeyD"],
  UP: ["ArrowUp", "KeyW"],
  DOWN: ["ArrowDown", "KeyS"],
  CONFIRM: ["Space", "Enter"],
  PAUSE: ["Escape", "KeyP"],
} as const satisfies Record<string, readonly string[]>;

const GAME_KEYS = new Set<string>(Object.values(KEYS).flat());

/** A focused form control or link, which handles its own keys (the canvas is not one). */
export function isControl(target: EventTarget | null): boolean {
  if (typeof Element === "undefined" || !(target instanceof Element)) return false;
  return !!target.closest("button, input, select, textarea, a[href], [contenteditable='true'], [role='button'], [role='slider']");
}
