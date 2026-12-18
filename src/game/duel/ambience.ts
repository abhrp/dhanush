import type { TimeOfDay } from "../data/art";
import type { Side } from "./layout";

/**
 * The field's bed of sound under the duel, synthesized (nothing to
 * download): the wind, rising and brightening with its strength; the two
 * armies murmuring far off; crickets at night; rain in a storm; and under
 * each chariot the rumble of its wheels, following its speed.
 */

/** Wind (px/s²) at which the wind's sound is at its fullest. */
const WIND_FULL = 300;
/** Chariot speed (px/s) at which its wheels rumble loudest. */
const WHEELS_FULL = 220;

export interface BedLevels {
  wind: number;
  /** Centre of the wind's band, Hz: higher as it blows harder. */
  windHz: number;
  army: number;
  insects: number;
  rain: number;
}

/** The bed's levels for a time of day and the wind right now (pure, for tests). */
export function bedLevels(light: TimeOfDay, wind: number): BedLevels {
  const w = Math.min(1, Math.abs(wind) / WIND_FULL);
  const night = light === "night";
  const storm = light === "storm";
  return {
    wind: 0.012 + 0.05 * w + (storm ? 0.02 : 0),
    windHz: 380 + 520 * w,
    // The armies are quieter at night, and lost under a storm's rain.
    army: night ? 0.012 : storm ? 0.015 : 0.028,
    insects: night ? 0.01 : 0,
    rain: storm ? 0.05 : 0,
  };
}

/** A chariot's wheel rumble: level and low-pass cutoff (Hz) for its speed. */
export function wheelLevels(speed: number): { gain: number; hz: number } {
  const s = Math.min(1, Math.abs(speed) / WHEELS_FULL);
  return { gain: s < 0.02 ? 0 : 0.015 + 0.06 * s, hz: 120 + 160 * s };
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Two seconds of pink-ish noise (white noise, gently low-passed), looped by every layer. */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 7;
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 2147483647) * 2 - 1;
      last = 0.92 * last + 0.08 * white;
      data[i] = white * 0.35 + last * 2.2;
    }
    noiseCache.set(ctx, buf);
  }
  return buf;
}

interface Layer {
  gain: GainNode;
  filter: BiquadFilterNode;
}

/** Every node of one round's bed, built on that round's bus. */
interface Built {
  out: AudioNode;
  light: TimeOfDay;
  sources: AudioScheduledSourceNode[];
  wind: Layer;
  army: Layer;
  rain: Layer;
  insects: GainNode;
  wheels: Record<Side, Layer & { pan: StereoPannerNode }>;
}

export class FieldBed {
  private built: Built | null = null;

  /** Each step: the duel's light and wind. `out` is the round's bus (null: silent). */
  update(light: TimeOfDay, wind: number, ctx: BaseAudioContext, out: AudioNode | null): void {
    if (this.built && (this.built.out !== out || this.built.light !== light)) this.stop(ctx);
    if (!out) return;
    const b = (this.built ??= this.build(ctx, out, light));
    const l = bedLevels(light, wind);
    const t = ctx.currentTime;
    b.wind.gain.gain.setTargetAtTime(l.wind, t, 0.6);
    b.wind.filter.frequency.setTargetAtTime(l.windHz, t, 0.6);
    b.army.gain.gain.setTargetAtTime(l.army, t, 1);
    b.rain.gain.gain.setTargetAtTime(l.rain, t, 1);
    b.insects.gain.setTargetAtTime(l.insects, t, 1);
  }

  /** Each step, for each chariot: its speed (px/s) and stereo position. */
  wheels(side: Side, speed: number, pan: number, ctx: BaseAudioContext): void {
    const w = this.built?.wheels[side];
    if (!w) return;
    const l = wheelLevels(speed);
    const t = ctx.currentTime;
    w.gain.gain.setTargetAtTime(l.gain, t, 0.12);
    w.filter.frequency.setTargetAtTime(l.hz, t, 0.12);
    w.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
  }

  stop(ctx?: BaseAudioContext): void {
    const b = this.built;
    this.built = null;
    if (!b) return;
    const t = ctx?.currentTime ?? 0;
    for (const g of [b.wind.gain, b.army.gain, b.rain.gain, b.insects, b.wheels.player.gain, b.wheels.enemy.gain]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, 0.15);
    }
    for (const s of b.sources) s.stop(t + 0.8);
  }

  private build(ctx: BaseAudioContext, out: AudioNode, light: TimeOfDay): Built {
    const sources: AudioScheduledSourceNode[] = [];
    const noise = (rate = 1, offset = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx);
      src.loop = true;
      src.playbackRate.value = rate;
      src.start(ctx.currentTime, offset);
      sources.push(src);
      return src;
    };
    const layer = (type: BiquadFilterType, hz: number, q: number, rate: number, offset: number, dest: AudioNode = out): Layer => {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = hz;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      noise(rate, offset).connect(filter).connect(gain).connect(dest);
      return { gain, filter };
    };
    /** A slow swell on a gain (0.5 ± depth), as of breath or gusts. */
    const swell = (g: GainNode, hz: number, depth: number) => {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = hz;
      const d = ctx.createGain();
      d.gain.value = depth;
      lfo.connect(d).connect(g.gain);
      lfo.start();
      sources.push(lfo);
    };

    // The wind: a band of noise that swells in gusts.
    const windGust = ctx.createGain();
    windGust.gain.value = 1;
    windGust.connect(out);
    const wind = layer("bandpass", 500, 0.9, 1, 0, windGust);
    swell(windGust, 0.11, 0.35);
    // The armies, far off: a low murmur rising and falling.
    const armyBreath = ctx.createGain();
    armyBreath.connect(out);
    const army = layer("lowpass", 320, 0.7, 0.8, 0.7, armyBreath);
    swell(armyBreath, 0.07, 0.3);
    // Rain: a bright hiss.
    const rain = layer("highpass", 2200, 0.5, 1.3, 1.3);
    // Crickets: a high tone, chirping in bursts (fast trill gated by a slow pulse).
    const insects = ctx.createGain();
    insects.gain.value = 0;
    insects.connect(out);
    const cricket = ctx.createOscillator();
    cricket.frequency.value = 4400;
    // A gate is a gain of 0.5 plus a square wave of ±0.5: it opens (1) and
    // shuts (0). (A gain is its value plus what drives it, so from 0 a ±1
    // square would only flip the tone's polarity, never silence it.)
    const gate = (hz: number) => {
      const g = ctx.createGain();
      g.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.type = "square";
      lfo.frequency.value = hz;
      const half = ctx.createGain();
      half.gain.value = 0.5;
      lfo.connect(half).connect(g.gain);
      return { g, lfo };
    };
    const trill = gate(28);
    const pulse = gate(0.9);
    cricket.connect(trill.g).connect(pulse.g).connect(insects);
    const [trillLfo, pulseLfo] = [trill.lfo, pulse.lfo];
    for (const o of [cricket, trillLfo, pulseLfo]) {
      o.start();
      sources.push(o);
    }
    // Each chariot's wheels: low rumble, panned to it.
    const wheel = (offset: number) => {
      const pan = ctx.createStereoPanner();
      pan.connect(out);
      return { ...layer("lowpass", 150, 1.2, 0.6, offset, pan), pan };
    };
    return { out, light, sources, wind, army, rain, insects, wheels: { player: wheel(0.3), enemy: wheel(1.1) } };
  }
}
