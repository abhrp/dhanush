import type { Side } from "./layout";
import { gaitFor } from "./render/gait";
import type { SoundName } from "./sfx";
import type { SampleBank } from "../engine/samples";
import type { SampleName } from "./samplefiles";

export { LATE_SAMPLES, SAMPLE_FILES, type SampleName } from "./samplefiles";

/**
 * Recorded sounds (public/sfx, cut by tools/audio/sfx.ts; see CREDITS.md)
 * and which game sounds they voice. Sounds without a recording, or whose
 * recording hasn't loaded, stay synthesized (sfx.ts).
 */
/** Layers of recordings for a game sound: sample, level, and delay (s). */
/**
 * One recorded layer of a sound: a sample (or, with `variants`, one of
 * them at random, so repeated grunts are not the same take), its gain,
 * delay and playback rate (lower: deeper and slower).
 */
export interface Layer {
  sample: SampleName;
  gain: number;
  delay?: number;
  rate?: number;
  variants?: readonly SampleName[];
  /** Random playback-rate spread (±), so each voice differs a little. */
  spread?: number;
}

export const RECORDED: Partial<Record<SoundName, Layer[]>> = {
  // The bow is the sound heard most and closest: raised in the G7 mix (draw +3 dB, release +4 dB).
  draw: [{ sample: "bow-draw", gain: 1.0 }],
  shoot: [
    { sample: "bow-shoot", gain: 1.4 },
    { sample: "arrow-pass", gain: 0.45, delay: 0.06 },
  ],
  burn: [{ sample: "astra-flare", gain: 0.35 }],
  fire: [
    { sample: "astra-fire", gain: 0.6 },
    { sample: "astra-blast", gain: 0.35 },
  ],
  rain: [{ sample: "astra-rain", gain: 0.45 }],
  deluge: [{ sample: "astra-deluge", gain: 0.6 }],
  gust: [{ sample: "astra-gust", gain: 0.45 }],
  gale: [{ sample: "astra-gale", gain: 0.6 }],
  radiance: [{ sample: "astra-radiance", gain: 0.5 }],
  thunder: [
    { sample: "astra-thunder", gain: 0.6 },
    { sample: "astra-boom", gain: 0.5 },
  ],
  brahma: [
    { sample: "astra-brahma", gain: 0.9 },
    { sample: "astra-blast", gain: 0.5, delay: 0.05 },
    { sample: "astra-fire", gain: 0.4, delay: 0.25 },
  ],
  // Two astras meeting in the air: louder, deeper and longer the mightier they are.
  astraClash1: [{ sample: "astra-clash-1", gain: 0.6 }],
  astraClash2: [{ sample: "astra-clash-2", gain: 0.8 }],
  astraClash3: [{ sample: "astra-clash-3", gain: 1 }],
  // Two Brahmastras meeting: the loudest thing in the game.
  cataclysm: [{ sample: "astra-cataclysm", gain: 1.15 }],
  // A real shankha; the far army's is lower and softer. Levels (RMS of the sound with its gain,
  // measured in the G7 mix): conch -19 dB, under Brahmastra's -16; the far conch -24; horses -27;
  // a grunt -25, under the bow's release (-22).
  conch: [{ sample: "conch-call", gain: 0.4 }],
  conchFar: [{ sample: "conch-call", gain: 0.24, rate: 0.89 }],
  neigh: [{ sample: "horse-neigh", gain: 0.45, spread: 0.06 }],
  grunt: [{ sample: "grunt-1", variants: ["grunt-2", "grunt-3"], gain: 0.5, spread: 0.08 }],
};

/**
 * Sounds whose recordings are laid over their synthesized sound rather
 * than replacing it: the astras keep the tones that make each its own
 * (Sammohanastra's chord, Brahmastra's swell), with real fire, water, wind
 * and thunder in them.
 */
export const OVER_SYNTH: ReadonlySet<SoundName> = new Set(["fire", "rain", "deluge", "gust", "gale", "radiance", "thunder", "brahma", "astraClash1", "astraClash2", "astraClash3", "cataclysm"]);

/**
 * Play a game sound's recordings. Returns whether they stand in for the
 * synth: false if it has none loaded (play the synth instead), or if they
 * are laid over it (play the synth too).
 */
export function playRecorded(
  bank: SampleBank<SampleName>,
  name: SoundName,
  ctx: BaseAudioContext,
  out: AudioNode,
  pan = 0,
  random: () => number = Math.random,
): boolean {
  const layers = RECORDED[name];
  if (!layers || !layers.every((l) => bank.get(l.sample) && (l.variants ?? []).every((v) => bank.get(v)))) return false;
  for (const l of layers) {
    const takes = [l.sample, ...(l.variants ?? [])];
    const sample = takes[Math.floor(random() * takes.length)];
    const rate = (l.rate ?? 1) * (1 + (l.spread ?? 0) * (random() * 2 - 1));
    bank.play(sample, ctx, out, { gain: l.gain, pan, rate, when: ctx.currentTime + (l.delay ?? 0) });
  }
  return !OVER_SYNTH.has(name);
}

/** Sounds the music makes room for (ducks under), and how far. */
export const DUCK_UNDER: Partial<Record<SoundName, number>> = {
  conch: 0.5,
  astra: 0.6,
  fire: 0.5,
  deluge: 0.5,
  gale: 0.5,
  radiance: 0.5,
  serpent: 0.6,
  thunder: 0.45,
  brahma: 0.25,
  astraClash1: 0.45,
  astraClash2: 0.35,
  astraClash3: 0.28,
  cataclysm: 0.06,
};

/** The hoofbeat loop for a chariot speed (px/s): which stride, how loud, how fast. */
export function hoofbeat(speed: number): { sample: SampleName; gain: number; rate: number } | null {
  const { gait } = gaitFor(speed);
  if (gait === "idle") return null;
  if (gait === "trot") return { sample: "hooves-trot", gain: 0.18 + 0.12 * Math.min(1, speed / 90), rate: Math.min(1.25, Math.max(0.8, speed / 60)) };
  return { sample: "hooves-gallop", gain: 0.25 + 0.15 * Math.min(1, speed / 200), rate: Math.min(1.25, Math.max(0.85, speed / 160)) };
}

/**
 * Each chariot's hoofbeats: a looping stride that follows its speed,
 * switching stride with the gait and fading out when it stops.
 */
export class Hoofbeats {
  private readonly voices = new Map<Side, { sample: SampleName; src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; out: AudioNode }>();

  constructor(private readonly bank: SampleBank<SampleName>) {}

  /** `team`: horses left (0–4); fewer hooves are quieter. */
  update(side: Side, speed: number, pan: number, ctx: BaseAudioContext, out: AudioNode | null, team = 4): void {
    const want = out ? hoofbeat(speed) : null;
    const v = this.voices.get(side);
    const t = ctx.currentTime;
    if (v && (!want || v.sample !== want.sample || v.out !== out)) {
      v.gain.gain.setTargetAtTime(0, t, 0.08);
      v.src.stop(t + 0.4);
      this.voices.delete(side);
    }
    if (!want || !out) return;
    let cur = this.voices.get(side);
    if (!cur) {
      const buf = this.bank.get(want.sample);
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const p = ctx.createStereoPanner();
      src.connect(gain).connect(p).connect(out);
      src.start(t);
      cur = { sample: want.sample, src, gain, pan: p, out };
      this.voices.set(side, cur);
    }
    cur.gain.gain.setTargetAtTime(want.gain * (0.4 + 0.15 * Math.max(0, Math.min(4, team))), t, 0.1);
    cur.src.playbackRate.setTargetAtTime(want.rate, t, 0.1);
    cur.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
  }

  stop(): void {
    for (const v of this.voices.values()) v.src.stop();
    this.voices.clear();
  }
}
