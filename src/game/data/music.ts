import type { Track } from "../engine/music";

export type TrackName = "narration" | "battle";

/**
 * Background score made for Dhanush, generated with Google Gemini from the
 * project author's prompts (see public/music/CREDITS.txt). Each piece is
 * cut to loop without a seam (its fade-out crossfaded into its opening) and
 * encoded as 48 kbps HE-AAC.
 */
export const TRACKS: Record<TrackName, Track> = {
  /** Sanjaya's telling, menus and results. */
  narration: { file: "/music/narration.m4a", gain: 0.45 }, // rms ≈ 0.17: as quiet as the old narration theme
  /** The duel. */
  battle: { file: "/music/battle.m4a", gain: 0.5 }, // rms ≈ 0.17: kept under the sound effects
};

/** Shown on the results screen. */
export const MUSIC_CREDIT = "Music generated with Google Gemini for Dhanush.";
