import type { TimeOfDay } from "@/game/data/art";

/**
 * The air between the camera and the field, per time of day (G4.5), over
 * the rendered backdrop: height fog lying on the plain, drifting dust
 * sheets (behind the chariots, and a fainter one in front), motes drifting
 * past the camera, and god rays from the sun when it is in the sky ahead.
 * Colours are 0xRRGGBB; alphas 0–1.
 */
export interface Atmosphere {
  /** Haze lying on the plain: strongest at the horizon, thinning toward the camera over `depth` px. */
  fog: { colour: number; alpha: number; depth: number };
  /** Dust sheets carried by the wind. */
  dust: { colour: number; alpha: number };
  /** Motes in front of everything: how many, their colour and alpha. */
  motes: { count: number; colour: number; alpha: number };
  /** Light shafts from the sun: 0 for none. */
  rays: number;
  raysColour: number;
  /** Smoke and dust from the astras, as the light colours them. */
  smoke: number;
}

export const ATMOSPHERE: Record<TimeOfDay, Atmosphere> = {
  dawn: {
    fog: { colour: 0xd8cfd0, alpha: 0.35, depth: 70 },
    dust: { colour: 0xe8d6c0, alpha: 0.1 },
    motes: { count: 14, colour: 0xfff0dc, alpha: 0.35 },
    rays: 0.4,
    raysColour: 0xfff1d6,
    smoke: 0xc9bfc0,
  },
  noon: {
    fog: { colour: 0xd9dde6, alpha: 0.18, depth: 50 },
    dust: { colour: 0xe6c79a, alpha: 0.14 },
    motes: { count: 10, colour: 0xfff4e0, alpha: 0.25 },
    rays: 0,
    raysColour: 0xffffff,
    smoke: 0xd4cfc6,
  },
  dusk: {
    fog: { colour: 0xe0a070, alpha: 0.28, depth: 60 },
    dust: { colour: 0xe6b478, alpha: 0.12 },
    motes: { count: 18, colour: 0xffd2a0, alpha: 0.4 },
    rays: 0.32,
    raysColour: 0xffc08a,
    smoke: 0xc6a690,
  },
  night: {
    fog: { colour: 0x2a3550, alpha: 0.3, depth: 60 },
    dust: { colour: 0x8090b0, alpha: 0.05 },
    motes: { count: 6, colour: 0xa8b8e0, alpha: 0.2 },
    rays: 0,
    raysColour: 0xc0d0ff,
    smoke: 0x4c5670,
  },
  storm: {
    fog: { colour: 0x5a6068, alpha: 0.45, depth: 90 },
    dust: { colour: 0x9a9690, alpha: 0.2 },
    motes: { count: 24, colour: 0xc8c4bc, alpha: 0.3 },
    rays: 0,
    raysColour: 0xffffff,
    smoke: 0x7e8288,
  },
};
