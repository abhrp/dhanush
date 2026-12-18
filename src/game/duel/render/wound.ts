/**
 * The blood of an arrow wound, as it behaves: it soaks into the cloth round
 * the hole, spreading as diffusion does (with the square root of time) and
 * wicking a little downward; it runs down from there in a trickle that
 * slows as it thins, with a bead at its front where the next drop gathers;
 * drops fall from that bead, quickly at first, then further apart as the
 * wound slows. Fresh blood is bright; it darkens as it meets the air.
 *
 * Shapes are in the body's frame (px, facing +x, y down), from the wound,
 * and each wound keeps its own look (seeded by where and when it struck).
 * `down` is the direction of the ground in that frame, as an angle from
 * straight down (the body leaning by `a` sees the ground at -a).
 */

export interface WoundBlood {
  /** The soak in the cloth: overlapping blots, the first the largest. */
  blots: { x: number; y: number; r: number; alpha: number }[];
  /** The trickle running down from it: points along it, each with its width. */
  run: { x: number; y: number; w: number }[];
  /** The bead at the trickle's front (null before it has run). */
  bead: { x: number; y: number; r: number } | null;
  /** 0xRRGGBB: fresh, darkening with age. */
  color: number;
}

const FRESH = [0x86, 0x0b, 0x12];
const DARK = [0x4a, 0x07, 0x0a];
/** Seconds for exposed blood to darken fully. */
const DARKEN = 8;
/** The soak's radius: the hole, and what it spreads to. */
const SOAK = { hole: 1.2, min: 2.6, spread: 2.2, time: 2.5 };
/** The trickle: when it starts, how far it can run, how fast it slows. */
const RUN = { start: 0.15, min: 9, spread: 12, slow: 1.1, step: 1.5 };
/** Drips: from when the trickle has run, every `gap` s, lengthening by `slow` s per s. */
const DRIP = { start: 0.6, gap: 0.45, slow: 0.12 };

/** A wound's seed, from where and when it struck. */
export function woundSeed(at: number, dx: number, y: number): number {
  return Math.abs(Math.floor(at * 1009 + dx * 31 + y * 17)) % 2147483647 || 1;
}

function rand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(a: number[], b: number[], k: number): number {
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * k));
  return (c[0] << 16) | (c[1] << 8) | c[2];
}

/** How far the trickle has run by `age` (px). */
function runLength(r: () => number, age: number): number {
  const max = RUN.min + RUN.spread * r();
  const t = age - RUN.start;
  return t <= 0 ? 0 : max * (1 - Math.exp(-t / RUN.slow));
}

export function woundBlood(seed: number, age: number, down = 0): WoundBlood {
  const r = rand(seed);
  const t = Math.max(0, age);
  const color = mix(FRESH, DARK, Math.min(1, t / DARKEN));
  const full = SOAK.min + SOAK.spread * r();
  const soak = SOAK.hole + (full - SOAK.hole) * Math.sqrt(Math.min(1, t / SOAK.time));
  const dx = -Math.sin(down);
  const dy = Math.cos(down);
  // Wettest at the hole, fainter where it has wicked out to.
  const blots = [{ x: dx * soak * 0.3, y: dy * soak * 0.3, r: soak, alpha: 0.55 }];
  for (let i = 0; i < 3; i++) {
    // Lobes, pulled downward as the cloth wicks.
    const a = (r() - 0.5) * Math.PI * 1.4;
    const d = soak * (0.45 + 0.35 * r());
    const along = Math.cos(a) * d * 0.9 + soak * 0.2;
    const across = Math.sin(a) * d;
    blots.push({ x: dx * along - dy * across, y: dy * along + dx * across, r: soak * (0.4 + 0.3 * r()), alpha: 0.35 });
  }
  blots.push({ x: 0, y: 0, r: Math.min(soak, SOAK.hole + 0.6), alpha: 0.8 });
  const phase = r() * Math.PI * 2;
  const wander = (r() - 0.5) * 0.12;
  const length = runLength(r, t);
  const run: WoundBlood["run"] = [];
  let bead: WoundBlood["bead"] = null;
  if (length > 0.5) {
    const n = Math.max(2, Math.ceil(length / RUN.step));
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * length;
      // It wanders across the folds of the cloth as it runs.
      const side = Math.sin(s * 0.45 + phase) * 0.7 + s * wander;
      run.push({ x: dx * s - dy * side, y: dy * s + dx * side, w: 1.9 - 0.8 * (i / n) });
    }
    const tip = run[run.length - 1];
    if (length > 2) bead = { x: tip.x, y: tip.y, r: 1.25 };
  }
  return { blots, run, bead, color };
}

/** Where the next drop gathers: the trickle's front (or the wound itself, before it has run). */
export function woundTip(seed: number, age: number, down = 0): { x: number; y: number } {
  const b = woundBlood(seed, age, down);
  return b.bead ?? { x: 0, y: 0 };
}

/** How many drops have fallen from a wound by `age`: quickly at first, then further apart. */
export function dripsBy(seed: number, age: number): number {
  const t = age - DRIP.start - rand(seed ^ 0x5bd1e995)() * 0.3;
  if (t <= 0) return 0;
  return Math.floor(Math.log(1 + (DRIP.slow * t) / DRIP.gap) / DRIP.slow) + 1;
}
