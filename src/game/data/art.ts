import type { ArcherId } from "./archers";
import type { DuelDef } from "./duels";

/** Lighting presets for the field (plan §5.4). They follow the war day and the narration. */
export const TIMES_OF_DAY = ["dawn", "noon", "dusk", "night", "storm"] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];
export const isTimeOfDay = (s: string | null): s is TimeOfDay => (TIMES_OF_DAY as readonly (string | null)[]).includes(s);

/**
 * The parts of a chariot that can have pre-rendered art, back to front as
 * they are drawn.
 */
export const ART_PARTS = ["banner", "horses", "wheel", "archer", "charioteer", "chariot", "arms"] as const;
export type ArtPart = (typeof ART_PARTS)[number];

/**
 * Pre-rendered art for one archer's chariot: for each part, the name of an
 * atlas in public/atlases/<name>/<name>.json. A part with no atlas is drawn
 * with the canvas art (the charioteer, who has none, is left out). The
 * chariot atlas also carries the draught pole and the banner staff; the
 * banner atlas holds each archer's cloth by archer id.
 */
export type ArtSet = Partial<Record<ArtPart, string>>;

/**
 * Archers with rendered art. Rendered art appears only when both sides of a
 * duel have a set, so a duel never mixes the two looks.
 */
export const ART_SETS: Partial<Record<ArcherId, ArtSet>> = {
  arjuna: { chariot: "ratha", wheel: "ratha", banner: "banners", horses: "horse-white", archer: "archer-arjuna", arms: "archer-arjuna", charioteer: "sarathi-krishna" },
  susharma: { chariot: "ratha", wheel: "ratha", banner: "banners", horses: "horse-bay", archer: "archer-susharma", arms: "archer-susharma", charioteer: "sarathi" },
};

/** The rendered backdrop (sky, hills, armies, ground) for each time of day that has one. */
export const ENVIRONMENTS: Partial<Record<TimeOfDay, string>> = {
  dawn: "env-dawn",
  noon: "env-noon",
  dusk: "env-dusk",
  night: "env-night",
  storm: "env-storm",
};

/** Time of day by duel ("hero:slot"), where the epic or the narration sets it. Default noon. */
const LIGHT: Record<string, TimeOfDay> = {
  "arjuna:1": "dusk", // Susharma's sworn band draws Arjuna away to the south
  "arjuna:6": "dusk", // Jayadratha, before the sun sets
  "karna:9": "night", // Ghatotkacha, the night battle
};

/** How a duel is staged: its light, and the art for each side (null: canvas art). */
export interface DuelScene {
  light: TimeOfDay;
  art: { player: ArtSet; enemy: ArtSet } | null;
  /** Backdrop atlas, in scenes with rendered art (else the canvas background). */
  env: string | null;
}

/**
 * Rendered art shows where both archers have an art set (`realArt` false, from ?art=0, keeps the drawn look).
 * `light` overrides the time of day (?light=, to preview the presets).
 */
export function sceneOf(duel: DuelDef, realArt: boolean, lightOverride?: TimeOfDay): DuelScene {
  const player = ART_SETS[duel.player];
  const enemy = ART_SETS[duel.opponent];
  const light = lightOverride ?? LIGHT[`${duel.player}:${duel.slot}`] ?? "noon";
  const art = realArt && player && enemy ? { player, enemy } : null;
  return { light, art, env: art ? (ENVIRONMENTS[light] ?? null) : null };
}

/** Every atlas a scene needs, each once. */
/** Arrows, drops, splinters, dust and splashes for rendered-art duels (tools/blender/fx.py). */
export const FX_ATLAS = "fx";
/** The astras' flipbooks (fire, smoke, dust, mist): loaded after Begin, never waited for. */
export const ASTRA_ATLAS = "fx-astra";

/** Atlases a rendered-art scene loads once the duel is under way (after its normal maps). */
export function lateAtlases(scene: DuelScene): string[] {
  return scene.art ? [ASTRA_ATLAS] : [];
}

export function sceneAtlases(scene: DuelScene): string[] {
  if (!scene.art) return [];
  const names = [scene.env, FX_ATLAS, ...Object.values(scene.art.player), ...Object.values(scene.art.enemy)];
  return [...new Set(names.filter((n): n is string => !!n))];
}

/** Where an atlas's manifest is served (before the base path). */
export function atlasUrl(name: string): string {
  return `/atlases/${name}/${name}.json`;
}
