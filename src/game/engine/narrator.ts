import type { AudioEngine } from "./audio";
import { AssetLoader } from "./loader";

const DUCK = 0.3; // music level under the voice

/**
 * Plays one narration at a time on the AudioEngine's voice bus, ducking
 * the music under it, and reports the playback time (for captions) each
 * frame until it ends or is stopped.
 */
export class Narrator {
  private current: { src: AudioBufferSourceNode; raf: number } | null = null;
  private ticket = 0;

  constructor(
    private readonly audio: AudioEngine,
    private readonly loader: AssetLoader = new AssetLoader(),
  ) {}

  /** Speak `file`; `onTime` gets seconds into it each frame, then null when it ends. */
  async play(file: string, onTime: (t: number | null) => void): Promise<void> {
    this.stop();
    const ticket = ++this.ticket;
    const o = this.audio.voiceOutput;
    if (!o) return onTime(null);
    let buf: AudioBuffer;
    try {
      buf = await o.ctx.decodeAudioData((await this.loader.fetch(file)).slice(0));
    } catch {
      return onTime(null); // no voice is better than a broken intro
    }
    if (ticket !== this.ticket) return;
    const src = o.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(o.out);
    const startedAt = o.ctx.currentTime + 0.05;
    src.start(startedAt);
    this.audio.duckMusic(DUCK);
    const tick = () => {
      if (ticket !== this.ticket) return;
      onTime(Math.max(0, o.ctx.currentTime - startedAt));
      if (this.current) this.current.raf = requestAnimationFrame(tick);
    };
    this.current = { src, raf: requestAnimationFrame(tick) };
    src.onended = () => {
      if (ticket !== this.ticket) return;
      this.finish();
      onTime(null);
    };
  }

  get speaking(): boolean {
    return this.current !== null;
  }

  stop(): void {
    this.ticket++;
    if (!this.current) return;
    try {
      this.current.src.stop();
    } catch {
      // not started yet
    }
    this.finish();
  }

  private finish(): void {
    if (this.current) cancelAnimationFrame(this.current.raf);
    this.current = null;
    this.audio.duckMusic(1);
  }
}
