import { describe, expect, it } from "vitest";
import type { AtlasManifest } from "./manifest";
import { validateManifest } from "./validate";

const good = (): AtlasManifest => ({
  version: 1,
  name: "t",
  scale: 2,
  passes: ["beauty", "normal"],
  pages: [{ w: 64, h: 64, files: { beauty: { png: "t-0.png", bytes: { png: 10 } }, normal: { png: "t-0.normal.png", bytes: { png: 10 } } } }],
  frames: {
    a: { page: 0, x: 0, y: 0, w: 10, h: 10, ox: 2, oy: 2, sw: 20, sh: 20, pivot: [10, 20] },
    b: { page: 0, x: 12, y: 0, w: 10, h: 10, ox: 0, oy: 0, sw: 10, sh: 10, pivot: [5, 10], anchors: { hand: [3, 4] } },
  },
  animations: { idle: { frames: ["a", "b"], fps: 12, loop: true, events: { hoof: [1] } } },
});

describe("validateManifest", () => {
  it("accepts a good manifest", () => {
    expect(validateManifest(good())).toEqual([]);
  });

  it("reports what is wrong", () => {
    const m = good();
    m.frames.b.x = 5; // overlaps a
    m.frames.a.ox = 15; // trim beyond the render
    m.pages[0].files.normal = undefined;
    m.animations.idle.frames.push("missing");
    m.animations.idle.events = { hoof: [7] };
    const errors = validateManifest(m);
    expect(errors).toContain("a overlaps b");
    expect(errors).toContain("a: trim outside its render");
    expect(errors).toContain("page 0: no normal file");
    expect(errors).toContain("animation idle: frame missing missing");
    expect(errors).toContain("animation idle: event hoof at 7 out of range");
  });

  it("rejects other versions and junk", () => {
    expect(validateManifest(null)).toEqual(["manifest is not an object"]);
    expect(validateManifest({ ...good(), version: 2 })[0]).toMatch(/version 2/);
  });
});
