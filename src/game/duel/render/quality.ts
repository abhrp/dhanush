/** The effects tier (bloom, grade, film, lighting): a player setting; "auto" adapts to the device. */
export type Quality = "auto" | "low" | "medium" | "high" | "ultra";
export type Tier = Exclude<Quality, "auto">;

/** The most pixels drawn. "auto": the screen's own, capped by the effects tier and lowered if frames run slow. */
export type Resolution = "auto" | "1080p" | "1440p" | "4k" | "native";
/** Film grain: "auto" is on up to 1440p and off above, where it reads as noise. */
export type Grain = "auto" | "on" | "off";

/** The player's graphics settings (the settings dialog, I9). */
export interface Graphics {
  resolution: Resolution;
  /** A manual render scale under the resolution, 0.5–1, for slow devices. */
  scale: number;
  effects: Quality;
  grain: Grain;
}

export const DEFAULT_GRAPHICS: Graphics = { resolution: "auto", scale: 1, effects: "auto", grain: "auto" };
export const RESOLUTIONS: readonly Resolution[] = ["auto", "1080p", "1440p", "4k", "native"];
const QUALITIES: readonly Quality[] = ["auto", "low", "medium", "high", "ultra"];
const GRAINS: readonly Grain[] = ["auto", "on", "off"];

/** Pixels per logical unit (the stage is 540 units tall) for each fixed resolution. */
const RESOLUTION_CAP: Record<Exclude<Resolution, "auto">, number> = {
  "1080p": 1080 / 540,
  "1440p": 1440 / 540,
  "4k": 2160 / 540,
  native: Infinity,
};

/**
 * Saved graphics settings, made whole: from today's record, or from the one
 * graphics quality saved before I9 (it becomes the effects tier, with the
 * resolution left to Auto, which draws as that tier did).
 */
export function loadGraphics(saved: unknown, oldQuality?: unknown): Graphics {
  const g = { ...DEFAULT_GRAPHICS };
  if (saved && typeof saved === "object") {
    const s = saved as Partial<Record<keyof Graphics, unknown>>;
    if (RESOLUTIONS.includes(s.resolution as Resolution)) g.resolution = s.resolution as Resolution;
    if (typeof s.scale === "number" && Number.isFinite(s.scale)) g.scale = Math.min(1, Math.max(0.5, s.scale));
    if (QUALITIES.includes(s.effects as Quality)) g.effects = s.effects as Quality;
    if (GRAINS.includes(s.grain as Grain)) g.grain = s.grain as Grain;
  } else if (QUALITIES.includes(oldQuality as Quality)) g.effects = oldQuality as Quality;
  return g;
}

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
 * resolution (or for Auto by the tier), times the adaptive and the manual
 * render scale (never below half a pixel per unit).
 */
export function pixelsPerUnit(cssWidth: number, dpr: number, stageWidth: number, q: AdaptiveQuality): number {
  return Math.max(0.5, Math.min(q.cap, (cssWidth / stageWidth) * dpr) * q.scale * q.graphics.scale);
}

/** Whether to draw film grain at `ppu` pixels per unit (the stage is 540 units tall). */
export function grainOn(g: Graphics, spec: QualitySpec, ppu: number): boolean {
  if (!spec.film || g.grain === "off") return false;
  return g.grain === "on" || ppu * 540 <= 1440 + 1;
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
 * Picks the tier and render scale. Fixed settings stay; from measured frame
 * times an Auto resolution first lowers the render scale, then Auto effects
 * lower the tier, and both climb back after a stretch of fast frames (the
 * tier never above High on its own).
 */
export class AdaptiveQuality {
  readonly graphics: Graphics;
  tier: Tier;
  scaleStep = 0;
  private sum = 0;
  private count = 0;
  private sinceCheck = 0;
  private fastFor = 0;

  /** A whole Graphics, or (as before I9) just an effects tier. */
  constructor(setting: Graphics | Quality) {
    this.graphics = typeof setting === "string" ? { ...DEFAULT_GRAPHICS, effects: setting } : setting;
    const effects = this.graphics.effects;
    this.tier = effects === "auto" ? "high" : effects;
  }

  /** The effects setting (Auto or a tier). */
  get setting(): Quality {
    return this.graphics.effects;
  }

  /** The most pixels per unit: the fixed resolution's, or for Auto the tier's. */
  get cap(): number {
    const r = this.graphics.resolution;
    return r === "auto" ? this.spec.maxRes : RESOLUTION_CAP[r];
  }

  private get adaptsScale(): boolean {
    return this.graphics.resolution === "auto";
  }

  private get adaptsTier(): boolean {
    return this.graphics.effects === "auto";
  }

  get scale(): number {
    return SCALES[this.scaleStep];
  }

  get spec(): QualitySpec {
    return QUALITY[this.tier];
  }

  /** Feed one frame interval (ms); true if tier or scale changed. */
  frame(ms: number): boolean {
    if ((!this.adaptsScale && !this.adaptsTier) || ms <= 0 || ms > IGNORE_MS) return false;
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
    if (this.adaptsScale && this.scaleStep < SCALES.length - 1) {
      this.scaleStep++;
      return true;
    }
    const i = TIERS.indexOf(this.tier);
    if (!this.adaptsTier || i === 0) return false;
    this.tier = TIERS[i - 1];
    this.scaleStep = 0;
    return true;
  }

  private up(): boolean {
    if (this.adaptsScale && this.scaleStep > 0) {
      this.scaleStep--;
      return true;
    }
    const i = TIERS.indexOf(this.tier);
    if (!this.adaptsTier || this.tier === "high" || i === TIERS.length - 1) return false;
    this.tier = TIERS[i + 1];
    return true;
  }
}
