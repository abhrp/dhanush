/**
 * Recorded sound effects, cut from free sound libraries into small mono
 * MP3s in public/sfx (see CREDITS.md), in one command: `npm run sfx`
 * (or only some of them: `npm run sfx -- astra-cataclysm`).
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
  /** The file inside the archive (omit when the source is the recording itself). */
  member?: string;
  /** Cut the silence before the sound starts. */
  trim?: boolean;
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
const SPELLS: SourceName = "150gameeffectsounds.zip";
const spell = (file: string) => `04_magic_spells/${file}.wav`;
const blast = (file: string) => `03_explosions_destruction/${file}.wav`;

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
  // The astras, layered over their synthesized sounds (all CC0, from "150 Combat Sound Effects";
  // spell impacts by lentikula, explosions from Kenney's Sci-fi Sounds).
  // Agneyastra lands: a roar of fire, and a crunch under it.
  "astra-fire": { source: SPELLS, member: spell("Fire Spell Impact 4_s06"), fadeOut: 0.4, peak: -3 },
  "astra-blast": { source: SPELLS, member: blast("explosion_crunch_001_48kHz_16bit_1.36s_5803a7f0_s04"), fadeOut: 0.3, peak: -3 },
  // A flame flaring (Agneyastra at the bow, burning discs, ordinary arrows burnt up).
  "astra-flare": { source: SPELLS, member: spell("Fire Spell Impact 3_s06"), start: 0, length: 0.9, fadeOut: 0.35, peak: -4 },
  // Varunastra: rain at the bow, the deluge where it lands.
  "astra-rain": { source: SPELLS, member: spell("Water Spell Impact 1_s06"), fadeOut: 0.5, peak: -4 },
  "astra-deluge": { source: SPELLS, member: spell("Water Spell Impact 2_s06"), fadeOut: 0.6, peak: -3 },
  // Vayavyastra: a gust at the bow, the gale where it lands.
  "astra-gust": { source: SPELLS, member: spell("Wind Spell Impact 2_s07"), start: 0, length: 1.6, fadeOut: 0.5, peak: -5 },
  "astra-gale": { source: SPELLS, member: spell("Wind Spell Impact 3_s07"), fadeOut: 0.8, peak: -3 },
  // Sammohanastra's blinding radiance.
  "astra-radiance": { source: SPELLS, member: spell("Healing Spell Impact 3_s08"), fadeOut: 0.6, peak: -4 },
  // Thunder: Aindrastra's bolt, and astras meeting their counters.
  "astra-thunder": { source: SPELLS, member: spell("Lightning Spell Impact 5_s06"), fadeOut: 0.8, peak: -3 },
  "astra-boom": { source: SPELLS, member: blast("low_frequency_explosion_001_48kHz_16bit_1s_a63b8c61_s04"), fadeOut: 0.3, peak: -2 },
  // Brahmastra: a deep blast that shakes the field.
  "astra-brahma": { source: SPELLS, member: blast("low_frequency_explosion_000_48kHz_16bit_2s_84586419_s04"), fadeOut: 0.5, peak: -1 },
  // The shankha: the long first note of David Bolton's conch (CC BY 2.5), sounded at each duel's
  // start (both armies) and its end.
  "conch-call": { source: "Conch_shell.ogg", start: 0, length: 2.6, fadeIn: 0.03, fadeOut: 0.6, peak: -3 },
  // A horse neighing (public domain).
  "horse-neigh": { source: "Wiehern.ogg", fadeIn: 0.01, fadeOut: 0.3, peak: -4 },
  // An archer struck: three of HaelDB's grunts (CC0), their peaks set so the three are equally loud (RMS).
  "grunt-1": { source: "yelling_sounds.zip", member: "yelling sounds/3grunt1.wav", trim: true, fadeOut: 0.15, peak: -9.8 },
  "grunt-2": { source: "yelling_sounds.zip", member: "yelling sounds/3grunt4.wav", trim: true, fadeOut: 0.1, peak: -6.9 },
  "grunt-3": { source: "yelling_sounds.zip", member: "yelling sounds/3grunt5.wav", trim: true, fadeOut: 0.1, peak: -4 },
};

/** A sound built from several recordings: each slowed or quickened, placed and levelled, in one long reverberant tail. */
interface Mix {
  source: SourceName;
  length: number;
  fadeOut: number;
  peak: number;
  layers: {
    member: string;
    /** Playback rate: below 1 it is slower and deeper. */
    rate: number;
    /** Seconds into the mix. */
    at: number;
    /** dB. */
    gain: number;
    /** Swells in backwards. */
    reverse?: boolean;
    /** Keep only what is below this (Hz). */
    lowpass?: number;
  }[];
}

export const MIXES: Record<string, Mix> = {
  // Two astras meet in the air and destroy each other, by the power of the mightier: each a crack, a
  // blow under it and a tail, slower, deeper and longer as they grow (the same CC0 takes as below).
  "astra-clash-1": {
    source: SPELLS, length: 1.6, fadeOut: 0.7, peak: -3,
    layers: [
      { member: blast("explosion_crunch_001_48kHz_16bit_1.36s_5803a7f0_s04"), rate: 0.9, at: 0, gain: 3 },
      { member: spell("Lightning Spell Impact 5_s06"), rate: 0.8, at: 0, gain: 0 },
      { member: blast("low_frequency_explosion_001_48kHz_16bit_1s_a63b8c61_s04"), rate: 0.7, at: 0.02, gain: 2 },
    ],
  },
  "astra-clash-2": {
    source: SPELLS, length: 3.1, fadeOut: 1.3, peak: -2,
    layers: [
      { member: blast("explosion_crunch_001_48kHz_16bit_1.36s_5803a7f0_s04"), rate: 0.75, at: 0, gain: 4 },
      { member: spell("Lightning Spell Impact 5_s06"), rate: 0.62, at: 0, gain: 1 },
      { member: spell("Lightning Spell Impact 3_s06"), rate: 0.5, at: 0.08, gain: -4 },
      { member: blast("low_frequency_explosion_001_48kHz_16bit_1s_a63b8c61_s04"), rate: 0.45, at: 0.02, gain: 3 },
      { member: blast("explosion_crunch_004_48kHz_16bit_1.98s_b6838d5c_s04"), rate: 0.5, at: 0.5, gain: -6, lowpass: 1200 },
    ],
  },
  "astra-clash-3": {
    source: SPELLS, length: 5.1, fadeOut: 2, peak: -1,
    layers: [
      { member: blast("explosion_crunch_001_48kHz_16bit_1.36s_5803a7f0_s04"), rate: 0.65, at: 0, gain: 5 },
      { member: spell("Lightning Spell Impact 5_s06"), rate: 0.5, at: 0, gain: 1 },
      { member: spell("Lightning Spell Impact 3_s06"), rate: 0.38, at: 0.1, gain: -4 },
      { member: blast("low_frequency_explosion_000_48kHz_16bit_2s_84586419_s04"), rate: 0.5, at: 0.02, gain: 3 },
      { member: blast("low_frequency_explosion_001_48kHz_16bit_1s_a63b8c61_s04"), rate: 0.32, at: 0.9, gain: 0 },
      { member: blast("explosion_crunch_003_48kHz_16bit_1.55s_4b973e9c_s04"), rate: 0.36, at: 0.6, gain: -5, lowpass: 1000 },
    ],
  },
  // Two Brahmastras meet: the sky cracks, the blast rolls out far below its recorded pitch, and the
  // earth grinds open under the field (all CC0: lentikula's lightning, Kenney's explosions).
  "astra-cataclysm": {
    source: SPELLS, length: 7.5, fadeOut: 2.2, peak: -1,
    layers: [
      // The crack itself, sharp and at once; everything after it is slowed.
      { member: blast("explosion_crunch_001_48kHz_16bit_1.36s_5803a7f0_s04"), rate: 0.8, at: 0, gain: 5 },
      { member: spell("Lightning Spell Impact 5_s06"), rate: 1, at: 0, gain: 3 },
      { member: spell("Lightning Spell Impact 5_s06"), rate: 0.62, at: 0, gain: -2 },
      { member: spell("Lightning Spell Impact 3_s06"), rate: 0.45, at: 0.06, gain: -5 },
      { member: blast("low_frequency_explosion_000_48kHz_16bit_2s_84586419_s04"), rate: 0.42, at: 0.02, gain: 3 },
      { member: blast("low_frequency_explosion_001_48kHz_16bit_1s_a63b8c61_s04"), rate: 0.3, at: 1.1, gain: 1 },
      { member: blast("explosion_crunch_003_48kHz_16bit_1.55s_4b973e9c_s04"), rate: 0.5, at: 0.05, gain: -4 },
      // The earth tearing: crunches slowed until they are rock, running on as the crack does.
      { member: blast("explosion_crunch_004_48kHz_16bit_1.98s_b6838d5c_s04"), rate: 0.34, at: 0.7, gain: -3, lowpass: 1600 },
      { member: blast("explosion_crunch_002_48kHz_16bit_1.26s_e0852ce0_s04"), rate: 0.4, at: 1.5, gain: -3, lowpass: 1400 },
      { member: blast("explosion_crunch_001_48kHz_16bit_1.36s_5803a7f0_s04"), rate: 0.28, at: 2.3, gain: -6, lowpass: 1000 },
      { member: blast("explosion_crunch_004_48kHz_16bit_1.98s_b6838d5c_s04"), rate: 0.24, at: 3.2, gain: -8, lowpass: 700 },
    ],
  },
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

function unpack(archive: string, member: string, to: string): void {
  execFileSync("sh", ["-c", `bsdtar -xOf "$0" "$1" > "$2"`, archive, member, to]);
}

/** Level a WAV to a peak and write it as a sound of the game. */
function publish(name: string, wav: string, peak: number): void {
  const gain = peak - peakOf(wav);
  const out = join(OUT, `${name}.mp3`);
  ffmpeg(["-i", wav, "-af", `volume=${gain.toFixed(2)}dB`, "-c:a", "libmp3lame", "-b:a", "96k", out]);
  console.log(`${out}  (${gain >= 0 ? "+" : ""}${gain.toFixed(1)} dB)`);
}

const only = process.argv.slice(2);
for (const n of only) if (!(n in CUTS) && !(n in MIXES)) throw new Error(`no sound called ${n}`);
const wanted = <T>(all: Record<string, T>) => Object.entries(all).filter(([n]) => !only.length || only.includes(n));
const cuts = wanted(CUTS);
const mixes = wanted(MIXES);

const dir = await ensureSources([...new Set([...cuts, ...mixes].map(([, c]) => c.source))]);
const work = mkdtempSync(join(tmpdir(), "dhanush-sfx-"));
mkdirSync(OUT, { recursive: true });
try {
  for (const [name, c] of cuts) {
    const archive = join(dir, c.source);
    const raw = join(work, `${name}.src`);
    if (c.member) unpack(archive, c.member, raw);
    else execFileSync("cp", [archive, raw]);
    const cut = join(work, `${name}.wav`);
    const filters = ["aformat=channel_layouts=mono", "aresample=44100"];
    if (c.trim) filters.push("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02");
    if (c.fadeIn) filters.push(`afade=t=in:d=${c.fadeIn}`);
    if (c.fadeOut && c.length) filters.push(`afade=t=out:st=${c.length - c.fadeOut}:d=${c.fadeOut}`);
    else if (c.fadeOut) filters.push(`areverse,afade=t=in:d=${c.fadeOut},areverse`);
    const span = [...(c.start !== undefined ? ["-ss", String(c.start)] : []), ...(c.length ? ["-t", String(c.length)] : [])];
    ffmpeg([...span, "-i", raw, "-af", filters.join(","), cut]); // seek before the input: the fades count from the cut
    publish(name, cut, c.peak ?? -2);
  }
  for (const [name, m] of mixes) {
    const inputs: string[] = [];
    const chains = m.layers.map((l, i) => {
      const raw = join(work, `${name}-${i}.src`);
      unpack(join(dir, m.source), l.member, raw);
      inputs.push("-i", raw);
      const f = ["aformat=channel_layouts=mono", "aresample=44100", `asetrate=${Math.round(44100 * l.rate)}`, "aresample=44100"];
      if (l.reverse) f.push("areverse");
      if (l.lowpass) f.push(`lowpass=f=${l.lowpass}`);
      f.push(`volume=${l.gain}dB`, `adelay=${Math.round(l.at * 1000)}`);
      return `[${i}:a]${f.join(",")}[l${i}]`;
    });
    const all = m.layers.map((_, i) => `[l${i}]`).join("");
    const master = [
      `amix=inputs=${m.layers.length}:normalize=0:duration=longest`,
      "aecho=0.8:0.75:97|173|311|523:0.35|0.28|0.22|0.16", // the field answering, off hills and armies
      "bass=g=5:f=70",
      "highpass=f=24",
      "acompressor=threshold=-16dB:ratio=3.5:attack=4:release=260",
      "apad",
      `atrim=0:${m.length}`,
      `afade=t=out:st=${m.length - m.fadeOut}:d=${m.fadeOut}`,
    ];
    const mixed = join(work, `${name}.wav`);
    // Float until it is levelled: the layers together pass full scale.
    ffmpeg([...inputs, "-filter_complex", `${chains.join(";")};${all}${master.join(",")}[out]`, "-map", "[out]", "-c:a", "pcm_f32le", mixed]);
    publish(name, mixed, m.peak);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
