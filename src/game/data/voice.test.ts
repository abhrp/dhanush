import { existsSync, readFileSync } from "node:fs";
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

  it("pronounces every name in the 60 introductions from the IPA lexicon", () => {
    const lexicon = JSON.parse(readFileSync("tools/audio/lexicon.json", "utf8")) as Record<string, string>;
    for (const [word, ipa] of Object.entries(lexicon)) expect(ipa.trim(), word).not.toBe("");
    // Capitalised words that are plain English (sentence starts, "O King"): Kokoro says these itself.
    const english = new Set(
      "King The Now Today Sun There Two His They No Far Great Through This Your Only Wind So Long First Young You It O".split(" "),
    );
    const unknown = new Set<string>();
    for (const d of duels)
      for (const w of d.narration.match(/[A-Z][a-z]+/g) ?? []) if (!english.has(w) && !lexicon[w]) unknown.add(w);
    // A new name here needs its IPA in tools/audio/lexicon.json (then `npm run voice`); a new English word, the set above.
    expect([...unknown]).toEqual([]);
  });
});
