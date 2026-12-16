import type { AudioEngine } from "./audio";
import { AssetLoader } from "./loader";

/**
 * Background score: looping tracks that crossfade when the scene changes.
 *
 * Tracks are decoded into the AudioEngine's context, so they pause with it
 * and share its mute. Each track remembers where it was, so returning to
 * the narration theme picks it up rather than starting over.
 */
export interface Track {
  file: string;
  /** Level under the sound effects. */
  gain: number;
}

const FADE_IN = 2.5;
const FADE_OUT = 1.5;

export class Music<Name extends string> {
  private buffers = new Map<Name, Promise<AudioBuffer | null>>();
  private current: { name: Name; src: AudioBufferSourceNode; gain: GainNode; startedAt: number; offset: number } | null =
    null;
  private positions = new Map<Name, number>();
  private wanted: Name | null = null;
  private enabled = true;

  constructor(
    private readonly audio: AudioEngine,
    private readonly tracks: Record<Name, Track>,
    private readonly loader: AssetLoader = new AssetLoader(),
  ) {}

  /** The track that should be playing now (null for silence). */
  play(name: Name | null): void {
    this.wanted = name;
    void this.sync();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    void this.sync();
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Start fetching a track early, so it's ready when needed. */
  preload(name: Name): void {
    void this.load(name);
  }

  private load(name: Name): Promise<AudioBuffer | null> {
    let p = this.buffers.get(name);
    if (!p) {
      const o = this.audio.musicOutput;
      if (!o) return Promise.resolve(null);
      p = this.loader
        .fetch(this.tracks[name].file)
        .then((data) => o.ctx.decodeAudioData(data.slice(0))) // decoding detaches the buffer; keep the loader's copy
        .catch(() => null); // no music is better than a broken game
      this.buffers.set(name, p);
    }
    return p;
  }

  private async sync(): Promise<void> {
    const want = this.enabled ? this.wanted : null;
    if (this.current?.name === want) return;
    this.fadeOutCurrent();
    if (!want) return;
    const buf = await this.load(want);
    const o = this.audio.musicOutput;
    // Things may have changed while loading.
    if (!buf || !o || (this.enabled ? this.wanted : null) !== want || this.current) return;

    const { ctx, out } = o;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(this.tracks[want].gain, t + FADE_IN);
    src.connect(gain).connect(out);
    const offset = (this.positions.get(want) ?? 0) % buf.duration;
    src.start(t, offset);
    this.current = { name: want, src, gain, startedAt: t, offset };
  }

  private fadeOutCurrent(): void {
    const c = this.current;
    const o = this.audio.musicOutput;
    this.current = null;
    if (!c || !o) return;
    const t = o.ctx.currentTime;
    const dur = c.src.buffer?.duration ?? 1;
    this.positions.set(c.name, (c.offset + (t - c.startedAt)) % dur);
    c.gain.gain.cancelScheduledValues(t);
    c.gain.gain.setValueAtTime(c.gain.gain.value, t);
    c.gain.gain.linearRampToValueAtTime(0, t + FADE_OUT);
    c.src.stop(t + FADE_OUT + 0.05);
  }
}
