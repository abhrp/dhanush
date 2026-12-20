import { Texture } from "pixi.js";
import { describe, expect, it } from "vitest";
import type { AtlasManifest } from "@/game/assets/manifest";
import type { Atlas } from "./atlas";
import { Flipbooks } from "./flipbooks";

function fakeAtlas(): Atlas {
  const frames = Array.from({ length: 4 }, () => new Texture());
  const manifest = {
    animations: {
      burst: { frames: ["a", "b", "c", "d"], fps: 4, loop: false },
      flame: { frames: ["a", "b", "c", "d"], fps: 4, loop: true },
    },
  } as unknown as AtlasManifest;
  return {
    manifest,
    frame: () => frames[0],
    animation: () => frames,
    has: () => true,
    loadPass: () => Promise.resolve(),
    destroy: () => {},
  };
}

describe("flipbooks", () => {
  it("plays nothing until the atlas arrives", () => {
    const books = new Flipbooks();
    expect(books.ready).toBe(false);
    expect(books.play("burst", 0, 0)).toBeNull();
    books.useAtlas(fakeAtlas());
    expect(books.play("missing", 0, 0)).toBeNull();
    expect(books.play("burst", 0, 0)).not.toBeNull();
  });

  it("plays a burst once through, and loops a flame for its life", () => {
    const books = new Flipbooks();
    books.useAtlas(fakeAtlas());
    books.play("burst", 0, 0); // 4 frames at 4 fps: 1 s
    books.play("flame", 0, 0, { life: 2.5 });
    books.update(0.9);
    expect(books.count).toBe(2);
    books.update(0.2);
    expect(books.count).toBe(1);
    books.update(1.5);
    expect(books.count).toBe(0);
  });

  it("ends a burst early when asked, never late", () => {
    const books = new Flipbooks();
    books.useAtlas(fakeAtlas());
    books.play("burst", 0, 0, { life: 0.5 });
    books.play("burst", 0, 0, { life: 9 });
    books.update(0.6);
    expect(books.count).toBe(1);
    books.update(0.5);
    expect(books.count).toBe(0);
  });

  it("fades out at the end", () => {
    const books = new Flipbooks();
    books.useAtlas(fakeAtlas());
    books.play("flame", 0, 0, { life: 2, fadeOut: 1, alpha: 0.8 });
    const sprite = books.view.children[0];
    books.update(0.5);
    expect(sprite.alpha).toBeCloseTo(0.8);
    books.update(1);
    expect(sprite.alpha).toBeCloseTo(0.4);
  });
});
