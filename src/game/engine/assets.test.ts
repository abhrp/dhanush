import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { versions } from "../../../tools/sw/versions.ts";
import { asset } from "./assets";

describe("asset() under a base path (as on GitHub Pages)", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/dhanush"));
  afterEach(() => vi.unstubAllEnvs());

  it("prefixes a site path once", () => {
    expect(asset("/atlases/none/none.json")).toBe("/dhanush/atlases/none/none.json");
    expect(asset("music/a.m4a")).toBe("/dhanush/music/a.m4a");
  });

  it("leaves an already-prefixed path alone", () => {
    expect(asset(asset("/atlases/fx/fx.json"))).toBe(asset("/atlases/fx/fx.json"));
  });

  it("still prefixes a path that only starts like the base", () => {
    expect(asset("/dhanushx/a")).toBe("/dhanush/dhanushx/a");
  });
});

describe("asset versions", () => {
  it("names a game file's content in its URL, so the service worker never serves it stale", () => {
    expect(asset("/atlases/fx/fx.json")).toMatch(/^\/atlases\/fx\/fx\.json\?v=[0-9a-f]{10}$/);
    expect(asset("/sw.js")).toBe("/sw.js"); // not a versioned file
  });

  it("are current: src/game/data/asset-versions.json matches public/ (npm run build regenerates it)", () => {
    expect(JSON.parse(readFileSync("src/game/data/asset-versions.json", "utf8"))).toEqual(versions());
  });
});
