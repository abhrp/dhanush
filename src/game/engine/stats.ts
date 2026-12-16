/**
 * Frame timing, cheap enough to keep on all the time: a histogram of frame
 * intervals (1 ms buckets) plus the cost of updates and rendering.
 */
export class FrameStats {
  private readonly buckets = new Uint32Array(101); // 0–99 ms, and 100+
  private count = 0;
  private sum = 0;
  private max = 0;
  private recent = 0;
  updateMs = 0;
  renderMs = 0;

  frame(ms: number): void {
    if (ms <= 0) return;
    this.buckets[Math.min(100, Math.floor(ms))]++;
    this.count++;
    this.sum += ms;
    if (ms > this.max) this.max = ms;
    this.recent = this.recent ? this.recent * 0.95 + ms * 0.05 : ms;
  }

  reset(): void {
    this.buckets.fill(0);
    this.count = this.sum = this.max = this.recent = 0;
  }

  /** The frame time (ms) under which fraction `p` of frames fall. */
  percentile(p: number): number {
    let need = Math.ceil(this.count * p);
    for (let i = 0; i < this.buckets.length; i++) {
      need -= this.buckets[i];
      if (need <= 0) return i + 1;
    }
    return this.max;
  }

  summary(): { frames: number; fps: number; avgMs: number; p95Ms: number; p99Ms: number; maxMs: number; longFrames: number; updateMs: number; renderMs: number } {
    let long = 0;
    for (let i = 34; i < this.buckets.length; i++) long += this.buckets[i];
    const avg = this.count ? this.sum / this.count : 0;
    return {
      frames: this.count,
      fps: this.recent ? 1000 / this.recent : 0,
      avgMs: round(avg),
      p95Ms: this.percentile(0.95),
      p99Ms: this.percentile(0.99),
      maxMs: round(this.max),
      longFrames: long,
      updateMs: round(this.updateMs),
      renderMs: round(this.renderMs),
    };
  }
}

function round(x: number): number {
  return Math.round(x * 100) / 100;
}
