/** How a chariot's horses move. */
export type Gait = "idle" | "trot" | "gallop";

/**
 * The horses' gait for a chariot speed (px/s; the chariot tops out at 200)
 * and its playback rate in frames per second: standing below 15, trotting
 * to 90, galloping above, each quicker the faster the chariot goes.
 */
export function gaitFor(speed: number): { gait: Gait; fps: number } {
  if (speed < 15) return { gait: "idle", fps: 12 };
  if (speed < 90) return { gait: "trot", fps: 16 * Math.max(0.7, speed / 60) };
  return { gait: "gallop", fps: 20 * Math.max(0.85, speed / 160) };
}
