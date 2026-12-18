import { Filter } from "pixi.js";

/**
 * PixiJS renders a filter at resolution 1 unless told otherwise, and a
 * container's filters all run at the lowest resolution among them. With bloom,
 * the grade and the film on the stage, and the lighting on the actors, every
 * frame from Medium up was drawn at 960 × 540 and stretched to the screen:
 * the "pixelated even at Ultra" look. "inherit" draws each filter at the
 * renderer's own resolution. Set once, before any filter is made (filters
 * read the default when constructed), by importing this module.
 */
Filter.defaultOptions.resolution = "inherit";
// Likewise a filter's working buffer has no antialiasing by default, so lines
// drawn under a filter (the reins, bows, bowstrings) came out stair-stepped:
// follow the renderer's (on).
Filter.defaultOptions.antialias = "inherit";

export const FULL_RES_FILTERS = Filter.defaultOptions.resolution === "inherit" && Filter.defaultOptions.antialias === "inherit";
