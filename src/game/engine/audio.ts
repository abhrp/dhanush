/**
 * Owns the AudioContext. Browsers only allow audio after a user gesture,
 * so call unlock() from a click or key handler (e.g. the Start button).
 *
 * Sounds play into a per-round bus. newRound() and stopAll() fade the
 * current bus out, so nothing from a finished round carries over.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private music: GainNode | null = null;
  private muted = false;

  constructor(private readonly volume = 0.7) {}

  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const ctx = new AudioContext();
      const comp = ctx.createDynamicsCompressor(); // keeps stacked sounds from clipping
      comp.threshold.value = -12;
      comp.ratio.value = 4;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(comp).connect(ctx.destination);
      // Music has its own bus so ending a round doesn't stop the score.
      const music = ctx.createGain();
      music.connect(master);
      this.ctx = ctx;
      this.master = master;
      this.music = music;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  /** The context and the current round's bus, or null before unlock() / after stopAll(). */
  get output(): { ctx: AudioContext; out: AudioNode } | null {
    return this.ctx && this.bus ? { ctx: this.ctx, out: this.bus } : null;
  }

  /** The context and the music bus (lives across rounds), or null before unlock(). */
  get musicOutput(): { ctx: AudioContext; out: AudioNode } | null {
    return this.ctx && this.music ? { ctx: this.ctx, out: this.music } : null;
  }

  /** Fade out whatever is playing and open a fresh bus for a new round. */
  newRound(): void {
    this.stopAll(0.08);
    if (!this.ctx || !this.master) return;
    this.bus = this.ctx.createGain();
    this.bus.connect(this.master);
  }

  /** Fade out everything playing (over `fade` seconds) and accept no new sounds until newRound(). */
  stopAll(fade = 0.2): void {
    const bus = this.bus;
    this.bus = null;
    if (!bus || !this.ctx) return;
    const t = this.ctx.currentTime;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setValueAtTime(bus.gain.value, t);
    bus.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => bus.disconnect(), (fade + 0.1) * 1000);
  }

  /** Freeze all audio in place (pause), and pick it up again on resume(). */
  suspend(): void {
    if (this.ctx?.state === "running") void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  close(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
    this.bus = null;
    this.music = null;
  }
}
