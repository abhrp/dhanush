import { describe, expect, it } from "vitest";
import { leadIn, wrap } from "./music";

const buffer = (channels: Float32Array<ArrayBuffer>[], sampleRate = 1000) => ({
  numberOfChannels: channels.length,
  length: channels[0].length,
  sampleRate,
  getChannelData: (c: number) => channels[c],
});

describe("music loop", () => {
  it("finds the encoder's leading silence on any channel", () => {
    const l = new Float32Array(2000);
    const r = new Float32Array(2000);
    l[80] = 0.2;
    r[57] = -0.1;
    expect(leadIn(buffer([l, r]))).toBeCloseTo(0.057);
  });

  it("treats a long quiet opening as music, not delay", () => {
    const quiet = new Float32Array(2000);
    quiet[900] = 0.3;
    expect(leadIn(buffer([quiet]))).toBe(0);
    expect(leadIn(buffer([new Float32Array(2000)]))).toBe(0);
  });

  it("folds a play position into the loop after the lead-in", () => {
    expect(wrap(10, 0.05, 48)).toBe(10);
    expect(wrap(48.05, 0.05, 48)).toBeCloseTo(0.1);
    expect(wrap(100, 0.05, 48)).toBeCloseTo(0.05 + ((100 - 0.05) % 47.95));
  });
});
