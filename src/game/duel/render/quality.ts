/** Graphics quality: a player setting; "auto" adapts to the device. */
export type Quality = "auto" | "low" | "medium" | "high" | "ultra";
export type Tier = Exclude<Quality, "auto">;

export interface QualitySpec {
  /**
   * Most pixels per logical unit (before the adaptive render scale). The stage
   * is 540 units tall, so 2 draws up to 1080p, 2.67 up to 1440p and 4 up to 4K.
   */
  maxRes: number;
  bloom: boolean;
  /** Bloom blur passes: more is smoother and costlier. */
  bloomQuality: number;
  /** Colour grade (contrast, saturation). */
  grade: boolean;
  /** Vignette and film grain. */
  film: boolean;
  /** Light the rendered actors from their normal maps (render/lights.ts). */
  lighting: boolean;
}

export const QUALITY: Record<Tier, QualitySpec> = {
  low: { maxRes: 1, bloom: false, bloomQuality: 0, grade: false, film: false, lighting: false },
  medium: { maxRes: 1.5, bloom: true, bloomQuality: 3, grade: true, film: false, lighting: true },
  high: { maxRes: 1440 / 540, bloom: true, bloomQuality: 4, grade: true, film: true, lighting: true },
  ultra: { maxRes: 2160 / 540, bloom: true, bloomQuality: 8, grade: true, film: true, lighting: true },
};

/**
 * Pixels per logical unit for a stage drawn `cssWidth` CSS px wide on a screen
 * of `dpr` device pixels per CSS px: the screen's own pixels, capped by the
 * tier, times the adaptive render scale (never below half a pixel per unit).
 */
export function pixelsPerUnit(cssWidth: number, dpr: number, stageWidth: number, q: AdaptiveQuality): number {
  return Math.max(0.5, Math.min(q.spec.maxRes, (cssWidth / stageWidth) * dpr) * q.scale);
}

const TIERS: Tier[] = ["low", "medium", "high", "ultra"];
/** Frames slower than this on average (ms) step quality down… */
const SLOW_MS = 18.5;
/** …and faster than this for a while step it back up. */
const FAST_MS = 15;
const CHECK_EVERY = 2000;
const RECOVER_AFTER = 10000;
/** Longer gaps are pauses or hidden tabs, not slow frames. */
const IGNORE_MS = 100;
const SCALES = [1, 0.85, 0.7];

/**
 * Picks the tier and render scale. Manual settings are fixed; "auto" starts
 * at High and, from measured frame times, first lowers the render scale,
 * then the tier, and climbs back after a stretch of fast frames (never
 * above High on its own).
 */
export class AdaptiveQuality {
  tier: Tier;
  scaleStep = 0;
  private sum = 0;
  private count = 0;
  private sinceCheck = 0;
  private fastFor = 0;

  constructor(readonly setting: Quality) {
    this.tier = setting === "auto" ? "high" : setting;
  }

  get scale(): number {
    return SCALES[this.scaleStep];
  }

  get spec(): QualitySpec {
    return QUALITY[this.tier];
  }

  /** Feed one frame interval (ms); true if tier or scale changed. */
  frame(ms: number): boolean {
    if (this.setting !== "auto" || ms <= 0 || ms > IGNORE_MS) return false;
    this.sum += ms;
    this.count++;
    this.sinceCheck += ms;
    if (this.sinceCheck < CHECK_EVERY) return false;
    const avg = this.sum / this.count;
    this.sum = this.count = this.sinceCheck = 0;
    if (avg > SLOW_MS) {
      this.fastFor = 0;
      return this.down();
    }
    if (avg < FAST_MS) {
      this.fastFor += CHECK_EVERY;
      if (this.fastFor >= RECOVER_AFTER) {
        this.fastFor = 0;
        return this.up();
      }
    } else this.fastFor = 0;
    return false;
  }

  private down(): boolean {
    if (this.scaleStep < SCALES.length - 1) {
      this.scaleStep++;
      return true;
    }
    const i = TIERS.indexOf(this.tier);
    if (i === 0) return false;
    this.tier = TIERS[i - 1];
    this.scaleStep = 0;
    return true;
  }

  private up(): boolean {
    if (this.scaleStep > 0) {
      this.scaleStep--;
      return true;
    }
    const i = TIERS.indexOf(this.tier);
    if (this.tier === "high" || i === TIERS.length - 1) return false;
    this.tier = TIERS[i + 1];
    return true;
  }
}
