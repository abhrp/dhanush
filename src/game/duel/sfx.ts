import type { TimeOfDay } from "../data/art";
/**
 * Synthesized sound effects (Web Audio). No audio files: everything is
 * built from oscillators and filtered noise, so it works offline and on
 * any static host. Each sound works on any BaseAudioContext, so it can be
 * rendered offline for checks.
 */

export type SoundName =
  | "draw"
  | "shoot"
  | "hitBody"
  | "hitWood"
  | "hitGround"
  | "clash"
  | "victory"
  | "defeat"
  // Voices, conches and horses (each has a recording, src/game/duel/recorded.ts)
  | "grunt"
  | "conch"
  | "conchFar"
  | "neigh"
  // Astras
  | "invoke"
  | "astra"
  | "burn"
  | "rain"
  | "gust"
  | "fire"
  | "deluge"
  | "gale"
  | "radiance"
  | "serpent"
  | "thunder"
  | "brahma"
  // Two astras meeting in the air, by power
  | "astraClash1"
  | "astraClash2"
  | "astraClash3"
  | "cataclysm";

/** What the game needs from audio: fire-and-forget, with stereo position. */
export interface SoundSink {
  play(name: SoundName, pan?: number): void;
  /** A chariot's `team` of horses (0–4) at this speed (px/s), every step (optional: recorded hoofbeats). */
  hooves?(side: "player" | "enemy", speed: number, pan: number, team?: number): void;
  /** The field's bed every step: the duel's time of day and the wind (px/s²) (optional, ambience.ts). */
  field?(light: TimeOfDay, wind: number): void;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647; // deterministic white noise
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    noiseCache.set(ctx, buf);
  }
  return buf;
}

/** Attack to `peak`, then exponential decay to silence. */
function envelope(g: GainNode, t: number, attack: number, peak: number, decay: number): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

interface Voice {
  ctx: BaseAudioContext;
  out: AudioNode;
  t: number;
}

function tone(
  v: Voice, type: OscillatorType, f0: number, f1: number, glide: number,
  attack: number, peak: number, decay: number, delay = 0, filter?: BiquadFilterNode,
): OscillatorNode {
  const { ctx, out } = v;
  const t = v.t + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + glide);
  const g = ctx.createGain();
  envelope(g, t, attack, peak, decay);
  (filter ? osc.connect(filter).connect(g) : osc.connect(g)).connect(out);
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
  return osc;
}

function noise(
  v: Voice, filterType: BiquadFilterType, f0: number, f1: number, q: number,
  attack: number, peak: number, decay: number, delay = 0,
): void {
  const { ctx, out } = v;
  const t = v.t + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + attack + decay);
  const g = ctx.createGain();
  envelope(g, t, attack, peak, decay);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + decay + 0.05);
}

function withVibrato(v: Voice, osc: OscillatorNode, rate: number, depth: number, delay = 0, length = 2): void {
  const lfo = v.ctx.createOscillator();
  lfo.frequency.value = rate;
  const amt = v.ctx.createGain();
  amt.gain.value = depth;
  lfo.connect(amt).connect(osc.frequency);
  lfo.start(v.t + delay);
  lfo.stop(v.t + delay + length);
}

function lowpass(ctx: BaseAudioContext, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function bandpass(ctx: BaseAudioContext, freq: number, q: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

/** The shankha's call: a breathy fundamental and its octave, swelling with vibrato. */
function shankha(v: Voice, pitch: number, level: number): void {
  const f = lowpass(v.ctx, 900, 1.2);
  f.frequency.setValueAtTime(700, v.t + 0.15);
  f.frequency.linearRampToValueAtTime(1700, v.t + 0.9);
  f.frequency.linearRampToValueAtTime(1100, v.t + 2);
  const conch = tone(v, "sawtooth", 233 * pitch, 236 * pitch, 1.6, 0.35, 0.32 * level, 1.6, 0.15, f);
  withVibrato(v, conch, 5.5, 3, 0.15, 2.2);
  const overtone = tone(v, "sawtooth", 466 * pitch, 470 * pitch, 1.6, 0.4, 0.1 * level, 1.4, 0.15, lowpass(v.ctx, 1400));
  withVibrato(v, overtone, 5.5, 5, 0.15, 2.2);
}

const SOUNDS: Record<SoundName, (v: Voice) => void> = {
  /** Bow limbs creaking as the string comes back. */
  draw(v) {
    noise(v, "bandpass", 380, 950, 4, 0.12, 1.4, 0.35);
    const creak = tone(v, "sawtooth", 52, 70, 0.4, 0.08, 0.9, 0.32, 0, bandpass(v.ctx, 320, 3));
    withVibrato(v, creak, 28, 12, 0, 0.5);
  },

  /** String twang, a click off the bow, and the arrow's whoosh. */
  shoot(v) {
    tone(v, "triangle", 230, 105, 0.12, 0.003, 0.5, 0.28);
    tone(v, "sine", 460, 210, 0.1, 0.003, 0.18, 0.18);
    noise(v, "highpass", 3500, 3000, 0.7, 0.001, 0.28, 0.03);
    noise(v, "bandpass", 2600, 500, 1.4, 0.04, 0.28, 0.32, 0.01);
  },

  /** Arrow into flesh: a dull thud and a slap (the archer's grunt is its own sound). */
  hitBody(v) {
    // 4 dB under its first mix (G7.3): it came out louder than Brahmastra.
    tone(v, "sine", 150, 45, 0.15, 0.003, 0.57, 0.25);
    noise(v, "lowpass", 1800, 400, 0.8, 0.002, 0.32, 0.08);
  },

  /** A pained grunt, voiced through two formants. */
  grunt(v) {
    const voice = v.ctx.createGain();
    voice.gain.value = 1;
    const f1 = bandpass(v.ctx, 700, 4);
    const f2 = bandpass(v.ctx, 1150, 6);
    f1.connect(voice);
    f2.connect(voice);
    voice.connect(v.out);
    const t = v.t + 0.03;
    const saw = v.ctx.createOscillator();
    saw.type = "sawtooth";
    saw.frequency.setValueAtTime(165, t);
    saw.frequency.exponentialRampToValueAtTime(105, t + 0.22);
    const g = v.ctx.createGain();
    envelope(g, t, 0.02, 0.5, 0.22);
    saw.connect(g);
    g.connect(f1);
    g.connect(f2);
    saw.start(t);
    saw.stop(t + 0.3);
  },

  /** Arrow biting into the chariot's wood. */
  hitWood(v) {
    tone(v, "triangle", 540, 380, 0.08, 0.002, 0.45, 0.12);
    noise(v, "bandpass", 1800, 1400, 3, 0.001, 0.32, 0.05);
  },

  /** Arrow thumping into dirt: a soft miss. */
  hitGround(v) {
    noise(v, "lowpass", 420, 150, 0.7, 0.004, 0.45, 0.16);
    tone(v, "sine", 95, 50, 0.1, 0.003, 0.3, 0.12);
  },

  /** Arrowheads meeting in the air: a bright, inharmonic ring. */
  clash(v) {
    const partials: [number, number, number][] = [
      [1840, 0.25, 0.38],
      [2710, 0.18, 0.3],
      [3960, 0.12, 0.22],
      [5230, 0.08, 0.16],
    ];
    for (const [f, peak, decay] of partials) tone(v, "sine", f, f * 0.995, decay, 0.001, peak, decay);
    noise(v, "highpass", 5000, 4000, 0.7, 0.001, 0.3, 0.03);
  },

  /** The opponent falls: a war drum (with the shankha, `conch`, sounded beside it). */
  victory(v) {
    tone(v, "sine", 70, 40, 0.5, 0.004, 1, 0.6);
    noise(v, "lowpass", 220, 90, 0.7, 0.003, 0.5, 0.3);
  },

  /** A long shankha (conch) call. */
  conch(v) {
    shankha(v, 1, 1);
  },

  /** The other army's shankha answering, further off: lower and softer. */
  conchFar(v) {
    shankha(v, 0.84, 0.5);
  },

  /** Horses whinnying: a rising, then falling, trembling call through nasal formants. */
  neigh(v) {
    const f = bandpass(v.ctx, 1300, 3);
    const out = v.ctx.createGain();
    out.gain.value = 1.4;
    f.connect(out).connect(v.out);
    const osc = v.ctx.createOscillator();
    osc.type = "sawtooth";
    const t = v.t;
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.linearRampToValueAtTime(820, t + 0.25);
    osc.frequency.linearRampToValueAtTime(700, t + 0.7);
    osc.frequency.exponentialRampToValueAtTime(380, t + 1.2);
    const g = v.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.06);
    g.gain.setValueAtTime(0.22, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
    // The whinny's flutter: a gain of 1 ± 0.1 before the envelope, so the
    // envelope's fade takes it down too (added to the envelope itself it
    // outlasted the fade and the sound ended on a click).
    const trem = v.ctx.createOscillator();
    trem.frequency.value = 22;
    const flutter = v.ctx.createGain();
    flutter.gain.value = 1;
    const depth = v.ctx.createGain();
    depth.gain.value = 0.1;
    trem.connect(depth).connect(flutter.gain);
    osc.connect(flutter).connect(g).connect(f);
    osc.start(t);
    trem.start(t);
    osc.stop(t + 1.3);
    trem.stop(t + 1.3);
  },

  /** The mantra completes: a shimmering chord swells, like voices joining. */
  invoke(v) {
    for (const [f, peak] of [[220, 0.12], [277, 0.09], [330, 0.09], [440, 0.07]] as const) {
      const o = tone(v, "sawtooth", f, f * 1.003, 1.2, 0.35, peak, 1.1, 0, lowpass(v.ctx, 1400, 1));
      withVibrato(v, o, 5, 2.5, 0, 1.6);
    }
    for (const f of [1760, 2637]) tone(v, "sine", f, f, 1, 0.02, 0.05, 1.2, 0.1);
  },

  /** An astra leaves the bow: deep surge and a bright, ringing whoosh. */
  astra(v) {
    tone(v, "sine", 110, 55, 0.6, 0.01, 0.6, 0.7);
    noise(v, "bandpass", 600, 3200, 1.2, 0.05, 0.5, 0.6);
    for (const f of [880, 1320, 1760]) tone(v, "sine", f, f * 1.01, 1, 0.01, 0.07, 1.1);
  },

  /** An ordinary arrow burning up against a divine one. */
  burn(v) {
    noise(v, "highpass", 2500, 1200, 0.8, 0.005, 0.35, 0.3);
    tone(v, "triangle", 900, 300, 0.2, 0.002, 0.15, 0.2);
  },

  /** Varunastra leaves the bow: a shower sweeping over the field. */
  rain(v) {
    noise(v, "bandpass", 4200, 3800, 0.5, 0.3, 0.45, 1.8);
    noise(v, "lowpass", 900, 500, 0.7, 0.4, 0.2, 1.6);
    for (let i = 0; i < 10; i++) noise(v, "highpass", 5000, 4500, 1, 0.001, 0.12, 0.02, 0.15 + i * 0.17);
  },

  /** Vayavyastra leaves the bow: a rushing gust. */
  gust(v) {
    noise(v, "bandpass", 400, 1400, 2, 0.15, 1.2, 0.9);
  },

  /** Agneyastra lands: a roaring fireball and crackling. */
  fire(v) {
    tone(v, "sine", 90, 30, 0.7, 0.005, 0.65, 0.9);
    noise(v, "lowpass", 2400, 160, 0.8, 0.01, 0.6, 1.3);
    for (let i = 0; i < 6; i++) noise(v, "highpass", 3000, 2500, 1, 0.001, 0.25, 0.04, 0.2 + i * 0.17);
  },

  /** Varunastra: a crash of water, then pouring rain. */
  deluge(v) {
    noise(v, "lowpass", 1600, 300, 0.7, 0.01, 0.8, 0.6);
    noise(v, "bandpass", 5000, 3500, 0.5, 0.3, 0.35, 2.1, 0.1);
    tone(v, "sine", 70, 40, 0.5, 0.005, 0.5, 0.5);
  },

  /** Vayavyastra: a howling gale that rises and sweeps across. */
  gale(v) {
    noise(v, "bandpass", 250, 900, 3, 0.4, 1.6, 1.8);
    noise(v, "bandpass", 600, 1800, 5, 0.6, 0.9, 1.6, 0.1);
    const howl = tone(v, "sine", 300, 520, 1.2, 0.5, 0.12, 1.5, 0, lowpass(v.ctx, 900));
    withVibrato(v, howl, 3, 25, 0, 2.2);
  },

  /** Sammohanastra: a blinding light, a high bell and a long shimmer. */
  radiance(v) {
    for (const [f, peak, decay] of [[1046, 0.3, 2], [1568, 0.2, 1.8], [2093, 0.15, 1.6], [3136, 0.1, 1.2]] as const) {
      tone(v, "sine", f, f, decay, 0.005, peak, decay);
    }
    noise(v, "highpass", 6000, 6000, 0.7, 0.3, 0.12, 1.8);
  },

  /** Nagastra: the serpent's hiss as it strikes. */
  serpent(v) {
    const t = v.t;
    const src = v.ctx.createBufferSource();
    src.buffer = noiseBuffer(v.ctx);
    src.loop = true;
    const f = v.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 3500;
    const g = v.ctx.createGain();
    envelope(g, t, 0.08, 0.5, 0.8);
    // Tremolo after the envelope, so the hiss still dies away cleanly.
    const trem = v.ctx.createGain();
    trem.gain.value = 0.7;
    const flutter = v.ctx.createOscillator();
    flutter.frequency.value = 22;
    const depth = v.ctx.createGain();
    depth.gain.value = 0.3;
    flutter.connect(depth).connect(trem.gain);
    src.connect(f).connect(g).connect(trem).connect(v.out);
    src.start(t);
    src.stop(t + 1);
    flutter.start(t);
    flutter.stop(t + 1);
  },

  /** Aindrastra splits: a thunderclap and a long rumble. */
  thunder(v) {
    noise(v, "highpass", 1200, 400, 0.7, 0.002, 0.9, 0.25);
    noise(v, "lowpass", 600, 60, 0.7, 0.05, 0.9, 2.1, 0.05);
    tone(v, "sine", 55, 30, 1.5, 0.02, 0.6, 1.8, 0.05);
  },

  /** Brahmastra: the world-ending blast, a roar, and a vast chord. */
  brahma(v) {
    tone(v, "sine", 60, 20, 2, 0.01, 0.6, 3);
    noise(v, "lowpass", 3000, 80, 0.7, 0.01, 0.6, 3.6);
    noise(v, "highpass", 2000, 800, 0.7, 0.002, 0.6, 0.4);
    for (const f of [130.8, 196, 261.6, 392, 523.3]) {
      const o = tone(v, "sawtooth", f, f, 3, 0.8, 0.06, 2.8, 0.3, lowpass(v.ctx, 1800));
      withVibrato(v, o, 4.5, 2, 0.3, 3.8);
    }
  },

  /** Two lesser astras meet: a crack, and a blow that drops away under it. */
  astraClash1(v) {
    dread(v, 1.5, 105, [146.8, 155.6]);
  },
  /** Greater ones: deeper and longer, with more voices crying out. */
  astraClash2(v) {
    dread(v, 3, 84, [110, 116.5, 155.6, 164.8]);
  },
  /** The mightiest, short of two Brahmastras. */
  astraClash3(v) {
    dread(v, 5, 66, [82.4, 87.3, 116.5, 123.5, 174.6, 185]);
  },

  /**
   * Two Brahmastras meet: a crack like the sky breaking, a blast that falls
   * below hearing, a dissonant choir sinking as the light fades, and the
   * earth grinding open.
   */
  cataclysm(v) {
    noise(v, "highpass", 1800, 500, 0.7, 0.001, 0.8, 0.35);
    tone(v, "sine", 90, 18, 3, 0.005, 0.8, 5);
    tone(v, "sine", 47, 24, 5, 0.6, 0.5, 5.6, 0.4);
    noise(v, "lowpass", 2600, 50, 0.7, 0.01, 0.7, 6);
    // A cluster no chord resolves, each voice sinking by a fourth.
    for (const f of [116.5, 123.5, 164.8, 174.6, 233.1, 246.9]) {
      const o = tone(v, "sawtooth", f * 1.33, f, 4.5, 1.2, 0.06, 4.6, 0.3, lowpass(v.ctx, 1300));
      withVibrato(v, o, 5.5, 4, 0.3, 6);
    }
    // Rock giving way: dull cracks, coming slower as the split runs out.
    for (let i = 0, t = 0.5; i < 16; i++, t += 0.09 + i * 0.03) noise(v, "bandpass", 260 + ((i * 137) % 420), 90, 1.5, 0.002, 0.9, 0.16, t);
  },

  /** The player falls: slow, heavy drums and a descending wail. */
  defeat(v) {
    tone(v, "sine", 62, 34, 0.6, 0.004, 0.95, 0.85);
    tone(v, "sine", 58, 32, 0.6, 0.004, 0.85, 0.95, 0.5);
    noise(v, "lowpass", 180, 80, 0.7, 0.004, 0.45, 0.4);
    noise(v, "lowpass", 160, 70, 0.7, 0.004, 0.4, 0.45, 0.5);
    const wail = tone(v, "sawtooth", 330, 110, 1.7, 0.12, 0.16, 1.75, 0.1, lowpass(v.ctx, 800));
    withVibrato(v, wail, 4.5, 6, 0.1, 2);
  },
};

/**
 * Two astras destroying each other: the air cracks, a blow sinks from `low`
 * Hz below hearing, a roar closes over it, and a cluster of `voices` no
 * chord resolves sinks with the light, over `length` seconds.
 */
function dread(v: Voice, length: number, low: number, voices: number[]): void {
  noise(v, "highpass", 2200, 600, 0.7, 0.001, 0.6, 0.22);
  tone(v, "sine", low, low * 0.25, length * 0.6, 0.004, 0.8, length * 0.85);
  noise(v, "lowpass", 2000, 55, 0.7, 0.01, 0.5, length * 0.9);
  for (const f of voices) {
    const o = tone(v, "sawtooth", f * 1.5, f, length * 0.7, 0.08 * length, 0.28 / voices.length, length * 0.75, 0.04, lowpass(v.ctx, 1100));
    withVibrato(v, o, 6, 5, 0.1, length);
  }
}

/** Duration (s) of each sound, for offline rendering. */
export const SOUND_LENGTH: Record<SoundName, number> = {
  draw: 0.6, shoot: 0.5, hitBody: 0.4, hitWood: 0.25, hitGround: 0.3, clash: 0.5, victory: 2.4, defeat: 2.2,
  grunt: 0.6, conch: 2.6, conchFar: 2.6, neigh: 1.4,
  invoke: 1.6, astra: 1.3, burn: 0.5, rain: 2.4, gust: 1.2, fire: 1.8, deluge: 2.6, gale: 2.4, radiance: 2.4, serpent: 1.0, thunder: 2.4,
  brahma: 4.2, astraClash1: 1.6, astraClash2: 3.1, astraClash3: 5.1, cataclysm: 7,
};

export function playSound(name: SoundName, ctx: BaseAudioContext, out: AudioNode, pan = 0, when = ctx.currentTime): void {
  const panner = ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  panner.connect(out);
  SOUNDS[name]({ ctx, out: panner, t: when });
}
