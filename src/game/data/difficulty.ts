/**
 * Opponent strength by duel slot (1–10), from docs/GAME_PLAN.md §6.
 * M1 uses aimErrorDeg, shotInterval and previewTime; the rest arrive in M2/M3.
 */
export interface Difficulty {
  slot: number;
  /** Standard deviation of the AI's aim, in degrees. */
  aimErrorDeg: number;
  /** Average seconds between AI shots. */
  shotInterval: number;
  /** Chance the AI shoots down an incoming arrow (M2). */
  interceptChance: number;
  /** How readily the AI moves to dodge (M2). 0 = never, 1 = always. */
  dodge: number;
  /** Astra types the AI may use (M3). */
  astras: number;
  /** Wind strength in px/s² (M2). */
  wind: number;
  /** Seconds of flight shown by the player's aiming preview. */
  previewTime: number;
}

const ROWS: [number, number, number, number, number, number, number][] = [
  // aimErr, interval, intercept, dodge, astras, wind, preview
  [12, 3.0, 0.0, 0.0, 0, 0, 1.0],
  [10.5, 2.8, 0.0, 0.1, 0, 0, 1.0],
  [9, 2.5, 0.1, 0.1, 0, 20, 0.8],
  [7.5, 2.2, 0.15, 0.3, 0, 20, 0.7],
  [6, 2.0, 0.25, 0.3, 1, 40, 0.6],
  [5, 1.8, 0.3, 0.6, 1, 40, 0.55],
  [4.2, 1.6, 0.4, 0.6, 2, 60, 0.5],
  [3.4, 1.4, 0.5, 0.6, 2, 60, 0.45],
  [2.6, 1.2, 0.6, 0.8, 3, 60, 0.4],
  [2, 1.0, 0.7, 0.8, 4, 60, 0.35],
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
  }),
);

export function difficultyFor(slot: number): Difficulty {
  const i = Math.min(DIFFICULTY.length, Math.max(1, Math.round(slot))) - 1;
  return DIFFICULTY[i];
}
