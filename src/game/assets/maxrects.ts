/**
 * MaxRects bin packing (best-short-side-fit), the usual choice for sprite
 * atlases: tight, fast enough for thousands of frames, and deterministic.
 * No rotation: sprites are drawn upright and normal maps would need
 * rotating too.
 */

export interface Size {
  w: number;
  h: number;
}

export interface Placed {
  /** Index into the input list. */
  index: number;
  page: number;
  x: number;
  y: number;
}

export interface PackOptions {
  /** Largest page side, px (2048 or 4096). */
  maxSize: number;
  /** Empty pixels around every sprite (stops bleeding under filtering). */
  padding: number;
  /** Round page sides up to a power of two (needed for some GPU formats). */
  pot?: boolean;
}

export interface PackResult {
  placed: Placed[];
  pages: Size[];
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Pack sizes into as few pages as needed. Throws if one sprite can't fit a page. */
export function packRects(sizes: readonly Size[], opt: PackOptions): PackResult {
  const pad = opt.padding;
  // Largest first (by longer side, then area) packs tightest; ties keep input order.
  const order = sizes
    .map((s, index) => ({ index, w: s.w + pad * 2, h: s.h + pad * 2 }))
    .sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h || a.index - b.index);
  for (const s of order) {
    if (s.w > opt.maxSize || s.h > opt.maxSize) {
      throw new Error(`Sprite ${s.index} (${s.w - pad * 2}×${s.h - pad * 2}) is larger than a ${opt.maxSize} px page`);
    }
  }

  const placed: Placed[] = [];
  const pages: Size[] = [];
  let left = order;
  while (left.length) {
    const page = new Bin(opt.maxSize, opt.maxSize);
    const next: typeof left = [];
    for (const s of left) {
      const at = page.insert(s.w, s.h);
      if (at) placed.push({ index: s.index, page: pages.length, x: at.x + pad, y: at.y + pad });
      else next.push(s);
    }
    pages.push(page.usedSize(opt.pot ?? false));
    left = next;
  }
  placed.sort((a, b) => a.index - b.index);
  return { placed, pages };
}

class Bin {
  // (No constructor parameter properties: Node runs this file with type stripping.)
  private free: Rect[];
  private maxX = 0;
  private maxY = 0;

  constructor(width: number, height: number) {
    this.free = [{ x: 0, y: 0, w: width, h: height }];
  }

  insert(w: number, h: number): Rect | null {
    let best: Rect | null = null;
    let bestShort = Infinity;
    let bestLong = Infinity;
    for (const f of this.free) {
      if (w > f.w || h > f.h) continue;
      const short = Math.min(f.w - w, f.h - h);
      const long = Math.max(f.w - w, f.h - h);
      if (short < bestShort || (short === bestShort && long < bestLong)) {
        best = { x: f.x, y: f.y, w, h };
        bestShort = short;
        bestLong = long;
      }
    }
    if (!best) return null;
    this.place(best);
    this.maxX = Math.max(this.maxX, best.x + w);
    this.maxY = Math.max(this.maxY, best.y + h);
    return best;
  }

  usedSize(pot: boolean): Size {
    // Multiples of 4 at least: block-compressed GPU formats (KTX2) need whole 4×4 blocks.
    const round = (n: number) => (pot ? 2 ** Math.ceil(Math.log2(Math.max(4, n))) : Math.ceil(Math.max(1, n) / 4) * 4);
    return { w: round(this.maxX), h: round(this.maxY) };
  }

  private place(r: Rect): void {
    const out: Rect[] = [];
    for (const f of this.free) {
      if (!overlaps(f, r)) {
        out.push(f);
        continue;
      }
      // Split the free rect around the used one (up to four new free rects).
      if (r.x > f.x) out.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
      if (r.x + r.w < f.x + f.w) out.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h });
      if (r.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
      if (r.y + r.h < f.y + f.h) out.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h });
    }
    // Drop free rects contained in another.
    this.free = out.filter((a, i) => !out.some((b, j) => i !== j && contains(b, a) && (!contains(a, b) || j < i)));
  }
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function contains(a: Rect, b: Rect): boolean {
  return b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
}
