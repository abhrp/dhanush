import { AssetLoader } from "./loader";

/**
 * Recorded sounds, decoded once into the audio context and played as
 * one-shots. A sound that has not loaded (or failed to) simply isn't
 * there: callers fall back to their synthesized version.
 */
export class SampleBank<Name extends string> {
  private readonly buffers = new Map<Name, AudioBuffer>();
  private loading: Promise<void> | null = null;

  constructor(
    private readonly files: Record<Name, string>,
    private readonly loader: AssetLoader = new AssetLoader(),
    /** Samples not worth waiting for: left out of `paths`, but loaded by load() all the same. */
    private readonly late: ReadonlySet<Name> = new Set(),
  ) {}

  /** The files to preload behind the spinner (all but the late ones). */
  get paths(): string[] {
    return (Object.entries(this.files) as [Name, string][]).filter(([n]) => !this.late.has(n)).map(([, f]) => f);
  }

  /** Fetch and decode every sample (once); failures are skipped. */
  load(ctx: BaseAudioContext): Promise<void> {
    this.loading ??= Promise.all(
      (Object.entries(this.files) as [Name, string][]).map(([name, file]) =>
        this.loader
          .fetch(file)
          .then((data) => ctx.decodeAudioData(data.slice(0)))
          .then((buf) => void this.buffers.set(name, buf))
          .catch(() => undefined),
      ),
    ).then(() => undefined);
    return this.loading;
  }

  get(name: Name): AudioBuffer | undefined {
    return this.buffers.get(name);
  }

  /** Play a sample into `out`; false if it isn't loaded. */
  play(name: Name, ctx: BaseAudioContext, out: AudioNode, opts: { gain?: number; pan?: number; when?: number; rate?: number } = {}): boolean {
    const buf = this.buffers.get(name);
    if (!buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = opts.gain ?? 1;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan ?? 0));
    src.connect(g).connect(p).connect(out);
    src.start(opts.when ?? ctx.currentTime);
    return true;
  }
}
