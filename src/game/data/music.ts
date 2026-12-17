import type { Track } from "../engine/music";

export type TrackName = "narration" | "battle";

/**
 * Background score. Both pieces are by Kevin MacLeod (incompetech.com),
 * licensed under Creative Commons: By Attribution 4.0
 * (https://creativecommons.org/licenses/by/4.0/), transcoded to 48 kbps HE-AAC.
 * See public/music/CREDITS.txt.
 */
export const TRACKS: Record<TrackName, Track> = {
  /** Sarod, dilruba and drone: Sanjaya's telling, menus and results. */
  narration: { file: "/music/dhaka.m4a", gain: 1.0 }, // a quiet recording (rms ≈ 0.08)
  /** Choir, war horn, brass and drums: the duel. */
  battle: { file: "/music/clash-defiant.m4a", gain: 0.28 }, // rms ≈ 0.31: kept under the sound effects
};

export const MUSIC_CREDITS = [
  { title: "Dhaka", author: "Kevin MacLeod", url: "https://incompetech.com" },
  { title: "Clash Defiant", author: "Kevin MacLeod", url: "https://incompetech.com" },
] as const;
