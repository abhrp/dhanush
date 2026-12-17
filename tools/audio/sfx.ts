/**
 * Recorded sound effects, cut from free sound libraries into small mono
 * MP3s in public/sfx (see CREDITS.md), in one command: `npm run sfx`.
 *
 * Sources are fetched into .art/sources and checked against their MD5
 * (tools/blender/sources.ts); each sound is one take cut from a longer
 * recording, faded at its ends and normalised to a common peak. Needs
 * FFmpeg, and bsdtar / unzip for the archives.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureSources, type SourceName } from "../blender/sources.ts";

interface Cut {
  source: SourceName;
  /** The file inside the archive. */
  member: string;
  /** Seconds into the recording, and how long (omit for all of it). */
  start?: number;
  length?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Peak, dBFS. */
  peak?: number;
}

const BOWS: SourceName = "medieval_sfx_textures_1_of_2.7z";
const HORSES: SourceName = "horse_gallop_surfaces.zip";

export const CUTS: Record<string, Cut> = {
  // A recurve bow's limbs creaking as the string comes back.
  "bow-draw": { source: BOWS, member: "Scythian Recurve Draw.wav", start: 0, length: 0.75, fadeIn: 0.04, fadeOut: 0.2, peak: -6 },
  // The release: string slap and the first of the arrow's flight.
  "bow-shoot": { source: BOWS, member: "Scythian Recurve Shoot.wav", start: 0, length: 0.42, fadeOut: 0.12 },
  // An arrow passing close.
  "arrow-pass": { source: BOWS, member: "Scythian Recurve Arrow Passby.wav", start: 0.6, length: 0.7, fadeIn: 0.05, fadeOut: 0.2, peak: -4 },
  // One gallop stride on hard ground (CC0: D4XX on Freesound, via congusbongus).
  "hooves-gallop": { source: HORSES, member: "ground.mp3", fadeOut: 0.01, peak: -3 },
  // One trot stride, muffled (CC0: MrFizzywig on Freesound, via congusbongus).
  "hooves-trot": { source: HORSES, member: "muffled.mp3", fadeOut: 0.01, peak: -3 },
};

const OUT = "public/sfx";

function ffmpeg(args: string[]): string {
  return execFileSync("ffmpeg", ["-hide_banner", "-nostats", "-y", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function peakOf(file: string): number {
  const r = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i "$0" -af volumedetect -f null - 2>&1`, file], { encoding: "utf8" });
  const m = r.match(/max_volume: (-?[\d.]+) dB/);
  if (!m) throw new Error(`no peak for ${file}`);
  return Number(m[1]);
}

const dir = await ensureSources([...new Set(Object.values(CUTS).map((c) => c.source))]);
const work = mkdtempSync(join(tmpdir(), "dhanush-sfx-"));
mkdirSync(OUT, { recursive: true });
try {
  for (const [name, c] of Object.entries(CUTS)) {
    const archive = join(dir, c.source);
    const raw = join(work, `${name}.src`);
    execFileSync("sh", ["-c", `bsdtar -xOf "$0" "$1" > "$2"`, archive, c.member, raw]);
    const cut = join(work, `${name}.wav`);
    const filters = ["aformat=channel_layouts=mono", "aresample=44100"];
    if (c.fadeIn) filters.push(`afade=t=in:d=${c.fadeIn}`);
    if (c.fadeOut && c.length) filters.push(`afade=t=out:st=${c.length - c.fadeOut}:d=${c.fadeOut}`);
    else if (c.fadeOut) filters.push(`areverse,afade=t=in:d=${c.fadeOut},areverse`);
    const span = [...(c.start !== undefined ? ["-ss", String(c.start)] : []), ...(c.length ? ["-t", String(c.length)] : [])];
    ffmpeg([...span, "-i", raw, "-af", filters.join(","), cut]); // seek before the input: the fades count from the cut
    const gain = (c.peak ?? -2) - peakOf(cut);
    const out = join(OUT, `${name}.mp3`);
    ffmpeg(["-i", cut, "-af", `volume=${gain.toFixed(2)}dB`, "-c:a", "libmp3lame", "-b:a", "96k", out]);
    console.log(`${out}  (${gain >= 0 ? "+" : ""}${gain.toFixed(1)} dB)`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
