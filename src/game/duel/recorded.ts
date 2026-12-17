import type { Side } from "./layout";
import { gaitFor } from "./render/gait";
import type { SoundName } from "./sfx";
import type { SampleBank } from "../engine/samples";

/**
 * Recorded sounds (public/sfx, cut by tools/audio/sfx.ts; see CREDITS.md)
 * and which game sounds they voice. Sounds without a recording, or whose
 * recording hasn't loaded, stay synthesized (sfx.ts).
 */
export type SampleName = "bow-draw" | "bow-shoot" | "arrow-pass" | "hooves-gallop" | "hooves-trot";

export const SAMPLE_FILES: Record<SampleName, string> = {
  "bow-draw": "/sfx/bow-draw.mp3",
  "bow-shoot": "/sfx/bow-shoot.mp3",
  "arrow-pass": "/sfx/arrow-pass.mp3",
  "hooves-gallop": "/sfx/hooves-gallop.mp3",
  "hooves-trot": "/sfx/hooves-trot.mp3",
};

/** Layers of recordings for a game sound: sample, level, and delay (s). */
export const RECORDED: Partial<Record<SoundName, { sample: SampleName; gain: number; delay?: number }[]>> = {
  draw: [{ sample: "bow-draw", gain: 0.7 }],
  shoot: [
    { sample: "bow-shoot", gain: 0.9 },
    { sample: "arrow-pass", gain: 0.3, delay: 0.06 },
  ],
};

/** Play a game sound from its recordings; false if it has none loaded (play the synth instead). */
export function playRecorded(bank: SampleBank<SampleName>, name: SoundName, ctx: BaseAudioContext, out: AudioNode, pan = 0): boolean {
  const layers = RECORDED[name];
  if (!layers || !layers.every((l) => bank.get(l.sample))) return false;
  for (const l of layers) bank.play(l.sample, ctx, out, { gain: l.gain, pan, when: ctx.currentTime + (l.delay ?? 0) });
  return true;
}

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

  update(side: Side, speed: number, pan: number, ctx: BaseAudioContext, out: AudioNode | null): void {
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
    cur.gain.gain.setTargetAtTime(want.gain, t, 0.1);
    cur.src.playbackRate.setTargetAtTime(want.rate, t, 0.1);
    cur.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
  }

  stop(): void {
    for (const v of this.voices.values()) v.src.stop();
    this.voices.clear();
  }
}
