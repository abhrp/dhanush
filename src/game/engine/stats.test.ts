import { describe, expect, it } from "vitest";
import { FrameStats } from "./stats";

describe("FrameStats", () => {
  it("summarises frame times with percentiles and long frames", () => {
    const s = new FrameStats();
    for (let i = 0; i < 98; i++) s.frame(16.7);
    s.frame(40);
    s.frame(120);
    const out = s.summary();
    expect(out.frames).toBe(100);
    expect(out.p95Ms).toBe(17);
    expect(out.p99Ms).toBe(41);
    expect(out.maxMs).toBe(120);
    expect(out.longFrames).toBe(2);
  });
});
