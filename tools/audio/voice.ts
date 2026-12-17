/**
 * Sanjaya's narration, spoken: `npm run voice [-- --voice hm_omega --only arjuna-1]`.
 *
 * Each duel's introduction is spoken by Kokoro-82M (kokoro-onnx, in
 * .venv-tts with its model in .art/tts) a sentence at a time, encoded to a
 * small mono MP3 in public/voice/<hero>-<slot>.mp3 (in Kokoro's Indian
 * English male voice, hm_omega; hm_psi is the other), and each sentence's
 * start and end go to src/game/data/voice.json for the captions. Names
 * are spoken from tools/audio/lexicon.json (IPA), since English
 * letter-to-sound rules garble most of them.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { JOURNEYS, sentences } from "../../src/game/data/duels.ts";

const { values: opts } = parseArgs({
  options: {
    voice: { type: "string", default: "hm_omega" },
    speed: { type: "string", default: "0.92" },
    only: { type: "string" },
  },
});

const OUT = "public/voice";
const CUES = "src/game/data/voice.json";

const lines = Object.values(JOURNEYS)
  .flat()
  .map((d) => ({ id: `${d.player}-${d.slot}`, sentences: sentences(d.narration) }))
  .filter((l) => !opts.only || opts.only.split(",").includes(l.id));

const work = mkdtempSync(join(tmpdir(), "dhanush-voice-"));
mkdirSync(OUT, { recursive: true });
try {
  const job = {
    model: ".art/tts/kokoro-v1.0.onnx",
    voices: ".art/tts/voices-v1.0.bin",
    voice: opts.voice,
    speed: Number(opts.speed),
    lang: "en-us",
    lexicon: JSON.parse(readFileSync("tools/audio/lexicon.json", "utf8")),
    lines,
  };
  writeFileSync(join(work, "job.json"), JSON.stringify(job));
  const spoken = execFileSync(".venv-tts/bin/python", ["-I", "tools/audio/kokoro.py", join(work, "job.json"), work], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 1 << 24,
  });
  const cues: Record<string, [number, number][]> = { ...JSON.parse(readFileSync(CUES, "utf8").trim() || "{}"), ...JSON.parse(spoken) };
  for (const { id } of lines) {
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(work, `${id}.wav`), "-c:a", "libmp3lame", "-b:a", "48k", join(OUT, `${id}.mp3`)], {
      stdio: ["ignore", "ignore", "inherit"],
    });
  }
  const sorted = Object.fromEntries(Object.entries(cues).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));
  writeFileSync(CUES, JSON.stringify(sorted, null, 0).replace(/\],"/g, '],\n"').replace(/^\{/, "{\n").replace(/\}$/, "\n}") + "\n");
  console.log(`${lines.length} narrations → ${OUT}, cues → ${CUES} (voice ${opts.voice})`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
