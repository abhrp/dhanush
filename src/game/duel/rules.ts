import { ASTRA, type AstraDef, type AstraId } from "../data/astras";
import type { DuelDef } from "../data/duels";
import type { Side } from "./layout";

/** How a duel is won. */
export interface DuelRules {
  /** Strikes on the body that win it. */
  hitsToWin: number;
  /** Every how many strikes one draws blood. The others glance off the armour. */
  strikesPerBlood: number;
  /** An astra that takes him counts as one strike, however it strikes (else each has its own power: sim.ts burst). */
  astraStrikesOnce: boolean;
  /** Strikes an archer must have landed before he can invoke the Brahmastra, except to answer one. */
  brahmaAfter: number;
  /**
   * The side no arrow can fell: strikes on him stop one short, and only the
   * Brahmastra ends it, or any astra once the earth has split.
   */
  warded: Side | null;
  /** The astra his opponent is given when the earth splits. */
  splitGift: AstraId | null;
}

export const COMMON_RULES: DuelRules = {
  hitsToWin: 5,
  strikesPerBlood: 1,
  astraStrikesOnce: false,
  brahmaAfter: ASTRA.brahma.minHits!,
  warded: null,
  splitGift: null,
};

/** Arjuna against Karna, the duel all Kurukshetra waited for: five times as long, and Karna falls to no arrow. */
export const KARNA_RULES: DuelRules = {
  hitsToWin: 25,
  strikesPerBlood: 5,
  astraStrikesOnce: true,
  brahmaAfter: 15,
  warded: "enemy",
  splitGift: "anjalika",
};

/** Only on Arjuna's own journey: Karna's, against Arjuna, is an ordinary duel. */
export function rulesFor(duel: Pick<DuelDef, "player" | "opponent">): DuelRules {
  return duel.player === "arjuna" && duel.opponent === "karna" ? KARNA_RULES : COMMON_RULES;
}

/** What an astra does, as told to the player under these rules. */
export function powerUnder(rules: DuelRules, def: AstraDef): string {
  return def.minHits === undefined ? def.power : def.power.replace(`after ${def.minHits} of`, `after ${rules.brahmaAfter} of`);
}
