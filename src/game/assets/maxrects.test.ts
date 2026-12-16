import { describe, expect, it } from "vitest";
import { packRects, type Size } from "./maxrects";
import { createRng } from "../engine/rng";

function check(sizes: Size[], maxSize: number, padding: number) {
  const { placed, pages } = packRects(sizes, { maxSize, padding });
  expect(placed.map((p) => p.index)).toEqual(sizes.map((_, i) => i));
  for (const p of placed) {
    const s = sizes[p.index];
    const page = pages[p.page];
    expect(p.x).toBeGreaterThanOrEqual(padding);
    expect(p.y).toBeGreaterThanOrEqual(padding);
    expect(p.x + s.w + padding).toBeLessThanOrEqual(page.w);
    expect(p.y + s.h + padding).toBeLessThanOrEqual(page.h);
    expect(page.w).toBeLessThanOrEqual(maxSize);
  }
  // No two sprites (with their padding) overlap.
  for (const a of placed) {
    for (const b of placed) {
      if (a === b || a.page !== b.page) continue;
      const sa = sizes[a.index];
      const sb = sizes[b.index];
      const apart =
        a.x + sa.w + padding <= b.x - padding ||
        b.x + sb.w + padding <= a.x - padding ||
        a.y + sa.h + padding <= b.y - padding ||
        b.y + sb.h + padding <= a.y - padding;
      expect(apart, `${a.index} overlaps ${b.index}`).toBe(true);
    }
  }
  return { placed, pages };
}

describe("MaxRects packer", () => {
  it("packs many random sprites without overlap, deterministically", () => {
    const rng = createRng(42);
    const sizes = Array.from({ length: 300 }, () => ({ w: 8 + Math.floor(rng() * 120), h: 8 + Math.floor(rng() * 160) }));
    const a = check(sizes, 1024, 2);
    expect(packRects(sizes, { maxSize: 1024, padding: 2 })).toEqual(a);
    // Reasonably tight: at least 70 % of the page area is sprites.
    const area = sizes.reduce((s, z) => s + (z.w + 4) * (z.h + 4), 0);
    const pageArea = a.pages.reduce((s, p) => s + p.w * p.h, 0);
    expect(area / pageArea).toBeGreaterThan(0.7);
  });

  it("spills onto more pages when one is full", () => {
    const sizes = Array.from({ length: 10 }, () => ({ w: 200, h: 200 }));
    const { pages } = check(sizes, 512, 1);
    expect(pages.length).toBe(3);
  });

  it("rounds pages to powers of two when asked", () => {
    const { pages } = packRects([{ w: 300, h: 70 }], { maxSize: 2048, padding: 0, pot: true });
    expect(pages[0]).toEqual({ w: 512, h: 128 });
  });

  it("refuses a sprite larger than a page", () => {
    expect(() => packRects([{ w: 3000, h: 10 }], { maxSize: 2048, padding: 0 })).toThrow(/larger than/);
  });
});
