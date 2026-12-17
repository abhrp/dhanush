import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asset } from "./assets";

describe("asset() under a base path (as on GitHub Pages)", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/dhanush"));
  afterEach(() => vi.unstubAllEnvs());

  it("prefixes a site path once", () => {
    expect(asset("/atlases/fx/fx.json")).toBe("/dhanush/atlases/fx/fx.json");
    expect(asset("music/a.m4a")).toBe("/dhanush/music/a.m4a");
  });

  it("leaves an already-prefixed path alone", () => {
    expect(asset(asset("/atlases/fx/fx.json"))).toBe("/dhanush/atlases/fx/fx.json");
  });

  it("still prefixes a path that only starts like the base", () => {
    expect(asset("/dhanushx/a")).toBe("/dhanush/dhanushx/a");
  });
});
