import type { ArcherId } from "./archers";

/** One duel in a journey. Modifiers (§9 of the plan) arrive in M2+. */
export interface DuelDef {
  player: ArcherId;
  opponent: ArcherId;
  slot: number;
  title: string;
  setting: string;
  /** Sanjaya's narration to Dhritarashtra, shown before the duel. */
  narration: string;
}

/** M1: the first duel of Arjuna's journey. */
export const FIRST_DUEL: DuelDef = {
  player: "arjuna",
  opponent: "ashwatthama",
  slot: 1,
  title: "Training bout",
  setting: "Drona's ashram",
  narration:
    "O King, in the ashram of Drona the two finest pupils face each other: Arjuna, and the guru's own son, Ashwatthama. The first to strike five times takes the day.",
};
