import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Input, isControl } from "./input";

/** Just enough of an element for isControl: a tag and its ancestors. */
class FakeElement {
  constructor(
    readonly tag: string,
    readonly parent: FakeElement | null = null,
  ) {}
  closest(selector: string): FakeElement | null {
    const tags = selector.split(",").map((s) => s.trim().split(/[[:]/)[0]);
    if (tags.includes(this.tag)) return this;
    return this.parent?.closest(selector) ?? null;
  }
}

describe("keys and focused controls", () => {
  const listeners = new Map<string, (e: unknown) => void>();

  beforeEach(() => {
    vi.stubGlobal("Element", FakeElement);
    vi.stubGlobal("window", {
      addEventListener: (type: string, fn: (e: unknown) => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    listeners.clear();
  });

  const press = (code: string, target: unknown) => {
    const e = { code, repeat: false, target, preventDefault: vi.fn() };
    listeners.get("keydown")?.(e);
    return e;
  };

  it("knows a control from the stage", () => {
    const body = new FakeElement("body");
    const target = (e: FakeElement) => e as unknown as EventTarget;
    expect(isControl(target(new FakeElement("button", body)))).toBe(true);
    expect(isControl(target(new FakeElement("span", new FakeElement("button", body))))).toBe(true); // text inside a button
    expect(isControl(target(new FakeElement("input", body)))).toBe(true);
    expect(isControl(target(new FakeElement("canvas", body)))).toBe(false);
    expect(isControl(target(body))).toBe(false);
    expect(isControl(null)).toBe(false);
  });

  it("leaves Space, Enter and arrows to a focused button or slider, and takes them on the stage", () => {
    const canvas = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as HTMLCanvasElement;
    const input = new Input((x, y) => ({ x, y }));
    input.attach(canvas);

    const onButton = press("Space", new FakeElement("button"));
    expect(onButton.preventDefault).not.toHaveBeenCalled(); // the button is pressed
    expect(input.isDown("Space")).toBe(false); // and the bow is not drawn
    expect(press("ArrowUp", new FakeElement("input")).preventDefault).not.toHaveBeenCalled(); // the slider moves

    const onStage = press("Space", new FakeElement("canvas"));
    expect(onStage.preventDefault).toHaveBeenCalled(); // no page scroll
    expect(input.isDown("Space")).toBe(true);
    input.detach();
  });
});
