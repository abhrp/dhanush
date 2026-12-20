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

export type AstraId =
  | "agneya"
  | "varuna"
  | "vayavya"
  | "sammohana"
  | "prajna"
  | "naga"
  | "sauparna"
  | "aindra"
  | "narayana"
  | "brahma"
  | "anjalika";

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
  /**
   * Astras this one answers. Loosed while one of them is being invoked or
   * is in flight, it seeks that astra and both are destroyed.
   */
  counters?: AstraId[];
  /** Has no power of its own: can only be loosed against an astra it counters. */
  counterOnly?: boolean;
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
    power: "Bursts into fire. Landing near him still counts as a hit, and the flames stop him drawing for 2 s. Counters Vayavyastra.",
    unlock: 1,
    uses: 2,
    tolerance: 12,
    mantra: 0.7,
    radius: 70,
    counters: ["vayavya"],
    color: "#ff7a1a",
    glow: "#ffd36b",
  },
  {
    id: "varuna",
    name: "Varunastra",
    devanagari: "वारुणास्त्र",
    deity: "Varuna",
    lore: "Varuna's weapon: torrents of water, the answer to the Agneyastra.",
    power: "A deluge washes his arrows from the sky and soaks his bowstring: he can't shoot for 4 s. Counters Agneyastra.",
    unlock: 2,
    uses: 2,
    tolerance: 11,
    mantra: 0.8,
    radius: 120,
    counters: ["agneya"],
    color: "#3aa0ff",
    glow: "#bfe4ff",
  },
  {
    id: "vayavya",
    name: "Vayavyastra",
    devanagari: "वायव्यास्त्र",
    deity: "Vayu",
    lore: "Vayu's weapon: a gale that lifts armies off the ground. Arjuna loosed it against Drona.",
    power: "A gale hurls his chariot back, scatters his arrows, stuns him for 1.5 s, and the wind turns at your back for 6 s. Counters Varunastra.",
    unlock: 3,
    uses: 1,
    tolerance: 10,
    mantra: 0.85,
    radius: 130,
    counters: ["varuna"],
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
    id: "prajna",
    name: "Prajnastra",
    devanagari: "प्रज्ञास्त्र",
    deity: "wisdom (prajna)",
    lore: "The weapon of wisdom, which restores the senses. Drona broke Dhrishtadyumna's Sammohanastra with it.",
    power: "Counter only: meets a Sammohanastra in flight and dispels it.",
    unlock: 5,
    uses: 1,
    tolerance: 10,
    mantra: 0.6,
    radius: 0,
    counters: ["sammohana"],
    counterOnly: true,
    color: "#38c6e8", // deeper than Sammohana's lavender, which it answers: apart for colour-blind eyes too (G8.3)
    glow: "#e6fbff",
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
    id: "sauparna",
    name: "Sauparnastra",
    devanagari: "सौपर्णास्त्र",
    deity: "Garuda (Suparna)",
    lore: "Garuda's weapon, the bane of serpents. Susharma loosed it against Arjuna's Nagastra.",
    power: "Counter only: Garuda's fire takes a Nagastra in flight.",
    unlock: 6,
    uses: 1,
    tolerance: 10,
    mantra: 0.6,
    radius: 0,
    counters: ["naga"],
    counterOnly: true,
    color: "#ffcc4d",
    glow: "#fff1c2",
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
    color: "#ffe57a", // golden, apart from Brahmastra's white even for tritanopes (G8.3)
    glow: "#ffffff",
  },
  {
    id: "narayana",
    name: "Narayanastra",
    devanagari: "नारायणास्त्र",
    deity: "Narayana (Vishnu)",
    lore: "Narayana's weapon: showers of arrows and discs. Ashwatthama loosed it after Drona fell; only those who laid down their arms were spared.",
    power: "Burning discs rain on him for 2 s; up to 3 count. No astra stops it: only one who lays down his bow is spared.",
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
    power: "Ends the duel if it lands near him. Once, in the final duel, after 3 of your arrows have struck (or at once, to counter his Brahmastra).",
    unlock: 10,
    onlyAt: 10,
    minHits: 3,
    uses: 1,
    tolerance: 6,
    mantra: 1.4,
    radius: 150,
    counters: ["brahma"],
    color: "#fff8e0",
    glow: "#ffe08a",
  },
];

/**
 * Opens at no level, so it is in no list of astras: only Krishna's word puts
 * it in Arjuna's hand, once the earth has split (duel/rules.ts splitGift).
 */
export const ANJALIKA: AstraDef = {
  id: "anjalika",
  name: "Anjalikastra",
  devanagari: "अञ्जलिकास्त्र",
  deity: "at Krishna's word",
  lore: "The crescent-headed arrow with which Arjuna felled Karna on the seventeenth day, when Krishna told him the moment had come.",
  power: "Seeks Karna as it nears, and fells him.",
  unlock: Infinity,
  uses: 1,
  tolerance: 9,
  mantra: 1.1,
  radius: 40,
  color: "#fff0c4",
  glow: "#ffc861",
};

export const ASTRA: Record<AstraId, AstraDef> = Object.fromEntries([...ASTRAS, ANJALIKA].map((a) => [a.id, a])) as Record<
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
  /** Answers the opponent's astra being invoked or in flight right now. */
  answers?: boolean;
  /** Given during the duel, and not loosed yet. */
  gift?: boolean;
}

export function counters(a: AstraId, b: AstraId): boolean {
  return ASTRA[a].counters?.includes(b) ?? false;
}

/** Whether two opposing astras that meet in the air destroy each other: any two do, but nothing stops the Narayanastra. */
export function collide(a: AstraId, b: AstraId): boolean {
  return a !== "narayana" && b !== "narayana";
}

export type AstraPower = 1 | 2 | 3;

/** How mighty an astra is, by the level it opens at: how terrible its meeting another is to see and hear. */
export function powerOf(id: AstraId): AstraPower {
  const { unlock } = ASTRA[id];
  return unlock >= 9 ? 3 : unlock >= 5 ? 2 : 1;
}

/** The power of two astras' meeting: the mightier one's. */
export function clashPower(a: AstraId, b: AstraId): AstraPower {
  return Math.max(powerOf(a), powerOf(b)) as AstraPower;
}

/**
 * Astras for one side this duel, given uses spent, hits landed, and the
 * opponent's astra being invoked or in flight (`threat`), if any.
 * `brahmaAfter`: hits the Brahmastra waits for in this duel (duel/rules.ts).
 * `gift`: an astra given during it, in the place of the spent Brahmastra.
 */
export function kitState(
  level: number,
  used: Partial<Record<AstraId, number>>,
  hits: number,
  threat: AstraId | null = null,
  brahmaAfter = ASTRA.brahma.minHits!,
  gift: AstraId | null = null,
): KitEntry[] {
  return astrasAt(level).map((open) => {
    const a = gift && open.id === "brahma" ? ASTRA[gift] : open;
    const left = a.uses - (used[a.id] ?? 0);
    const answers = threat !== null && counters(a.id, threat);
    if (left <= 0) return { id: a.id, left: 0, ready: false, reason: "spent" };
    if (a.counterOnly && !answers) return { id: a.id, left, ready: false, reason: "counter only" };
    // The hit requirement is waived to answer a Brahmastra with a Brahmastra.
    if (a.minHits !== undefined && hits < brahmaAfter && !answers) {
      return { id: a.id, left, ready: false, reason: `after ${brahmaAfter} hits` };
    }
    if (a.id === gift) return { id: a.id, left, ready: true, gift: true };
    return answers ? { id: a.id, left, ready: true, answers } : { id: a.id, left, ready: true };
  });
}

/**
 * The opponent's astras at a level: the strongest `count` attack astras
 * open there (no Brahmastra before the final level), plus every counter
 * open there once he has any astras at all.
 */
export function opponentKit(level: number, count: number): { attacks: AstraId[]; counters: AstraId[] } {
  if (count <= 0) return { attacks: [], counters: [] };
  const open = astrasAt(level);
  const attacks = open.filter((a) => !a.counterOnly).slice(-count).map((a) => a.id);
  const answers = open.filter((a) => a.counters?.length).map((a) => a.id);
  return { attacks, counters: answers };
}
