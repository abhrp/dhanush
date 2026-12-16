import type { ArcherId } from "./archers";

/**
 * One duel in a journey. Every duel is fought on the field of Kurukshetra
 * during the eighteen days of the war, as Sanjaya recounts it to the blind
 * king Dhritarashtra.
 */
export interface DuelDef {
  player: ArcherId;
  opponent: ArcherId;
  slot: number;
  title: string;
  /** Day of the war (1–18), when the epic fixes it. */
  day?: number;
  /** Sanjaya's narration to Dhritarashtra, shown before the duel. */
  narration: string;
}

export const BATTLEFIELD = "Kurukshetra";

/** The first duel of Arjuna's journey. */
export const FIRST_DUEL: DuelDef = {
  player: "arjuna",
  opponent: "ashwatthama",
  slot: 1,
  title: "The guru's son",
  narration:
    "O King, the conches have sounded across Kurukshetra. Through the dust, Arjuna's chariot meets that of Ashwatthama, son of their teacher Drona. Two pupils of one master now draw their bows against each other. The first to strike five times takes the day.",
};
