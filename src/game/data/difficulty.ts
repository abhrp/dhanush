/**
 * Opponent strength by duel slot (1–10), from docs/GAME_PLAN.md §6.
 * interceptChance and astras are used from later steps.
 */
export interface Difficulty {
  slot: number;
  /** Standard deviation of the AI's aim, in degrees. */
  aimErrorDeg: number;
  /** Average seconds between AI shots. */
  shotInterval: number;
  /** Chance the AI shoots down an incoming arrow (M2). */
  interceptChance: number;
  /** Chance the AI drives out of the way of an arrow it sees coming. */
  dodge: number;
  /** Astra types the AI may use (M3). */
  astras: number;
  /** Steady wind push in px/s² (direction is random per duel). */
  wind: number;
  /** Wind rises and falls in gusts. */
  gusting: boolean;
  /** Seconds of flight shown by the player's aiming preview. */
  previewTime: number;
  /** Aim ahead of a moving target instead of at where it is now. */
  leads: boolean;
}

const ROWS: [number, number, number, number, number, number, number][] = [
  // aimErr, interval, intercept, dodge, astras, wind, preview
  [12, 3.0, 0.0, 0.0, 0, 0, 1.0],
  [10.5, 2.8, 0.0, 0.1, 0, 0, 1.0],
  [9, 2.5, 0.1, 0.1, 0, 90, 0.8],
  [7.5, 2.2, 0.15, 0.3, 0, 110, 0.7],
  [6, 2.0, 0.25, 0.3, 1, 140, 0.6],
  [5, 1.8, 0.3, 0.6, 1, 160, 0.55],
  [4.2, 1.6, 0.4, 0.6, 2, 190, 0.5],
  [3.4, 1.4, 0.5, 0.6, 2, 210, 0.45],
  [2.6, 1.2, 0.6, 0.8, 3, 230, 0.4],
  [2, 1.0, 0.7, 0.8, 4, 250, 0.35],
];

export const DIFFICULTY: readonly Difficulty[] = ROWS.map(
  ([aimErrorDeg, shotInterval, interceptChance, dodge, astras, wind, previewTime], i) => ({
    slot: i + 1,
    aimErrorDeg,
    shotInterval,
    interceptChance,
    dodge,
    astras,
    wind,
    previewTime,
    leads: i >= 6,
    gusting: i >= 6,
  }),
);

export function difficultyFor(slot: number): Difficulty {
  const i = Math.min(DIFFICULTY.length, Math.max(1, Math.round(slot))) - 1;
  return DIFFICULTY[i];
}
