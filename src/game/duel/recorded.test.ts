import { describe, expect, it } from "vitest";
import { SampleBank } from "../engine/samples";
import { DUCK_UNDER, hoofbeat, LATE_SAMPLES, OVER_SYNTH, playRecorded, RECORDED, SAMPLE_FILES, type SampleName } from "./recorded";

describe("recorded sounds", () => {
  it("voices only samples that exist", () => {
    for (const layers of Object.values(RECORDED))
      for (const l of layers!) for (const name of [l.sample, ...(l.variants ?? [])]) expect(SAMPLE_FILES[name]).toMatch(/^\/sfx\/.+\.mp3$/);
  });

  it("varies a grunt between takes and pitches, and plays the far army's conch lower", () => {
    const played: { name: SampleName; rate: number }[] = [];
    const bank = {
      get: () => ({}),
      play: (name: SampleName, _ctx: unknown, _out: unknown, o: { rate?: number }) => played.push({ name, rate: o.rate ?? 1 }),
    } as unknown as SampleBank<SampleName>;
    const ctx = { currentTime: 0 } as BaseAudioContext;
    for (const r of [0, 0.5, 0.99]) playRecorded(bank, "grunt", ctx, {} as AudioNode, 0, () => r);
    expect(played.map((p) => p.name)).toEqual(["grunt-1", "grunt-2", "grunt-3"]);
    expect(played[0].rate).toBeCloseTo(0.92);
    expect(played[2].rate).toBeGreaterThan(1.07);
    played.length = 0;
    playRecorded(bank, "conchFar", ctx, {} as AudioNode, 0, () => 0.5);
    expect(played).toEqual([{ name: "conch-call", rate: 0.89 }]);
    // The duel opens with them, so Begin waits for them (they are not late samples).
    for (const n of ["conch-call", "horse-neigh", "grunt-1"] as const) expect(LATE_SAMPLES.has(n)).toBe(false);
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

  it("duck the music most for two Brahmastras meeting, then for one landing", () => {
    const levels = (Object.values(DUCK_UNDER) as number[]).sort((a, b) => a - b);
    expect(levels.slice(0, 2)).toEqual([DUCK_UNDER.cataclysm, DUCK_UNDER.brahma]);
    for (const l of levels) expect(l).toBeGreaterThan(0);
  });
});
