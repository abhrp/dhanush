import { describe, expect, it } from "vitest";
import { hoofbeat, RECORDED, SAMPLE_FILES } from "./recorded";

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
