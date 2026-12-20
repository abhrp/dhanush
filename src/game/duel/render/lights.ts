import type { TimeOfDay } from "@/game/data/art";

/**
 * How the actors (chariots, horses, archers, charioteers) are lit for each
 * time of day, from their normal maps. Directions are in the normal maps'
 * space: x to the right, y up, z toward the viewer. The enemy is drawn
 * mirrored, so its normals' x is flipped before lighting: one sun lights
 * both chariots from the same side of the field.
 *
 * A light is a multiplier on the sprite's colour. The sprites are rendered
 * under an even, neutral light (tools/blender/kit.py: neutral_rig), so a
 * camera-facing surface shows close to its albedo, and all the colour and
 * direction of the time of day comes from here.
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
  /**
   * The chariot's shadow on the ground, cast away from the key light: `drop`
   * is how far it falls toward the viewer per unit of height (negative: away,
   * behind the chariot), `skew` how far sideways, `alpha` how dark; `contact`
   * is the soft shadow right under the wheels and hooves.
   */
  shadow: { drop: number; skew: number; alpha: number; contact: number };
}

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export const LIGHTS: Record<TimeOfDay, LightRig> = {
  // Low sun ahead on the left (east), early and pale gold; a cool, pale sky.
  dawn: {
    sky: [0.86, 0.87, 0.95],
    ground: [0.48, 0.44, 0.47],
    key: { dir: norm([-0.7, 0.3, -0.3]), colour: [0.8, 0.6, 0.42] },
    rim: [0.2, 0.16, 0.14],
    shadow: { drop: 0.25, skew: 0.9, alpha: 0.45, contact: 0.35 },
  },
  // High white sun from the front: strong top light, warm bounce from the dust.
  noon: {
    sky: [0.96, 0.96, 0.99],
    ground: [0.55, 0.5, 0.45],
    key: { dir: norm([0.25, 0.85, 0.45]), colour: [0.38, 0.37, 0.34] },
    rim: [0.05, 0.05, 0.05],
    shadow: { drop: -0.1, skew: -0.15, alpha: 0.5, contact: 0.5 },
  },
  // The sun low on the right, behind the field (where the backdrop has it): a rose afterglow
  // on what faces the viewer, a violet sky above, warm sun and rims on the edges.
  dusk: {
    sky: [0.94, 0.8, 0.8],
    ground: [0.44, 0.33, 0.3],
    key: { dir: norm([0.6, 0.25, -0.5]), colour: [1.0, 0.58, 0.28] },
    rim: [0.32, 0.18, 0.09],
    shadow: { drop: 0.3, skew: -0.9, alpha: 0.6, contact: 0.4 },
  },
  // Moonlight from the moon ahead on the left: dim and blue, a cool rim so the archers still read.
  night: {
    sky: [0.32, 0.38, 0.58],
    ground: [0.14, 0.14, 0.2],
    key: { dir: norm([-0.45, 0.6, -0.3]), colour: [0.22, 0.28, 0.45] },
    rim: [0.3, 0.38, 0.62],
    shadow: { drop: 0.15, skew: 0.4, alpha: 0.22, contact: 0.25 },
  },
  // Under storm cloud: flat, grey-blue light from above, hardly a shadow.
  storm: {
    sky: [0.46, 0.5, 0.58],
    ground: [0.2, 0.2, 0.23],
    key: { dir: norm([0.1, 0.9, 0.2]), colour: [0.12, 0.12, 0.13] },
    rim: [0.12, 0.13, 0.16],
    shadow: { drop: -0.05, skew: -0.1, alpha: 0.12, contact: 0.3 },
  },
};

/** Between two rigs (their lights blended, the key's direction turned from one to the other). */
export function mixRig(a: LightRig, b: LightRig, k: number): LightRig {
  const n = (x: number, y: number) => x + (y - x) * k;
  const v = (x: Vec3, y: Vec3): Vec3 => [n(x[0], y[0]), n(x[1], y[1]), n(x[2], y[2])];
  return {
    sky: v(a.sky, b.sky),
    ground: v(a.ground, b.ground),
    key: { dir: norm(v(a.key.dir, b.key.dir)), colour: v(a.key.colour, b.key.colour) },
    rim: v(a.rim, b.rim),
    shadow: {
      drop: n(a.shadow.drop, b.shadow.drop), skew: n(a.shadow.skew, b.shadow.skew),
      alpha: n(a.shadow.alpha, b.shadow.alpha), contact: n(a.shadow.contact, b.shadow.contact),
    },
  };
}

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

/** A light in the world (stage px): fire, lightning, a torch. Lights the actors from their normals and glows on the field. */
export interface PointLight {
  x: number;
  y: number;
  /** Reach, px: the light falls to nothing there. */
  radius: number;
  colour: RGB;
  intensity: number;
}

/** At most this many point lights shade the actors (the shader's array); the brightest win. */
export const MAX_POINT_LIGHTS = 8;

/** The lights that count this frame: the strongest few, by intensity × reach. */
export function strongest(lights: readonly PointLight[], n = MAX_POINT_LIGHTS): PointLight[] {
  return lights
    .filter((l) => l.intensity > 0.01 && l.radius > 1)
    .sort((a, b) => b.intensity * b.radius - a.intensity * a.radius)
    .slice(0, n);
}

/** "#rrggbb" → 0–1 components. */
export function rgbOf(hex: string): RGB {
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** A torch's flicker (0.75–1), smooth and never repeating exactly. */
export function flicker(time: number, seed: number): number {
  const f = Math.sin(time * 9.1 + seed) * 0.5 + Math.sin(time * 14.3 + seed * 2.1) * 0.3 + Math.sin(time * 23.7 + seed * 3.7) * 0.2;
  return 0.875 + 0.125 * f;
}
