import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JOURNEYS, sentences } from "./duels";
import { cueAt, voiceLine } from "./voice";

describe("narration voice", () => {
  const duels = Object.values(JOURNEYS).flat();

  it("speaks every duel's introduction, a cue per sentence, in order", () => {
    for (const d of duels) {
      const v = voiceLine(d.player, d.slot, d.narration);
      expect(v, `${d.player}-${d.slot}`).not.toBeNull();
      expect(existsSync(`public${v!.file}`)).toBe(true);
      expect(v!.cues).toHaveLength(sentences(d.narration).length);
      v!.cues.forEach(([a, b], i) => {
        expect(b).toBeGreaterThan(a);
        if (i) expect(a).toBeGreaterThanOrEqual(v!.cues[i - 1][1]);
      });
    }
  });

  it("is silent for a narration that no longer matches its recording", () => {
    const d = JOURNEYS.arjuna[0];
    expect(voiceLine(d.player, d.slot, `${d.narration} One more sentence.`)).toBeNull();
  });

  it("finds the sentence being spoken", () => {
    const cues: [number, number][] = [[0.1, 2], [2.3, 4]];
    expect(cueAt(cues, 0)).toBeNull();
    expect(cueAt(cues, 1)).toBe(0);
    expect(cueAt(cues, 2.1)).toBe(0);
    expect(cueAt(cues, 3)).toBe(1);
    expect(cueAt(cues, 5)).toBeNull();
  });
});
