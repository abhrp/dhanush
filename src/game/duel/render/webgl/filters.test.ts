import { Filter } from "pixi.js";
import { describe, expect, it } from "vitest";
import { FULL_RES_FILTERS } from "./filters";

// Filters can't be built without a browser (they compile shaders); the
// pixi-filters used (bloom, adjustment, film, colour map) and PixiJS's blur
// take their resolution from Filter.defaultOptions and size their working
// buffers to their input, so the default is what matters.
describe("filters", () => {
  it("draw at the renderer's resolution, not 1 px per unit", () => {
    expect(FULL_RES_FILTERS).toBe(true);
    expect(Filter.defaultOptions.resolution).toBe("inherit");
    expect(Filter.defaultOptions.antialias).toBe("inherit");
  });
});
