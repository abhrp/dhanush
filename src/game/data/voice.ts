import { sentences } from "./duels";
import CUES from "./voice.json";

/**
 * Sanjaya's narration, spoken (public/voice, made by `npm run voice` with
 * Kokoro-82M): the file for a duel and when each sentence is spoken, for
 * the captions.
 */
export interface VoiceLine {
  file: string;
  /** [start, end] in seconds, one per sentence of the narration. */
  cues: [number, number][];
}

const cues = CUES as unknown as Record<string, [number, number][]>;

export function voiceLine(hero: string, slot: number, narration: string): VoiceLine | null {
  const id = `${hero}-${slot}`;
  const c = cues[id];
  // A narration edited since it was spoken would be captioned out of step: better unspoken.
  if (!c || c.length !== sentences(narration).length) return null;
  return { file: `/voice/${id}.mp3`, cues: c };
}

/** The sentence being spoken at `t` seconds, or null between sentences. */
export function cueAt(cues: readonly [number, number][], t: number): number | null {
  const i = cues.findIndex(([a, b]) => t >= a && t < b + 0.25);
  return i < 0 ? null : i;
}
