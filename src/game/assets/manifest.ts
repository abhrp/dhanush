/**
 * Sprite atlas manifest (written by tools/pack, read by the game).
 * Every render pass of a set (beauty, normal, material mask, emission)
 * shares one layout, so a frame's rectangle is the same on every page.
 */

export const MANIFEST_VERSION = 1;

export const PASSES = ["beauty", "normal", "mask", "emission"] as const;
export type Pass = (typeof PASSES)[number];

/** File suffix of each pass, in source renders and on atlas pages: name.normal.png. */
export const PASS_SUFFIX: Record<Pass, string> = { beauty: "", normal: ".normal", mask: ".mask", emission: ".emit" };

export interface AtlasPage {
  w: number;
  h: number;
  /** One file per pass and format, relative to the manifest. */
  files: Partial<Record<Pass, PageFiles>>;
}

export interface PageFiles {
  /** Only where there is no WebP (packed with --no-webp, or --png to keep both): every WebGL2 browser decodes WebP. */
  png?: string;
  webp?: string;
  ktx2?: string;
  /** Sizes in bytes, for budgets and the loading spinner. */
  bytes: { png?: number; webp?: number; ktx2?: number };
}

export interface AtlasFrame {
  page: number;
  /** Rectangle on the page, px. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where the trimmed rectangle sat in the untrimmed render, px. */
  ox: number;
  oy: number;
  /** Untrimmed render size, px. */
  sw: number;
  sh: number;
  /** The frame's origin in untrimmed render px (e.g. wheel axle on the ground). */
  pivot: [number, number];
  /** Named points in untrimmed render px (bow hand, banner top, hoof). */
  anchors?: Record<string, [number, number]>;
}

export interface AtlasAnimation {
  frames: string[];
  fps: number;
  loop: boolean;
  /** Named events at frame indices (hoof contact, release). */
  events?: Record<string, number[]>;
}

export interface AtlasManifest {
  version: typeof MANIFEST_VERSION;
  name: string;
  /** Render px per world unit (world units are the 960×540 stage). */
  scale: number;
  passes: Pass[];
  pages: AtlasPage[];
  frames: Record<string, AtlasFrame>;
  animations: Record<string, AtlasAnimation>;
}
