/**
 * The recorded sounds' files (public/sfx, cut by tools/audio/sfx.ts; see
 * CREDITS.md). A module of plain data, so the build tools can read it too.
 */
export type SampleName =
  | "bow-draw"
  | "bow-shoot"
  | "arrow-pass"
  | "hooves-gallop"
  | "hooves-trot"
  | "astra-fire"
  | "astra-blast"
  | "astra-flare"
  | "astra-rain"
  | "astra-deluge"
  | "astra-gust"
  | "astra-gale"
  | "astra-radiance"
  | "astra-thunder"
  | "astra-boom"
  | "astra-brahma"
  | "astra-clash-1"
  | "astra-clash-2"
  | "astra-clash-3"
  | "astra-cataclysm"
  | "conch-call"
  | "horse-neigh"
  | "grunt-1"
  | "grunt-2"
  | "grunt-3";

export const SAMPLE_FILES: Record<SampleName, string> = {
  "bow-draw": "/sfx/bow-draw.mp3",
  "bow-shoot": "/sfx/bow-shoot.mp3",
  "arrow-pass": "/sfx/arrow-pass.mp3",
  "hooves-gallop": "/sfx/hooves-gallop.mp3",
  "hooves-trot": "/sfx/hooves-trot.mp3",
  "astra-fire": "/sfx/astra-fire.mp3",
  "astra-blast": "/sfx/astra-blast.mp3",
  "astra-flare": "/sfx/astra-flare.mp3",
  "astra-rain": "/sfx/astra-rain.mp3",
  "astra-deluge": "/sfx/astra-deluge.mp3",
  "astra-gust": "/sfx/astra-gust.mp3",
  "astra-gale": "/sfx/astra-gale.mp3",
  "astra-radiance": "/sfx/astra-radiance.mp3",
  "astra-thunder": "/sfx/astra-thunder.mp3",
  "astra-boom": "/sfx/astra-boom.mp3",
  "astra-brahma": "/sfx/astra-brahma.mp3",
  "astra-clash-1": "/sfx/astra-clash-1.mp3",
  "astra-clash-2": "/sfx/astra-clash-2.mp3",
  "astra-clash-3": "/sfx/astra-clash-3.mp3",
  "astra-cataclysm": "/sfx/astra-cataclysm.mp3",
  "conch-call": "/sfx/conch-call.mp3",
  "horse-neigh": "/sfx/horse-neigh.mp3",
  "grunt-1": "/sfx/grunt-1.mp3",
  "grunt-2": "/sfx/grunt-2.mp3",
  "grunt-3": "/sfx/grunt-3.mp3",
};

/**
 * Samples the duel need not wait for (the astras': nobody looses one in
 * the first seconds): fetched after it begins, synthesized until then.
 */
export const LATE_SAMPLES: ReadonlySet<SampleName> = new Set(
  (Object.keys(SAMPLE_FILES) as SampleName[]).filter((n) => n.startsWith("astra-")),
);
