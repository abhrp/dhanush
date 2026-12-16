import { describe, expect, it } from "vitest";
import { sweepBox, sweepCapsule, sweepCircle, sweepSegment } from "./collision";

describe("sweepCircle", () => {
  it("finds entry point along the segment", () => {
    expect(sweepCircle(0, 0, 10, 0, 6, 0, 2)).toBeCloseTo(0.4);
  });
  it("misses when the path passes beside", () => {
    expect(sweepCircle(0, 0, 10, 0, 5, 3, 2)).toBeNull();
  });
  it("returns 0 when starting inside", () => {
    expect(sweepCircle(5, 0, 10, 0, 5, 0, 2)).toBe(0);
  });
  it("misses when the circle is past the segment end", () => {
    expect(sweepCircle(0, 0, 10, 0, 20, 0, 2)).toBeNull();
  });
});

describe("sweepSegment", () => {
  it("crosses a perpendicular segment", () => {
    expect(sweepSegment(0, 0, 10, 0, 5, -5, 5, 5)).toBeCloseTo(0.5);
  });
  it("ignores parallel segments", () => {
    expect(sweepSegment(0, 0, 10, 0, 0, 1, 10, 1)).toBeNull();
  });
});

describe("sweepBox", () => {
  it("enters the near face", () => {
    expect(sweepBox(0, 5, 20, 5, 10, 0, 15, 10)).toBeCloseTo(0.5);
  });
  it("misses above the box", () => {
    expect(sweepBox(0, -5, 20, -5, 10, 0, 15, 10)).toBeNull();
  });
  it("does not tunnel through a thin box in one long step", () => {
    expect(sweepBox(0, 5, 1000, 5, 500, 0, 501, 10)).toBeCloseTo(0.5);
  });
});

describe("sweepCapsule", () => {
  // Vertical capsule from (10,0) to (10,20), radius 2.
  it("hits the long side", () => {
    expect(sweepCapsule(0, 10, 20, 10, 10, 0, 10, 20, 2)).toBeCloseTo(0.4);
  });
  it("hits the rounded end", () => {
    expect(sweepCapsule(10, -10, 10, 10, 10, 0, 10, 20, 2)).toBeCloseTo(0.4);
  });
  it("misses beside it", () => {
    expect(sweepCapsule(0, 30, 20, 30, 10, 0, 10, 20, 2)).toBeNull();
  });
});
