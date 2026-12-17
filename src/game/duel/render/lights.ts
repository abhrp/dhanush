import type { TimeOfDay } from "@/game/data/art";

/**
 * How the actors (chariots, horses, archers, charioteers) are lit for each
 * time of day, from their normal maps. Directions are in the normal maps'
 * space: x to the right, y up, z toward the viewer. The enemy is drawn
 * mirrored, so its normals' x is flipped before lighting: one sun lights
 * both chariots from the same side of the field.
 *
 * A light is a multiplier on the sprite's colour. The sprites carry soft,
 * baked light already, so a surface facing the camera gets about 1 at dusk
 * (the light the sprites were rendered in) and the rig adds where the sun
 * and sky fall, and takes away where they don't.
 */
export type RGB = readonly [number, number, number];
export type Vec3 = readonly [number, number, number];

export interface LightRig {
  /** Ambient from the sky, on surfaces facing up. */
  sky: RGB;
  /** Ambient bounced from the ground, on surfaces facing down. */
  ground: RGB;
  /** The sun (or moon): direction toward it, and colour × intensity. */
  key: { dir: Vec3; colour: RGB };
  /** Edge light (on surfaces turned away from the viewer): keeps silhouettes readable, at night most of all. */
  rim: RGB;
}

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export const LIGHTS: Record<TimeOfDay, LightRig> = {
  // Low sun ahead of the player, a little behind the field: warm side and rim light, pale cool sky.
  dawn: {
    sky: [0.98, 1.0, 1.06],
    ground: [0.8, 0.76, 0.78],
    key: { dir: norm([0.75, 0.3, 0.2]), colour: [0.42, 0.3, 0.2] },
    rim: [0.18, 0.15, 0.14],
  },
  // High, white sun from the front: strong top light, warm bounce from the dust.
  noon: {
    sky: [1.04, 1.04, 1.06],
    ground: [0.84, 0.78, 0.7],
    key: { dir: norm([0.25, 0.85, 0.45]), colour: [0.32, 0.31, 0.28] },
    rim: [0.08, 0.08, 0.08],
  },
  // The sun low behind the field: afterglow in front, amber rims on the edges.
  dusk: {
    sky: [1.04, 0.99, 1.06],
    ground: [0.92, 0.84, 0.84],
    key: { dir: norm([0.5, 0.25, -0.45]), colour: [0.5, 0.3, 0.15] },
    rim: [0.22, 0.13, 0.08],
  },
  // Moonlight: dim and blue, a cool rim so the archers still read.
  night: {
    sky: [0.4, 0.46, 0.66],
    ground: [0.2, 0.2, 0.28],
    key: { dir: norm([-0.4, 0.6, 0.4]), colour: [0.2, 0.25, 0.4] },
    rim: [0.25, 0.32, 0.55],
  },
};

/** The light (a colour multiplier) on a surface with normal `n` (unit), as the lighting shader computes it. */
export function lightAt(rig: LightRig, n: Vec3): [number, number, number] {
  const up = n[1] * 0.5 + 0.5;
  const key = Math.max(0, n[0] * rig.key.dir[0] + n[1] * rig.key.dir[1] + n[2] * rig.key.dir[2]);
  const edge = (1 - Math.min(1, Math.max(0, n[2]))) ** 3;
  return [0, 1, 2].map((i) => rig.ground[i] + (rig.sky[i] - rig.ground[i]) * up + rig.key.colour[i] * key + rig.rim[i] * edge) as [
    number,
    number,
    number,
  ];
}
