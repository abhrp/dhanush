import { describe, expect, it } from "vitest";
import { aimFrame, aimGeometry, AIM_PIVOT } from "./aim";
import GRID from "./aim-grid.json";

const DEG = Math.PI / 180;

describe("aimFrame", () => {
  it("picks the nearest angle and draw stage, turning the rest", () => {
    const stages = GRID.powers.length;
    expect(aimFrame(GRID.angles[0] * DEG, 0)).toEqual({ index: 0, rotation: 0 });
    const last = aimFrame(GRID.angles.at(-1)! * DEG, 1);
    expect(last.index).toBe(GRID.angles.length * stages - 1);
    const { index, rotation } = aimFrame((GRID.angles[3] + 2) * DEG, 0.5);
    expect(index).toBe(3 * stages + 2);
    expect(rotation).toBeCloseTo(2 * DEG);
  });

  it("clamps aims outside the grid", () => {
    expect(aimFrame(-2, 0).index).toBe(0);
    expect(aimFrame(1, 2).index).toBe(GRID.angles.length * GRID.powers.length - 1);
  });
});

describe("aimGeometry", () => {
  const anchors = { tipA: { x: 30, y: -36 }, tipB: { x: 30, y: 36 }, nock0: { x: 30, y: 0 }, nock1: { x: 3, y: 0 } };

  it("moves the nock from rest to full draw with the power", () => {
    expect(aimGeometry(anchors, 0, 0).nock).toEqual({ x: AIM_PIVOT.x + 30, y: AIM_PIVOT.y });
    expect(aimGeometry(anchors, 0, 1).nock.x).toBeCloseTo(AIM_PIVOT.x + 3);
  });

  it("turns the anchors about the pivot", () => {
    const g = aimGeometry(anchors, Math.PI / 2, 0);
    expect(g.nock.x).toBeCloseTo(AIM_PIVOT.x);
    expect(g.nock.y).toBeCloseTo(AIM_PIVOT.y + 30);
  });
});
