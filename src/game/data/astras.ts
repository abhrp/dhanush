/**
 * Astras: divine weapons, each invoked with a mantra and presided over by a
 * deity. Descriptions follow the epic (see the lore lines); the in-game
 * power is our interpretation.
 *
 * Invoking one is hard on purpose: draw to full power, hold the arrow's
 * path true on the enemy's heart (within `tolerance` px) until the mantra
 * completes (`mantra` seconds of steady aim), then release while still
 * aligned. Aim sway and arm fatigue make the longer mantras a real test.
 */

export type AstraId = "agneya" | "varuna" | "vayavya" | "sammohana" | "naga" | "aindra" | "narayana" | "brahma";

export interface AstraDef {
  id: AstraId;
  name: string;
  devanagari: string;
  deity: string;
  /** What the epic says of it. */
  lore: string;
  /** What it does in the game. */
  power: string;
  /** First level (difficulty slot) where it can be used. */
  unlock: number;
  /** Usable only at this level (Brahmastra). */
  onlyAt?: number;
  /** Body hits the player must have landed before it can be invoked. */
  minHits?: number;
  /** Uses per duel. */
  uses: number;
  /** How close (px) the arrow's predicted path must pass to the enemy's heart. */
  tolerance: number;
  /** Seconds of unbroken aim needed to complete the mantra. */
  mantra: number;
  /** Reach of its power around the point where it lands (px from the heart). 0 = direct hit only. */
  radius: number;
  /** Most body hits its shards or discs can count, all together. */
  maxHits?: number;
  color: string;
  glow: string;
}

export const ASTRAS: readonly AstraDef[] = [
  {
    id: "agneya",
    name: "Agneyastra",
    devanagari: "आग्नेयास्त्र",
    deity: "Agni",
    lore: "Agni's weapon: flames that ordinary means cannot put out. Ashwatthama burned a whole akshauhini with it.",
    power: "Bursts into fire. Landing near him still counts as a hit, and the flames stop him drawing for 2 s.",
    unlock: 1,
    uses: 2,
    tolerance: 12,
    mantra: 0.7,
    radius: 70,
    color: "#ff7a1a",
    glow: "#ffd36b",
  },
  {
    id: "varuna",
    name: "Varunastra",
    devanagari: "वारुणास्त्र",
    deity: "Varuna",
    lore: "Varuna's weapon: torrents of water, the answer to the Agneyastra.",
    power: "A deluge washes his arrows from the sky and soaks his bowstring: he can't shoot for 4 s.",
    unlock: 2,
    uses: 2,
    tolerance: 11,
    mantra: 0.8,
    radius: 120,
    color: "#3aa0ff",
    glow: "#bfe4ff",
  },
  {
    id: "vayavya",
    name: "Vayavyastra",
    devanagari: "वायव्यास्त्र",
    deity: "Vayu",
    lore: "Vayu's weapon: a gale that lifts armies off the ground. Arjuna loosed it against Drona.",
    power: "A gale hurls his chariot back, scatters his arrows, stuns him for 1.5 s, and the wind turns at your back for 6 s.",
    unlock: 3,
    uses: 1,
    tolerance: 10,
    mantra: 0.85,
    radius: 130,
    color: "#cfe9dc",
    glow: "#ffffff",
  },
  {
    id: "sammohana",
    name: "Sammohanastra",
    devanagari: "सम्मोहनास्त्र",
    deity: "the Gandharvas",
    lore: "The Gandharvas' weapon: whole armies fall into a trance. Dhrishtadyumna loosed it on the sixth day.",
    power: "A blinding light. He falls into a trance for 5 s: no shooting, no driving, no dodging.",
    unlock: 5,
    uses: 1,
    tolerance: 9,
    mantra: 0.95,
    radius: 110,
    color: "#e9d8ff",
    glow: "#ffffff",
  },
  {
    id: "naga",
    name: "Nagastra",
    devanagari: "नागास्त्र",
    deity: "the Nagas",
    lore: "The serpent weapon, of unerring aim: it becomes a snake, deadly where it strikes. Arjuna loosed it on the Samshaptakas.",
    power: "A serpent that can't be cut down and seeks his head as it nears. A direct hit counts twice.",
    unlock: 6,
    uses: 1,
    tolerance: 8,
    mantra: 1.0,
    radius: 0,
    color: "#3ddc84",
    glow: "#c8ffd9",
  },
  {
    id: "aindra",
    name: "Aindrastra",
    devanagari: "ऐन्द्रास्त्र",
    deity: "Indra",
    lore: "Indra's weapon: it multiplies into thousands of itself. Arjuna wielded it in the war.",
    power: "Thunder splits it mid-flight into a fan of seven divine arrows. Up to 2 of them count.",
    unlock: 7,
    uses: 1,
    tolerance: 8,
    mantra: 1.05,
    radius: 0,
    maxHits: 2,
    color: "#fff3a8",
    glow: "#ffffff",
  },
  {
    id: "narayana",
    name: "Narayanastra",
    devanagari: "नारायणास्त्र",
    deity: "Narayana (Vishnu)",
    lore: "Narayana's weapon: showers of arrows and discs. Ashwatthama loosed it after Drona fell; only those who laid down their arms were spared.",
    power: "Burning discs rain on him for 2 s (up to 3 count), and he must lay down his bow until it passes.",
    unlock: 9,
    uses: 1,
    tolerance: 7,
    mantra: 1.15,
    radius: 130,
    maxHits: 3,
    color: "#ffb21a",
    glow: "#fff0b0",
  },
  {
    id: "brahma",
    name: "Brahmastra",
    devanagari: "ब्रह्मास्त्र",
    deity: "Brahma",
    lore: "Brahma's weapon, which could destroy entire armies at once and counter almost any other astra.",
    power: "Ends the duel if it lands near him. Once, in the final duel, and only after 3 of your arrows have struck.",
    unlock: 10,
    onlyAt: 10,
    minHits: 3,
    uses: 1,
    tolerance: 6,
    mantra: 1.4,
    radius: 150,
    color: "#fff8e0",
    glow: "#ffe08a",
  },
];

export const ASTRA: Record<AstraId, AstraDef> = Object.fromEntries(ASTRAS.map((a) => [a.id, a])) as Record<
  AstraId,
  AstraDef
>;

/** Astras that can be used at a level (difficulty slot 1–10), in unlock order. */
export function astrasAt(level: number): AstraDef[] {
  return ASTRAS.filter((a) => a.unlock <= level && (a.onlyAt === undefined || a.onlyAt === level));
}

/** Astras that first become available at a level. */
export function newAt(level: number): AstraDef[] {
  return ASTRAS.filter((a) => a.unlock === level);
}

export interface KitEntry {
  id: AstraId;
  /** Uses left this duel. */
  left: number;
  /** Can be invoked right now. */
  ready: boolean;
  /** Why not, when not ready. */
  reason?: string;
}

/** The player's astras for this duel, given uses spent and hits landed. */
export function kitState(level: number, used: Partial<Record<AstraId, number>>, hits: number): KitEntry[] {
  return astrasAt(level).map((a) => {
    const left = a.uses - (used[a.id] ?? 0);
    if (left <= 0) return { id: a.id, left: 0, ready: false, reason: "spent" };
    if (a.minHits !== undefined && hits < a.minHits) {
      return { id: a.id, left, ready: false, reason: `after ${a.minHits} hits` };
    }
    return { id: a.id, left, ready: true };
  });
}
