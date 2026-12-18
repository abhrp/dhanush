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

/**
 * The redesign's builds (docs/CHARACTER_PLAN.md, C6), wider apart than
 * BUILDS: MakeHuman phenotypes, MPFB body targets (shoulders, chest, neck,
 * waist) and a size the sprite is drawn at beyond what the sliders reach
 * (render_parts.py: a giant is 1.3 times life). Used from the roll-out (C9).
 */
type Target = { target: string; value: number };
const t = (o: Record<string, number>): Target[] => Object.entries(o).map(([target, value]) => ({ target, value }));
export const BUILDS_V2: Record<Build, { phenotype: Record<string, number>; targets: Target[]; size: number }> = {
  hero: { phenotype: { age: 0.5, muscle: 0.88, weight: 0.5, proportions: 0.9, height: 0.75 }, targets: t({ "measure-shoulder-dist-incr": 0.4, "neck-scale-horiz-incr": 0.5 }), size: 1.0 },
  youth: { phenotype: { age: 0.32, muscle: 0.58, weight: 0.4, proportions: 0.8, height: 0.68 }, targets: [], size: 1.0 },
  slender: { phenotype: { age: 0.45, muscle: 0.55, weight: 0.38, proportions: 0.85, height: 0.72 }, targets: [], size: 1.0 },
  standard: { phenotype: { age: 0.5, muscle: 0.7, weight: 0.52, proportions: 0.8, height: 0.68 }, targets: t({ "neck-scale-horiz-incr": 0.3 }), size: 1.0 },
  broad: {
    phenotype: { age: 0.5, muscle: 1.0, weight: 0.8, proportions: 0.75, height: 0.85 },
    targets: t({ "torso-scale-horiz-incr": 0.5, "torso-vshape-incr": 0.4, "torso-scale-depth-incr": 0.3, "neck-scale-horiz-incr": 0.8, "measure-shoulder-dist-incr": 0.7 }),
    size: 1.08,
  },
  giant: {
    phenotype: { age: 0.4, muscle: 1.0, weight: 0.75, proportions: 0.7, height: 1.0 },
    targets: t({ "torso-scale-horiz-incr": 0.7, "torso-vshape-incr": 0.6, "torso-scale-depth-incr": 0.4, "neck-scale-horiz-incr": 1.0, "measure-shoulder-dist-incr": 0.9 }),
    size: 1.3,
  },
  king: { phenotype: { age: 0.72, muscle: 0.6, weight: 0.66, proportions: 0.7, height: 0.65 }, targets: t({ "measure-waist-circ-incr": 0.5 }), size: 1.0 },
  elder: { phenotype: { age: 0.88, muscle: 0.52, weight: 0.5, proportions: 0.7, height: 0.66 }, targets: [], size: 1.0 },
  ancient: { phenotype: { age: 1.0, muscle: 0.5, weight: 0.42, proportions: 0.72, height: 0.72 }, targets: [], size: 1.0 },
};

/** The redesign's skin tones: hue, saturation and value multipliers on MPFB's skin texture (C6). */
export const SKIN_TONES = {
  fair: [0.5, 0.95, 0.9], // Karna's golden fairness
  wheat: [0.49, 1.05, 0.8],
  dusky: [0.49, 1.12, 0.62], // Arjuna
  dark: [0.48, 1.18, 0.44], // Bhima
  deep: [0.47, 1.22, 0.32], // Ghatotkacha
  aged: [0.5, 0.9, 0.8], // the very old: paler, less colour
} as const satisfies Record<string, [number, number, number]>;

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
  /** The redesigned look (docs/CHARACTER_PLAN.md, C0–C8): its costume, face and build replace the old. */
  redesign?: Redesign;
}

/** What the redesign adds to a look (tools/blender/costume.py). */
interface Redesign {
  /** MPFB face targets that make his face his own. */
  face: Target[];
  tone: keyof typeof SKIN_TONES;
  /** The shoulder cloth's colour. */
  uttariya: string;
  hairColour?: string;
  hairStyle?: "wavy";
  eyebrows?: string;
  moustache?: "upturned" | "full";
  tilak?: "line" | "urdhva" | "tripundra";
  race?: { asian: number; caucasian: number; african: number };
  /** The redesign's crown kinds (costume.CROWN_KINDS), in place of his old one. */
  crown?: Crown | "mukut_grand" | "sun" | "flame" | "spiked" | "tall";
  hair?: Hair;
  /** Overrides his old beard; null shaves it. */
  beard?: "short" | "long" | null;
  /** Signatures (C7) and anything else archer.py reads: kavacha, kundala_glow, brahmin, eye_band, garland. */
  extra?: Record<string, unknown>;
}

export const VARIATIONS: Record<ArcherId, Variation> = {
  // ── Pandava army ──
  arjuna: {
    build: "hero",
    skin: "young",
    hair: "long01",
    crown: "kirita",
    armour: "gold",
    bow: "gandiva",
    tone: [0.49, 1.1, 0.78],
    redesign: {
      // A firm square jaw and chin, strong brows and cheekbones, a straight nose with a slight hump.
      face: t({
        "head-square": 0.5,
        "chin-width-incr": 0.5,
        "chin-prominent-incr": 0.35,
        "chin-height-incr": 0.2,
        "eyebrows-trans-down": 0.4,
        "nose-scale-vert-incr": 0.25,
        "nose-hump-incr": 0.2,
        "l-cheek-bones-incr": 0.4,
        "r-cheek-bones-incr": 0.4,
      }),
      tone: "dusky",
      uttariya: "#e2852b",
      hairColour: "#120d0a",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "upturned",
      tilak: "line",
      race: { asian: 0.45, caucasian: 0.3, african: 0.25 },
    },
  },
  abhimanyu: {
    build: "youth",
    skin: "young",
    hair: "short03",
    crown: "band",
    armour: "gold",
    bow: "bamboo",
    redesign: {
      // His father's jaw, still soft with youth: a smaller chin, fuller cheeks, wider eyes. Beardless.
      face: t({ "chin-width-incr": 0.25, "chin-prominent-incr": 0.15, "l-cheek-volume-incr": 0.3, "r-cheek-volume-incr": 0.3, "l-eye-scale-incr": 0.25, "r-eye-scale-incr": 0.25, "nose-scale-vert-decr": 0.15, "head-oval": 0.4 }),
      tone: "wheat",
      uttariya: "#e9b93a",
      hairColour: "#120d0a",
      hairStyle: "wavy",
      hair: "long01",
      eyebrows: "eyebrow010",
      tilak: "line",
      crown: "flame",
      race: { asian: 0.25, caucasian: 0.5, african: 0.25 },
    },
  },
  yudhishthira: {
    build: "standard",
    skin: "middleage",
    hair: "long01",
    crown: "mukut",
    armour: "gold",
    bow: "horn",
    beard: "short",
    redesign: {
      // The eldest and the king: an oval, gentle face, a calm level brow, a long straight nose, full lips.
      face: t({ "head-oval": 0.6, "chin-height-incr": 0.25, "nose-scale-vert-incr": 0.35, "nose-hump-decr": 0.2, "eyebrows-angle-down": 0.2, "mouth-lowerlip-volume-incr": 0.25, "l-eye-eyefold-down": 0.25, "r-eye-eyefold-down": 0.25 }),
      tone: "wheat",
      uttariya: "#a8322d",
      hairColour: "#1a1310",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "urdhva",
      crown: "mukut_grand",
      race: { asian: 0.25, caucasian: 0.5, african: 0.25 },
    },
  },
  bhima: {
    build: "broad",
    skin: "young",
    hair: "short02",
    crown: "band",
    armour: "bronze",
    bow: "dark",
    redesign: {
      // Son of the Wind, strongest of men: a broad square head, heavy jaw and brow, a wide nose, a thick neck.
      face: t({ "head-square": 0.8, "head-scale-horiz-incr": 0.3, "chin-width-incr": 0.8, "chin-bones-incr": 0.5, "eyebrows-trans-down": 0.6, "forehead-temple-incr": 0.3, "nose-scale-horiz-incr": 0.5, "nose-flaring-incr": 0.4, "mouth-scale-horiz-incr": 0.3, "l-cheek-bones-incr": 0.3, "r-cheek-bones-incr": 0.3 }),
      tone: "dark",
      uttariya: "#d08a1e",
      hairColour: "#0e0a08",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "line",
      crown: "band",
      race: { asian: 0.15, caucasian: 0.35, african: 0.5 },
    },
  },
  nakula: {
    build: "hero",
    skin: "young",
    hair: "ponytail01",
    crown: "band",
    armour: "gold",
    bow: "bamboo",
    redesign: {
      // The handsomest of men: fine, even features, a narrow straight nose, high cheekbones. Clean-shaven,
      // his hair long and wavy (his twin wears it short).
      face: t({ "head-square": 0.3, "chin-width-incr": 0.4, "nose-scale-horiz-decr": 0.3, "nose-point-width-decr": 0.3, "l-cheek-bones-incr": 0.5, "r-cheek-bones-incr": 0.5, "chin-prominent-incr": 0.4, "eyebrows-trans-down": 0.3, "mouth-cupidsbow-incr": 0.2 }),
      tone: "wheat",
      uttariya: "#efd27a",
      hairColour: "#120d0a",
      hairStyle: "wavy",
      hair: "long01",
      eyebrows: "eyebrow010",
      tilak: "line",
      crown: "tall",
      race: { asian: 0.2, caucasian: 0.55, african: 0.25 },
    },
  },
  sahadeva: {
    build: "slender",
    skin: "young",
    hair: "short01",
    crown: "band",
    armour: "gold",
    bow: "bamboo",
    redesign: {
      // Nakula's twin, the wise one: the same fine features, a higher forehead, a thoughtful lowered brow,
      // a fine moustache.
      face: t({ "head-oval": 0.5, "nose-scale-horiz-decr": 0.3, "nose-point-width-decr": 0.3, "l-cheek-bones-incr": 0.4, "r-cheek-bones-incr": 0.4, "forehead-scale-vert-incr": 0.4, "eyebrows-angle-down": 0.3, "chin-height-incr": 0.2, "mouth-scale-horiz-decr": 0.15 }),
      tone: "wheat",
      uttariya: "#e9e2cf",
      hairColour: "#120d0a",
      eyebrows: "eyebrow010",
      moustache: "upturned",
      tilak: "urdhva",
      crown: "band",
      race: { asian: 0.2, caucasian: 0.55, african: 0.25 },
    },
  },
  satyaki: {
    build: "standard",
    skin: "young",
    hair: "short04",
    crown: "mukut",
    armour: "bronze",
    bow: "horn",
    redesign: {
      // The Yadava hero, Arjuna's pupil: a lively, open face, a strong chin and high cheekbones, an upturned
      // moustache. Copper armour and a band.
      face: t({ "head-oval": 0.3, "chin-prominent-incr": 0.4, "chin-width-incr": 0.3, "l-cheek-bones-incr": 0.45, "r-cheek-bones-incr": 0.45, "mouth-angles-up": 0.2, "nose-scale-vert-incr": 0.15 }),
      tone: "dusky",
      uttariya: "#e0a030",
      hairColour: "#120d0a",
      eyebrows: "eyebrow010",
      moustache: "upturned",
      tilak: "line",
      crown: "band",
      race: { asian: 0.2, caucasian: 0.5, african: 0.3 },
    },
  },
  dhrishtadyumna: {
    build: "hero",
    skin: "young",
    hair: "long01",
    crown: "mukut",
    armour: "gold",
    bow: "horn",
    redesign: {
      // Born from the sacrificial fire to slay Drona: a sharp, intense face, fierce brows, high cheekbones,
      // a full moustache; long wavy hair; the flame crown, a fire-red uttariya.
      face: t({ "head-rectangular": 0.3, "eyebrows-angle-up": 0.4, "eyebrows-trans-down": 0.4, "l-cheek-bones-incr": 0.5, "r-cheek-bones-incr": 0.5, "nose-hump-incr": 0.2, "chin-prominent-incr": 0.35 }),
      tone: "dusky",
      uttariya: "#c0392b",
      hairColour: "#120d0a",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "line",
      crown: "flame",
      race: { asian: 0.15, caucasian: 0.5, african: 0.35 },
    },
  },
  shikhandi: {
    build: "slender",
    skin: "young",
    hair: "ponytail01",
    crown: "band",
    armour: "bronze",
    bow: "horn",
    redesign: {
      // Drupada's child, born a daughter and made a man: fine features, a narrow nose, large eyes, a soft
      // jaw, clean-shaven; long wavy hair; a band, copper armour.
      face: t({ "head-oval": 0.6, "nose-scale-horiz-decr": 0.3, "nose-point-width-decr": 0.3, "l-eye-scale-incr": 0.25, "r-eye-scale-incr": 0.25, "chin-width-decr": 0.2, "mouth-cupidsbow-incr": 0.3 }),
      tone: "wheat",
      uttariya: "#e8c25a",
      hairColour: "#120d0a",
      hair: "long01",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      tilak: "line",
      crown: "band",
      race: { asian: 0.2, caucasian: 0.55, african: 0.25 },
    },
  },
  drupada: {
    build: "elder",
    skin: "old",
    hair: "short02",
    crown: "mukut",
    armour: "gold",
    bow: "horn",
    beard: "long",
    tintHair: true,
    redesign: {
      // King of Panchala: a proud old face, a broad nose and heavy brows, a long grey beard; the mukut.
      face: t({ "head-square": 0.4, "nose-scale-horiz-incr": 0.35, "eyebrows-trans-down": 0.5, "forehead-temple-incr": 0.3, "l-eye-bag-incr": 0.35, "r-eye-bag-incr": 0.35, "chin-width-incr": 0.3 }),
      tone: "wheat",
      uttariya: "#d4a017",
      hairColour: "#bdb8b0",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "line",
      crown: "mukut",
      race: { asian: 0.15, caucasian: 0.55, african: 0.3 },
    },
  },
  virata: {
    build: "king",
    skin: "old",
    hair: "short02",
    crown: "mukut",
    armour: "gold",
    bow: "horn",
    beard: "short",
    tintHair: true,
    redesign: {
      // King of Matsya, who sheltered the Pandavas: a round, kindly old face, a short grey beard, the
      // urdhva tilak and the mukut.
      face: t({ "head-round": 0.5, "head-fat-incr": 0.3, "l-cheek-volume-incr": 0.35, "r-cheek-volume-incr": 0.35, "mouth-angles-up": 0.25, "l-eye-eyefold-down": 0.3, "r-eye-eyefold-down": 0.3 }),
      tone: "wheat",
      uttariya: "#e9d8a6",
      hairColour: "#cfcbc4",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "urdhva",
      crown: "mukut",
      race: { asian: 0.2, caucasian: 0.5, african: 0.3 },
    },
  },
  shweta: {
    build: "youth",
    skin: "young",
    hair: "short01",
    crown: "band",
    armour: "silver",
    bow: "bamboo",
    redesign: {
      // Virata's son, who drove into Bhishma's arrows on the first day: a young, earnest face, beardless,
      // silver armour, a blue uttariya over his white.
      face: t({ "head-oval": 0.4, "l-eye-scale-incr": 0.2, "r-eye-scale-incr": 0.2, "chin-prominent-incr": 0.2, "eyebrows-angle-down": 0.2, "nose-scale-vert-decr": 0.1 }),
      tone: "wheat",
      uttariya: "#3f7fb5",
      hairColour: "#120d0a",
      eyebrows: "eyebrow010",
      tilak: "line",
      crown: "band",
      race: { asian: 0.2, caucasian: 0.55, african: 0.25 },
    },
  },
  ghatotkacha: {
    build: "giant",
    skin: "young",
    hair: "long01",
    crown: "helm",
    armour: "iron",
    bow: "dark",
    redesign: {
      // Bhima's son by Hidimbi, of the rakshasas, mighty in the dark: his father's broad heavy head, a
      // wide nose, fierce low brows, long wild hair, a full moustache; deep skin, iron armour, a spiked
      // crown; the giant build, drawn 1.3 times life. A warrior, not a monster: no fangs or horns.
      face: t({ "head-square": 0.8, "head-scale-horiz-incr": 0.35, "chin-width-incr": 0.8, "chin-bones-incr": 0.5, "eyebrows-trans-down": 0.7, "eyebrows-angle-up": 0.4, "nose-scale-horiz-incr": 0.6, "nose-flaring-incr": 0.5, "mouth-scale-horiz-incr": 0.3 }),
      tone: "deep",
      uttariya: "#6b1f1f",
      hairColour: "#0b0806",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "full",
      crown: "spiked",
      race: { asian: 0.1, caucasian: 0.3, african: 0.6 },
    },
  },
  // ── Kaurava army ──
  karna: {
    build: "hero",
    skin: "middleage",
    hair: "long01",
    crown: "mukut",
    armour: "gold",
    bow: "vijaya",
    redesign: {
      // Son of the Sun: a long noble face, an aquiline nose, a high brow, a full moustache. Born with his
      // kavacha and kundala (C7); the sun crown.
      face: t({ "head-oval": 0.4, "head-scale-vert-incr": 0.25, "nose-hump-incr": 0.45, "nose-scale-vert-incr": 0.3, "nose-point-width-decr": 0.25, "forehead-scale-vert-incr": 0.3, "chin-prominent-incr": 0.3, "l-cheek-bones-incr": 0.35, "r-cheek-bones-incr": 0.35 }),
      tone: "fair",
      uttariya: "#8e1b1b",
      hairColour: "#20140c",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "line",
      crown: "sun",
      race: { asian: 0.15, caucasian: 0.6, african: 0.25 },
      extra: { kavacha: "natural", kundala_glow: true },
    },
  },
  bhishma: {
    build: "ancient",
    skin: "old",
    hair: "long01",
    crown: "band",
    armour: "silver",
    bow: "horn",
    beard: "long",
    tintHair: true,
    redesign: {
      // The grandsire: a long, lean face, a high forehead, deep-set eyes, an aquiline nose; long white hair
      // and beard. Silver armour, the tall crown.
      face: t({ "head-oval": 0.5, "head-scale-vert-incr": 0.3, "forehead-scale-vert-incr": 0.5, "nose-hump-incr": 0.5, "nose-scale-vert-incr": 0.3, "l-eye-push1-in": 0.3, "r-eye-push1-in": 0.3, "l-cheek-volume-decr": 0.35, "r-cheek-volume-decr": 0.35, "eyebrows-trans-down": 0.3 }),
      tone: "aged",
      uttariya: "#d9a441",
      hairColour: "#ece9e2",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "urdhva",
      crown: "tall",
      race: { asian: 0.15, caucasian: 0.6, african: 0.25 },
    },
  },
  drona: {
    build: "elder",
    skin: "old",
    hair: "long01",
    crown: "jata",
    armour: "bronze",
    bow: "horn",
    beard: "long",
    tintHair: true,
    redesign: {
      // The teacher: a lean, strong face, a heavy straight nose, a deep brow; white hair in a jata, a long
      // white beard; the sacred thread, a rudraksha mala and the tripundra of a Brahmin (C7).
      face: t({ "head-rectangular": 0.4, "nose-scale-vert-incr": 0.3, "nose-scale-horiz-incr": 0.15, "eyebrows-trans-down": 0.45, "forehead-temple-incr": 0.3, "l-cheek-bones-incr": 0.4, "r-cheek-bones-incr": 0.4, "l-cheek-volume-decr": 0.3, "r-cheek-volume-decr": 0.3 }),
      tone: "wheat",
      uttariya: "#c2571a",
      hairColour: "#e2ddd4",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "tripundra",
      crown: "jata",
      race: { asian: 0.15, caucasian: 0.55, african: 0.3 },
      extra: { brahmin: true },
    },
  },
  ashwatthama: {
    build: "hero",
    skin: "young",
    hair: "long01",
    crown: "jata",
    armour: "bronze",
    bow: "dark",
    gem: true,
    redesign: {
      // Drona's son: his father's lean face and strong nose, fierce brows; dark hair in a jata, the gem in
      // his forehead (C7). Bronze armour.
      face: t({ "head-rectangular": 0.3, "nose-scale-vert-incr": 0.3, "nose-hump-incr": 0.25, "eyebrows-trans-down": 0.5, "eyebrows-angle-up": 0.35, "l-cheek-bones-incr": 0.45, "r-cheek-bones-incr": 0.45, "chin-prominent-incr": 0.3 }),
      tone: "dusky",
      uttariya: "#7a3b1e",
      hairColour: "#120d0a",
      eyebrows: "eyebrow010",
      moustache: "upturned",
      crown: "jata",
      race: { asian: 0.15, caucasian: 0.55, african: 0.3 },
    },
  },
  duryodhana: {
    build: "broad",
    skin: "middleage",
    hair: "short02",
    crown: "kirita",
    armour: "gold",
    bow: "horn",
    redesign: {
      // The proud eldest Kaurava: a heavy square jaw, a strong straight nose, heavy-lidded eyes under a
      // level brow, a thick upturned moustache. The grand mukut of the crown prince.
      face: t({ "head-square": 0.6, "chin-width-incr": 0.6, "chin-prominent-incr": 0.3, "nose-scale-vert-incr": 0.2, "nose-scale-horiz-incr": 0.2, "l-eye-eyefold-down": 0.45, "r-eye-eyefold-down": 0.45, "eyebrows-trans-down": 0.35, "mouth-lowerlip-volume-incr": 0.3 }),
      tone: "wheat",
      uttariya: "#1e6b3c",
      hairColour: "#140e0a",
      hair: "long01",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "upturned",
      tilak: "tripundra",
      crown: "mukut_grand",
      race: { asian: 0.2, caucasian: 0.5, african: 0.3 },
    },
  },
  dushasana: {
    build: "broad",
    skin: "middleage",
    hair: "short04",
    crown: "helm",
    armour: "bronze",
    bow: "dark",
    redesign: {
      // Coarse and fierce: a wide jaw, a heavy brow pulled down, a broad flat nose, a full moustache and a
      // short beard. A spiked crown.
      face: t({ "head-square": 0.5, "chin-width-incr": 0.7, "chin-jaw-drop-incr": 0.3, "eyebrows-trans-down": 0.7, "eyebrows-angle-down": 0.5, "nose-scale-horiz-incr": 0.45, "nose-compression-compress": 0.3, "forehead-trans-backward": 0.3, "mouth-scale-horiz-incr": 0.2 }),
      tone: "dusky",
      uttariya: "#a04000",
      hairColour: "#100b08",
      eyebrows: "eyebrow010",
      moustache: "full",
      beard: "short",
      tilak: "line",
      crown: "spiked",
      race: { asian: 0.15, caucasian: 0.45, african: 0.4 },
    },
  },
  kripa: {
    build: "elder",
    skin: "old",
    hair: "long01",
    crown: "jata",
    armour: "iron",
    bow: "horn",
    beard: "long",
    tintHair: true,
    redesign: {
      // The first teacher, one of the deathless: a broad, calm face, a rounder nose, kind eyes; grey hair in
      // a jata and a long grey beard; a Brahmin's thread and mala. Iron armour.
      face: t({ "head-round": 0.4, "head-scale-horiz-incr": 0.2, "nose-scale-horiz-incr": 0.3, "nose-point-width-incr": 0.3, "l-eye-eyefold-down": 0.3, "r-eye-eyefold-down": 0.3, "eyebrows-angle-down": 0.3, "mouth-angles-up": 0.2 }),
      tone: "wheat",
      uttariya: "#b8860b",
      hairColour: "#8f8a84", // iron grey: Drona is white
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "tripundra",
      crown: "jata",
      race: { asian: 0.2, caucasian: 0.5, african: 0.3 },
      extra: { brahmin: true },
    },
  },
  shalya: {
    build: "king",
    skin: "middleage",
    hair: "short02",
    crown: "mukut",
    armour: "gold",
    bow: "horn",
    beard: "short",
    tintHair: true,
    redesign: {
      // King of Madra, uncle of the twins: their fine nose and high cheekbones in an older, heavier face;
      // greying hair and short beard. The tall crown, as Nakula's.
      face: t({ "head-square": 0.3, "nose-scale-horiz-decr": 0.25, "nose-point-width-decr": 0.25, "l-cheek-bones-incr": 0.4, "r-cheek-bones-incr": 0.4, "chin-width-incr": 0.3, "head-fat-incr": 0.3, "l-eye-bag-incr": 0.25, "r-eye-bag-incr": 0.25 }),
      tone: "wheat",
      uttariya: "#d9b44a",
      hairColour: "#a8a49c",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "urdhva",
      crown: "tall",
      race: { asian: 0.2, caucasian: 0.55, african: 0.25 },
    },
  },
  jayadratha: {
    build: "standard",
    skin: "middleage",
    hair: "long01",
    crown: "mukut",
    armour: "bronze",
    bow: "horn",
    beard: "short",
    redesign: {
      // King of the Sindhus, who held the Pandavas at the Chakravyuha by Shiva's boon: a long, narrow face,
      // a hooked nose, thin lips and a sharp chin, a short beard, the tripundra.
      face: t({ "head-oval": 0.3, "head-scale-horiz-decr": 0.2, "nose-hump-incr": 0.5, "nose-point-down": 0.2, "mouth-upperlip-volume-decr": 0.3, "mouth-lowerlip-volume-decr": 0.2, "chin-triangle": 0.4 }),
      tone: "wheat",
      uttariya: "#d4ac0d",
      hairColour: "#140e0a",
      hairStyle: "wavy",
      eyebrows: "eyebrow010",
      moustache: "upturned",
      tilak: "tripundra",
      crown: "mukut",
      race: { asian: 0.15, caucasian: 0.6, african: 0.25 },
    },
  },
  kritavarma: {
    build: "standard",
    skin: "middleage",
    hair: "short03",
    crown: "helm",
    armour: "iron",
    bow: "horn",
    redesign: {
      // The Yadava chief who leads Krishna's army for Duryodhana: a hard, weathered face, a heavy jaw,
      // a full moustache and short beard; iron armour and helm.
      face: t({ "head-rectangular": 0.4, "chin-width-incr": 0.5, "chin-jaw-drop-incr": 0.2, "eyebrows-trans-down": 0.45, "l-cheek-volume-decr": 0.3, "r-cheek-volume-decr": 0.3, "nose-scale-horiz-incr": 0.2 }),
      tone: "dusky",
      uttariya: "#b9770e",
      hairColour: "#120d0a",
      hair: "short01",
      eyebrows: "eyebrow010",
      moustache: "full",
      beard: "short",
      tilak: "line",
      crown: "helm",
      race: { asian: 0.2, caucasian: 0.5, african: 0.3 },
    },
  },
  bhagadatta: {
    build: "ancient",
    skin: "old",
    hair: "short02",
    crown: "mukut",
    armour: "gold",
    bow: "horn",
    beard: "long",
    tintHair: true,
    redesign: {
      // The aged king of Pragjyotisha, in the east: a broad face, wide cheekbones, a long white beard, and
      // the cloth band that holds up his eyelids (C7). The mukut.
      face: t({ "head-round": 0.3, "head-scale-horiz-incr": 0.2, "l-cheek-bones-incr": 0.5, "r-cheek-bones-incr": 0.5, "nose-scale-vert-decr": 0.15, "l-eye-eyefold-down": 0.5, "r-eye-eyefold-down": 0.5, "l-eye-bag-incr": 0.4, "r-eye-bag-incr": 0.4 }),
      tone: "aged",
      uttariya: "#c9a227",
      hairColour: "#e6e3dc",
      hair: "long01",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "line",
      crown: "mukut",
      race: { asian: 0.5, caucasian: 0.3, african: 0.2 },
      extra: { eye_band: true },
    },
  },
  shakuni: {
    build: "slender",
    skin: "middleage",
    hair: "short04",
    crown: "band",
    armour: "iron",
    bow: "dark",
    beard: "short",
    tintHair: true,
    redesign: {
      // The prince of Gandhara, master of the dice: a long narrow face, a thin hooked nose, narrowed eyes,
      // hollow cheeks and a sharp chin; greying hair and beard.
      face: t({ "head-oval": 0.3, "head-scale-horiz-decr": 0.3, "chin-triangle": 0.5, "nose-hump-incr": 0.6, "nose-scale-horiz-decr": 0.35, "nose-point-down": 0.3, "l-eye-height2-decr": 0.4, "r-eye-height2-decr": 0.4, "l-cheek-volume-decr": 0.5, "r-cheek-volume-decr": 0.5, "eyebrows-angle-up": 0.3 }),
      tone: "wheat",
      uttariya: "#4a5566",
      hairColour: "#6d6a66",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "line",
      crown: "band",
      race: { asian: 0.1, caucasian: 0.7, african: 0.2 },
    },
  },
  bhurishravas: {
    build: "standard",
    skin: "middleage",
    hair: "short01",
    crown: "mukut",
    armour: "bronze",
    bow: "horn",
    beard: "short",
    redesign: {
      // Prince of the Bahlikas: a long face, a high forehead and a straight nose, a short beard; the mukut.
      face: t({ "head-oval": 0.4, "head-scale-vert-incr": 0.25, "forehead-scale-vert-incr": 0.35, "nose-scale-vert-incr": 0.25, "nose-hump-decr": 0.2, "chin-height-incr": 0.2 }),
      tone: "wheat",
      uttariya: "#e8d8a0",
      hairColour: "#140e0a",
      eyebrows: "eyebrow010",
      moustache: "full",
      tilak: "urdhva",
      crown: "mukut",
      race: { asian: 0.15, caucasian: 0.6, african: 0.25 },
    },
  },
  susharma: {
    build: "king",
    skin: "middleage",
    hair: "short02",
    crown: "mukut",
    armour: "bronze",
    bow: "horn",
    tone: [0.49,
    1.05,
    0.75],
    redesign: {
      // King of Trigarta, sworn to kill Arjuna or die (the first duel): a square, heavy face, a thick
      // jaw, a scowl, a full moustache and short beard; copper armour, the mukut, a saffron uttariya.
      face: t({ "head-square": 0.6, "chin-width-incr": 0.6, "eyebrows-trans-down": 0.55, "eyebrows-angle-up": 0.25, "nose-scale-horiz-incr": 0.3, "mouth-angles-down": 0.3, "l-cheek-bones-incr": 0.3, "r-cheek-bones-incr": 0.3 }),
      tone: "dusky",
      uttariya: "#e0a030",
      hairColour: "#120d0a",
      eyebrows: "eyebrow010",
      moustache: "full",
      beard: "short",
      tilak: "line",
      crown: "mukut",
      race: { asian: 0.15, caucasian: 0.5, african: 0.35 },
    },
  },
  lakshmana: {
    build: "youth",
    skin: "young",
    hair: "short03",
    crown: "band",
    armour: "gold",
    bow: "bamboo",
    redesign: {
      // Duryodhana's young son: a round, still boyish face, his father's straight nose and level brow;
      // beardless, short hair, a prince's mukut.
      face: t({ "head-round": 0.5, "l-cheek-volume-incr": 0.4, "r-cheek-volume-incr": 0.4, "chin-width-incr": 0.2, "nose-scale-horiz-incr": 0.15, "l-eye-scale-incr": 0.2, "r-eye-scale-incr": 0.2, "l-eye-eyefold-down": 0.2, "r-eye-eyefold-down": 0.2 }),
      tone: "wheat",
      uttariya: "#2e6f9e",
      hairColour: "#140e0a",
      hair: "short01", // short03's fringe falls over his eye
      eyebrows: "eyebrow010",
      tilak: "tripundra",
      crown: "mukut",
      race: { asian: 0.2, caucasian: 0.5, african: 0.3 },
    },
  },
  brihadbala: {
    build: "standard",
    skin: "middleage",
    hair: "short02",
    crown: "mukut",
    armour: "gold",
    bow: "horn",
    redesign: {
      // King of Kosala, of the line of Rama: a calm, noble face, a straight nose, an upturned moustache, the
      // urdhva tilak; the tall crown, gold armour.
      face: t({ "head-oval": 0.4, "nose-scale-vert-incr": 0.2, "nose-hump-decr": 0.25, "chin-prominent-incr": 0.3, "eyebrows-angle-down": 0.2, "l-cheek-bones-incr": 0.3, "r-cheek-bones-incr": 0.3 }),
      tone: "dusky",
      uttariya: "#f4d03f",
      hairColour: "#120d0a",
      eyebrows: "eyebrow010",
      moustache: "upturned",
      tilak: "urdhva",
      crown: "tall",
      race: { asian: 0.2, caucasian: 0.5, african: 0.3 },
    },
  },
};

/** The JSON archer.py takes for one archer. */
export function lookOf(id: ArcherId): Record<string, unknown> {
  const v = VARIATIONS[id];
  const a = ARCHERS[id];
  const r = v.redesign;
  if (r) {
    const b = BUILDS_V2[v.build];
    return {
      costume: 2,
      phenotype: { gender: 1.0, cupsize: 0.5, firmness: 0.5, race: r.race ?? { asian: 0.5, caucasian: 0.3, african: 0.2 }, ...b.phenotype },
      targets: [...r.face, ...b.targets],
      size: b.size,
      skin: `${v.skin}_asian_male`,
      hair: r.hair ?? v.hair,
      hair_colour: r.hairColour ?? (v.tintHair ? a.hair : null),
      hair_style: r.hairStyle ?? null,
      eyebrows: r.eyebrows ?? "eyebrow001",
      tone: SKIN_TONES[r.tone],
      robe: a.robe,
      trim: a.trim,
      uttariya: r.uttariya,
      armour: v.armour,
      crown: r.crown ?? v.crown,
      bow: v.bow,
      beard: r.beard !== undefined ? r.beard : (v.beard ?? null),
      moustache: r.moustache ?? null,
      tilak: r.tilak ?? null,
      gem: !!v.gem,
      ...r.extra,
    };
  }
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

/**
 * Charioteers (plan §5.3a). Krishna is his own (sarathi.py --who krishna,
 * §3.1). The named ones: Shalya, who drives Karna in his duels with Arjuna
 * (with Shalya's own build and crown), Sumitra (Abhimanyu's, young) and
 * Indrasena (Yudhishthira's, in royal livery). Everyone else's sarathi is
 * one of four unnamed men, in his archer's livery: a cream dhoti, a turban
 * in the archer's robe colour and a shawl in his trim.
 */
const SARATHI_HEADS = [
  {
    build: { age: 0.6, muscle: 0.55, weight: 0.5, proportions: 0.6, height: 0.5 },
    skin: "middleage",
    hair: "short02",
    // The redesign (C10): a weathered square face, a full moustache and short beard.
    face: t({ "head-square": 0.4, "chin-width-incr": 0.3, "eyebrows-trans-down": 0.3, "nose-scale-horiz-incr": 0.25 }),
    moustache: "full",
    beard: "short",
    hairColour: "#1a1310",
    tone: "dusky" as const,
  },
  {
    build: { age: 0.38, muscle: 0.6, weight: 0.42, proportions: 0.7, height: 0.55 },
    skin: "young",
    hair: "short01",
    face: t({ "head-oval": 0.4, "l-cheek-bones-incr": 0.3, "r-cheek-bones-incr": 0.3, "chin-prominent-incr": 0.2 }),
    moustache: "upturned",
    beard: null,
    hairColour: "#120d0a",
    tone: "wheat" as const,
  },
  {
    build: { age: 0.8, muscle: 0.45, weight: 0.48, proportions: 0.6, height: 0.48 },
    skin: "old",
    hair: "short01",
    face: t({ "head-oval": 0.3, "l-cheek-volume-decr": 0.4, "r-cheek-volume-decr": 0.4, "nose-hump-incr": 0.4, "l-eye-bag-incr": 0.4, "r-eye-bag-incr": 0.4 }),
    moustache: "full",
    beard: "short",
    hairColour: "#b9b4ac",
    tone: "aged" as const,
  },
  {
    build: { age: 0.5, muscle: 0.62, weight: 0.6, proportions: 0.65, height: 0.52 },
    skin: "middleage",
    hair: "short04",
    face: t({ "head-round": 0.4, "nose-scale-horiz-incr": 0.35, "mouth-lowerlip-volume-incr": 0.3, "chin-width-incr": 0.25 }),
    moustache: "full",
    beard: null,
    hairColour: "#120d0a",
    tone: "dark" as const,
  },
] as const;

/** Every charioteer atlas but Krishna's: `sarathi-<archer>` for each archer's own, and `sarathi-king-shalya`. */
export function charioteerLooks(): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  const person = (head: (typeof SARATHI_HEADS)[number]) => ({
    phenotype: { gender: 1.0, cupsize: 0.5, firmness: 0.5, race: { asian: 0.2, caucasian: 0.5, african: 0.3 }, ...head.build },
    skin: `${head.skin}_asian_male`,
    hair: head.hair,
    tone: { hsv: SKIN_TONES[head.tone], tint: null, amount: 0.0 },
    // The redesign (C10): the archers' costume pieces, faces of their own.
    costume: 2,
    targets: head.face,
    eyebrows: "eyebrow010",
    moustache: head.moustache,
    beard: head.beard,
    hair_colour: head.hairColour,
    tilak: "line",
  });
  const ids = (Object.keys(ARCHERS) as ArcherId[]).filter((id) => id !== "arjuna");
  ids.forEach((id, i) => {
    const a = ARCHERS[id];
    let head: (typeof SARATHI_HEADS)[number] = SARATHI_HEADS[i % SARATHI_HEADS.length];
    let turban = a.robe;
    if (id === "abhimanyu") head = SARATHI_HEADS[1]; // Sumitra, young as his master
    if (id === "yudhishthira") turban = "#d4a017"; // Indrasena, in the king's gold
    out[`sarathi-${id}`] = { ...person(head), cloth: "#e9e0cc", shawl: a.trim, turban, headwear: "turban" };
  });
  const shalya = ARCHERS.shalya;
  const sr = VARIATIONS.shalya.redesign;
  // King Shalya, driving Karna on the seventeenth day: as he looks as an archer (C9).
  out["sarathi-king-shalya"] = {
    phenotype: { gender: 1.0, cupsize: 0.5, firmness: 0.5, race: sr?.race ?? { asian: 0.2, caucasian: 0.55, african: 0.25 }, ...BUILDS.king },
    skin: "middleage_asian_male",
    hair: "short02",
    tone: { hsv: SKIN_TONES.wheat, tint: null, amount: 0.0 },
    cloth: shalya.robe,
    shawl: sr?.uttariya ?? shalya.trim,
    headwear: "crown",
    crown_kind: sr?.crown ?? "mukut",
    beard: "short",
    moustache: sr?.moustache ?? "full",
    tilak: sr?.tilak ?? "line",
    hair_colour: sr?.hairColour ?? shalya.hair,
    costume: 2,
    targets: sr?.face ?? [],
    eyebrows: "eyebrow010",
  };
  return out;
}
