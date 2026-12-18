import { ARCHERS, type ArcherId } from "./archers.ts";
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
export type ArtSet = Partial<Record<ArtPart, string>> & {
  /** His death, played when he falls (I7): fetched once the duel is under way, never waited for. */
  fall?: string;
};

/**
 * Archers with rendered art. Rendered art appears only when both sides of a
 * duel have a set, so a duel never mixes the two looks.
 */
/** Archers whose figure has been rendered (tools/blender/looks.ts, `npm run art -- archer-<id>`). */
export const RENDERED_ARCHERS: readonly ArcherId[] = Object.keys(ARCHERS) as ArcherId[];

/** Archers with a rendered portrait (public/portraits/<id>.webp, `npm run art:portraits`): every rendered archer. */
export const PORTRAITS: ReadonlySet<ArcherId> = new Set(RENDERED_ARCHERS);

/** Horse coats with a rendered team (tools/blender/horse.py --coat), as [atlas, coat colour]. */
export const HORSE_COATS: readonly (readonly [string, string])[] = [
  ["horse-white", "#f2efe6"],
  ["horse-grey", "#a6a39c"],
  ["horse-dun", "#c4a574"],
  ["horse-chestnut", "#9b5a30"],
  ["horse-bay", "#6e4a30"],
  ["horse-black", "#2e2b28"],
];

/** The rendered team nearest an archer's horse colour (archers.ts). */
export function coatFor(colour: string): string {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r, g, b] = rgb(colour);
  let best = HORSE_COATS[0][0];
  let bestD = Infinity;
  for (const [atlas, c] of HORSE_COATS) {
    const [r2, g2, b2] = rgb(c);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) [best, bestD] = [atlas, d];
  }
  return best;
}

/**
 * Who drives each archer's chariot in the rendered art (plan §5.3a):
 * Krishna for Arjuna (§3.1); every other archer his own sarathi in his
 * livery (Sumitra for Abhimanyu, Indrasena for Yudhishthira; looks.ts),
 * and Shalya for Karna when he meets Arjuna (see sceneOf).
 */
export function charioteerOf(id: ArcherId): string {
  return id === "arjuna" ? "sarathi-krishna" : `sarathi-${id}`;
}

/** Shalya, king of Madra, who drove Karna's chariot against Arjuna on the seventeenth day. */
export const SHALYA = "sarathi-king-shalya";
/** Archers whose death has been rendered (`npm run art -- archer-<id>-fall`); the others fall by the lean. */
export const FALL_ARCHERS: readonly ArcherId[] = ["arjuna"];

export const ART_SETS: Partial<Record<ArcherId, ArtSet>> = Object.fromEntries(
  RENDERED_ARCHERS.map((id) => [
    id,
    {
      chariot: "ratha",
      wheel: "ratha",
      banner: "banners",
      horses: coatFor(ARCHERS[id].horse),
      archer: `archer-${id}`,
      arms: `archer-${id}`,
      charioteer: charioteerOf(id),
      ...(FALL_ARCHERS.includes(id) ? { fall: `archer-${id}-fall` } : {}),
    },
  ]),
);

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
  "arjuna:9": "dusk", // Bhishma falls as the tenth day ends
  "arjuna:10": "dusk", // Karna, in the afternoon of the seventeenth day
  "karna:9": "night", // Ghatotkacha, the night battle
  "karna:10": "dusk",
  "bhishma:1": "dusk", // Shweta falls at the close of the first day
  "bhishma:7": "storm", // Ghatotkacha's illusions darken the sky
  "bhishma:10": "dusk",
  "drona:3": "dawn", // Virata and Drupada fall at daybreak on the fifteenth day, after the night battle
  "drona:4": "dawn",
  "drona:5": "night", // Satyaki, in the night battle of the fourteenth
  "abhimanyu:1": "dawn", // the thirteenth day: into the Chakravyuha at sunrise
  "abhimanyu:10": "dusk", // and fallen in it before evening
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
  let art = realArt && player && enemy ? { player, enemy } : null;
  if (art && duel.player === "karna" && duel.opponent === "arjuna") art = { ...art, player: { ...art.player, charioteer: SHALYA } };
  if (art && duel.player === "arjuna" && duel.opponent === "karna") art = { ...art, enemy: { ...art.enemy, charioteer: SHALYA } };
  return { light, art, env: art ? (ENVIRONMENTS[light] ?? null) : null };
}

/** Every atlas a scene needs, each once. */
/** Arrows, drops, splinters, dust and splashes for rendered-art duels (tools/blender/fx.py). */
export const FX_ATLAS = "fx";
/** The astras' flipbooks (fire, smoke, dust, mist): loaded after Begin, never waited for. */
export const ASTRA_ATLAS = "fx-astra";

/** Atlases a rendered-art scene loads once the duel is under way (after its normal maps): the deaths, then the astras. */
export function lateAtlases(scene: DuelScene): string[] {
  if (!scene.art) return [];
  const falls = [scene.art.player.fall, scene.art.enemy.fall].filter((n): n is string => !!n);
  return [...new Set([...falls, ASTRA_ATLAS])];
}

/** The atlases a scene draws from the start (Begin waits for their colour pages). */
export function sceneAtlases(scene: DuelScene): string[] {
  if (!scene.art) return [];
  const drawn = (set: ArtSet) => ART_PARTS.map((p) => set[p]);
  const names = [scene.env, FX_ATLAS, ...drawn(scene.art.player), ...drawn(scene.art.enemy)];
  return [...new Set(names.filter((n): n is string => !!n))];
}

/** Where an atlas's manifest is served (before the base path). */
export function atlasUrl(name: string): string {
  return `/atlases/${name}/${name}.json`;
}
