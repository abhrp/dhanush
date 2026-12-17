/**
 * How each of the 29 archers looks in the rendered art (plan §5.1): a build,
 * an age, hair and its colour, a beard, a crown, armour and a bow, with the
 * robe, trim and hair colours from src/game/data/archers.ts so he reads as
 * himself in either art. tools/blender/art.ts passes a look to archer.py as
 * JSON (`npm run art -- archer-<id>`).
 */
import { ARCHERS, type ArcherId } from "../../src/game/data/archers.ts";

/** Body builds, as MakeHuman phenotypes (0–1 sliders). */
const BUILDS = {
  hero: { age: 0.42, muscle: 0.82, weight: 0.45, proportions: 0.9, height: 0.75 },
  youth: { age: 0.3, muscle: 0.62, weight: 0.4, proportions: 0.85, height: 0.62 },
  slender: { age: 0.45, muscle: 0.5, weight: 0.38, proportions: 0.8, height: 0.7 },
  standard: { age: 0.5, muscle: 0.68, weight: 0.52, proportions: 0.8, height: 0.68 },
  broad: { age: 0.5, muscle: 0.95, weight: 0.72, proportions: 0.75, height: 0.82 },
  giant: { age: 0.4, muscle: 1.0, weight: 0.66, proportions: 0.8, height: 1.0 },
  king: { age: 0.72, muscle: 0.6, weight: 0.62, proportions: 0.7, height: 0.6 },
  elder: { age: 0.88, muscle: 0.55, weight: 0.5, proportions: 0.7, height: 0.66 },
  ancient: { age: 1.0, muscle: 0.48, weight: 0.42, proportions: 0.7, height: 0.64 },
} as const;
type Build = keyof typeof BUILDS;

type Skin = "young" | "middleage" | "old";
type Hair = "long01" | "short01" | "short02" | "short03" | "short04" | "ponytail01";
type Crown = "kirita" | "mukut" | "band" | "helm" | "jata";
type Armour = "gold" | "bronze" | "iron" | "silver";
type Bow = "gandiva" | "vijaya" | "horn" | "bamboo" | "dark";

interface Variation {
  build: Build;
  skin: Skin;
  hair: Hair;
  crown: Crown;
  armour: Armour;
  bow: Bow;
  beard?: "short" | "long";
  /** Ashwatthama's gem. */
  gem?: boolean;
  /** Tint his hair to archers.ts's hair colour (grey and white hair; MPFB's is dark). */
  tintHair?: boolean;
  /** Skin tone (hue, saturation, value multipliers on MPFB's skin texture). */
  tone?: [number, number, number];
}

export const VARIATIONS: Record<ArcherId, Variation> = {
  // ── Pandava army ──
  arjuna: { build: "hero", skin: "young", hair: "long01", crown: "kirita", armour: "gold", bow: "gandiva", tone: [0.49, 1.1, 0.78] },
  abhimanyu: { build: "youth", skin: "young", hair: "short03", crown: "band", armour: "gold", bow: "bamboo" },
  yudhishthira: { build: "standard", skin: "middleage", hair: "long01", crown: "mukut", armour: "gold", bow: "horn", beard: "short" },
  bhima: { build: "broad", skin: "young", hair: "short02", crown: "band", armour: "bronze", bow: "dark" },
  nakula: { build: "hero", skin: "young", hair: "ponytail01", crown: "band", armour: "gold", bow: "bamboo" },
  sahadeva: { build: "slender", skin: "young", hair: "short01", crown: "band", armour: "gold", bow: "bamboo" },
  satyaki: { build: "standard", skin: "young", hair: "short04", crown: "mukut", armour: "bronze", bow: "horn" },
  dhrishtadyumna: { build: "hero", skin: "young", hair: "long01", crown: "mukut", armour: "gold", bow: "horn" },
  shikhandi: { build: "slender", skin: "young", hair: "ponytail01", crown: "band", armour: "bronze", bow: "horn" },
  drupada: { build: "elder", skin: "old", hair: "short02", crown: "mukut", armour: "gold", bow: "horn", beard: "long", tintHair: true },
  virata: { build: "king", skin: "old", hair: "short02", crown: "mukut", armour: "gold", bow: "horn", beard: "short", tintHair: true },
  shweta: { build: "youth", skin: "young", hair: "short01", crown: "band", armour: "silver", bow: "bamboo" },
  ghatotkacha: { build: "giant", skin: "young", hair: "long01", crown: "helm", armour: "iron", bow: "dark" },
  // ── Kaurava army ──
  karna: { build: "hero", skin: "middleage", hair: "long01", crown: "mukut", armour: "gold", bow: "vijaya" },
  bhishma: { build: "ancient", skin: "old", hair: "long01", crown: "band", armour: "silver", bow: "horn", beard: "long", tintHair: true },
  drona: { build: "elder", skin: "old", hair: "long01", crown: "jata", armour: "bronze", bow: "horn", beard: "long", tintHair: true },
  ashwatthama: { build: "hero", skin: "young", hair: "long01", crown: "jata", armour: "bronze", bow: "dark", gem: true },
  duryodhana: { build: "broad", skin: "middleage", hair: "short02", crown: "kirita", armour: "gold", bow: "horn" },
  dushasana: { build: "broad", skin: "middleage", hair: "short04", crown: "helm", armour: "bronze", bow: "dark" },
  kripa: { build: "elder", skin: "old", hair: "long01", crown: "jata", armour: "iron", bow: "horn", beard: "long", tintHair: true },
  shalya: { build: "king", skin: "middleage", hair: "short02", crown: "mukut", armour: "gold", bow: "horn", beard: "short", tintHair: true },
  jayadratha: { build: "standard", skin: "middleage", hair: "long01", crown: "mukut", armour: "bronze", bow: "horn", beard: "short" },
  kritavarma: { build: "standard", skin: "middleage", hair: "short03", crown: "helm", armour: "iron", bow: "horn" },
  bhagadatta: { build: "ancient", skin: "old", hair: "short02", crown: "mukut", armour: "gold", bow: "horn", beard: "long", tintHair: true },
  shakuni: { build: "slender", skin: "middleage", hair: "short04", crown: "band", armour: "iron", bow: "dark", beard: "short", tintHair: true },
  bhurishravas: { build: "standard", skin: "middleage", hair: "short01", crown: "mukut", armour: "bronze", bow: "horn", beard: "short" },
  susharma: { build: "king", skin: "middleage", hair: "short02", crown: "mukut", armour: "bronze", bow: "horn", tone: [0.49, 1.05, 0.75] },
  lakshmana: { build: "youth", skin: "young", hair: "short03", crown: "band", armour: "gold", bow: "bamboo" },
  brihadbala: { build: "standard", skin: "middleage", hair: "short02", crown: "mukut", armour: "gold", bow: "horn" },
};

/** The JSON archer.py takes for one archer. */
export function lookOf(id: ArcherId): Record<string, unknown> {
  const v = VARIATIONS[id];
  const a = ARCHERS[id];
  return {
    phenotype: { gender: 1.0, cupsize: 0.5, firmness: 0.5, race: { asian: 0.5, caucasian: 0.3, african: 0.2 }, ...BUILDS[v.build] },
    skin: `${v.skin}_asian_male`,
    hair: v.hair,
    hair_colour: v.tintHair ? a.hair : null,
    tone: v.tone ?? [0.49, 1.05, 0.76],
    robe: a.robe,
    trim: a.trim,
    armour: v.armour,
    crown: v.crown,
    bow: v.bow,
    beard: v.beard ?? null,
    gem: !!v.gem,
  };
}
