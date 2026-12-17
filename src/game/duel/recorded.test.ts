import { describe, expect, it } from "vitest";
import { SampleBank } from "../engine/samples";
import { DUCK_UNDER, hoofbeat, LATE_SAMPLES, OVER_SYNTH, RECORDED, SAMPLE_FILES } from "./recorded";

describe("recorded sounds", () => {
  it("voices only samples that exist", () => {
    for (const layers of Object.values(RECORDED)) for (const l of layers!) expect(SAMPLE_FILES[l.sample]).toMatch(/^\/sfx\/.+\.mp3$/);
  });

  it("follows the horses' gait: silent at rest, trot, then a louder, quicker gallop", () => {
    expect(hoofbeat(0)).toBeNull();
    expect(hoofbeat(40)?.sample).toBe("hooves-trot");
    const slow = hoofbeat(100)!;
    const fast = hoofbeat(200)!;
    expect(fast.sample).toBe("hooves-gallop");
    expect(fast.gain).toBeGreaterThan(slow.gain);
    expect(fast.rate).toBeGreaterThan(slow.rate);
  });
});

describe("astra recordings", () => {
  it("are fetched after the duel begins: the spinner waits only for the rest", () => {
    const bank = new SampleBank(SAMPLE_FILES, undefined, LATE_SAMPLES);
    expect(bank.paths.length).toBeGreaterThan(0);
    expect(bank.paths.some((p) => p.includes("astra-"))).toBe(false);
    expect(LATE_SAMPLES.has("astra-brahma")).toBe(true);
    expect(LATE_SAMPLES.has("bow-draw")).toBe(false);
  });

  it("lay real fire, water, wind and thunder over the synth, keeping each astra's own tones", () => {
    for (const name of OVER_SYNTH) expect(RECORDED[name]?.length).toBeGreaterThan(0);
    expect(OVER_SYNTH.has("shoot")).toBe(false); // the bow's recordings replace its synth
  });

  it("duck the music most for Brahmastra", () => {
    const levels = Object.values(DUCK_UNDER) as number[];
    expect(Math.min(...levels)).toBe(DUCK_UNDER.brahma);
    for (const l of levels) expect(l).toBeGreaterThan(0);
  });
});
