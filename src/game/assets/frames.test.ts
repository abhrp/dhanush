import { describe, expect, it } from "vitest";
import { anchorOffset, frameGeometry } from "./frames";
import type { AtlasFrame } from "./manifest";

const f: AtlasFrame = { page: 0, x: 40, y: 8, w: 30, h: 50, ox: 12, oy: 6, sw: 64, sh: 64, pivot: [32, 64], anchors: { hand: [48, 20] } };

describe("frame geometry", () => {
  it("maps a trimmed frame to page, untrimmed bounds and pivot anchor", () => {
    expect(frameGeometry(f)).toEqual({
      frame: { x: 40, y: 8, w: 30, h: 50 },
      orig: { x: 0, y: 0, w: 64, h: 64 },
      trim: { x: 12, y: 6, w: 30, h: 50 },
      anchor: { x: 0.5, y: 1 },
    });
  });

  it("gives anchors in world units from the pivot, mirrored for the left-facing side", () => {
    expect(anchorOffset(f, "hand", 2)).toEqual({ x: 8, y: -22 });
    expect(anchorOffset(f, "hand", 2, -1)).toEqual({ x: -8, y: -22 });
    expect(anchorOffset(f, "nope", 2)).toBeNull();
  });
});
