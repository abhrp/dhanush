import { asset } from "./assets";

/** One file to load, with its size in bytes when known (from a manifest). */
export interface LoadItem {
  path: string;
  bytes?: number;
}

/** Bytes loaded so far against the total; total is 0 while unknown. */
export interface LoadProgress {
  loaded: number;
  total: number;
}

type Fetcher = (url: string) => Promise<Response>;

/**
 * Fetches game assets once, reporting byte progress as they stream in.
 * Everything that loads game files (music today, art and sound packs
 * next) goes through one loader, so a duel can wait for exactly what it
 * needs and show how far along it is.
 */
export class AssetLoader {
  private readonly files = new Map<string, Promise<ArrayBuffer>>();
  private readonly got = new Map<string, number>();
  private readonly size = new Map<string, number>();

  constructor(private readonly fetcher: Fetcher = (u) => fetch(u)) {}

  /** The file's bytes; fetched once and shared by every caller. A failure is forgotten, so it can be retried. */
  fetch(path: string, bytes?: number): Promise<ArrayBuffer> {
    let p = this.files.get(path);
    if (!p) {
      if (bytes) this.size.set(path, bytes);
      p = this.stream(path).catch((err: unknown) => {
        this.files.delete(path);
        this.got.delete(path);
        throw err;
      });
      this.files.set(path, p);
    }
    return p;
  }

  /** Progress over a set of files (those not started count as nothing loaded yet). */
  progress(items: readonly LoadItem[]): LoadProgress {
    let loaded = 0;
    let total = 0;
    let unknown = false;
    for (const it of items) {
      loaded += this.got.get(it.path) ?? 0;
      const t = it.bytes ?? this.size.get(it.path);
      if (t) total += t;
      else unknown = true;
    }
    return { loaded, total: unknown ? 0 : total };
  }

  /** Load every file; `onProgress` is called as bytes arrive. */
  async loadAll(items: readonly LoadItem[], onProgress?: (p: LoadProgress) => void): Promise<void> {
    const report = () => onProgress?.(this.progress(items));
    report();
    const timer = onProgress ? setInterval(report, 100) : null;
    try {
      await Promise.all(items.map((it) => this.fetch(it.path, it.bytes)));
    } finally {
      if (timer) clearInterval(timer);
      report();
    }
  }

  private async stream(path: string): Promise<ArrayBuffer> {
    const res = await this.fetcher(asset(path));
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const header = Number(res.headers.get("content-length"));
    if (header > 0 && !this.size.has(path)) this.size.set(path, header);
    if (!res.body) {
      const buf = await res.arrayBuffer();
      this.got.set(path, buf.byteLength);
      return buf;
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      n += value.byteLength;
      this.got.set(path, n);
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.byteLength;
    }
    this.size.set(path, n);
    return out.buffer;
  }
}
