import { describe, expect, it } from "vitest";
import { BUDGETS, checkBudgets } from "./budgets";
import type { AtlasManifest } from "./manifest";

const atlas = (bytes: number): AtlasManifest => ({
  version: 1,
  name: "set",
  scale: 1,
  passes: ["beauty"],
  pages: [{ w: 64, h: 64, files: { beauty: { png: "set-0.png", ktx2: "set-0.ktx2", bytes: { png: 100, ktx2: bytes } } } }],
  frames: { a: { page: 0, x: 0, y: 0, w: 8, h: 8, ox: 0, oy: 0, sw: 8, sh: 8, pivot: [4, 8] } },
  animations: {},
});

describe("budgets", () => {
  it("passes a small site", () => {
    const r = checkBudgets(
      [{ path: "index.html", bytes: 5000 }, { path: "atlases/set/set-0.png", bytes: 100 }, { path: "atlases/set/set-0.ktx2", bytes: 300 }],
      [{ path: "a.js", gzip: 100_000 }],
      [{ path: "atlases/set/set.json", manifest: atlas(300) }],
    );
    expect(r.failures).toEqual([]);
    expect(r.lines.some((l) => l.includes("atlas set"))).toBe(true);
  });

  it("fails on heavy JS, big files, missing or mis-sized atlas files, and oversize atlases", () => {
    const r = checkBudgets(
      [{ path: "huge.bin", bytes: BUDGETS.largestFile + 1 }, { path: "atlases/set/set-0.png", bytes: 99 }],
      [{ path: "a.js", gzip: BUDGETS.firstLoadJsGzip + 1 }],
      [{ path: "atlases/set/set.json", manifest: atlas(BUDGETS.atlasSet + 1) }],
    );
    const all = r.failures.join("\n");
    expect(all).toMatch(/first-load JS/);
    expect(all).toMatch(/largest file \(huge.bin\)/);
    expect(all).toMatch(/set-0.png is 99 bytes, manifest says 100/);
    expect(all).toMatch(/missing atlases\/set\/set-0.ktx2/);
    expect(all).toMatch(/atlas set/);
  });

  it("reports invalid manifests", () => {
    const r = checkBudgets([], [], [{ path: "atlases/x/x.json", manifest: { version: 9 } }]);
    expect(r.failures[0]).toMatch(/atlases\/x\/x.json: version 9/);
  });

  it("counts what Begin waits for: the duel's drawn pages and the listed files, not the rest", () => {
    const files = [
      { path: "atlases/set/set-0.png", bytes: 100 },
      { path: "atlases/set/set-0.ktx2", bytes: 3 * 1024 * 1024 },
      { path: "sfx/a.mp3", bytes: 2 * 1024 * 1024 },
      { path: "music/big.m4a", bytes: 50 * 1024 * 1024 },
    ];
    const big = { path: "atlases/set/set.json", manifest: atlas(3 * 1024 * 1024) };
    const r = checkBudgets(files, [], [big], { atlases: ["set"], files: ["sfx/a.mp3"] });
    expect(r.failures.join("\n")).toMatch(/Begin waits for: 5\.0 MB over 4\.0 MB/);
    const missing = checkBudgets(files, [], [big], { atlases: ["gone"], files: [] });
    expect(missing.failures).toContain("first duel: atlas gone not built");
  });

  it("counts each duel's download once per file, shared pages included", () => {
    const coat = (name: string, normal: string): AtlasManifest => ({
      ...atlas(1000),
      name,
      passes: ["beauty", "normal"],
      pages: [
        {
          w: 64,
          h: 64,
          files: {
            beauty: { webp: `${name}-0.webp`, ktx2: `${name}-0.ktx2`, bytes: { webp: 10, ktx2: 1000 } },
            normal: { webp: normal.replace("ktx2", "webp"), ktx2: normal, bytes: { webp: 10, ktx2: 4 * 1024 * 1024 } },
          },
        },
      ],
    });
    const white = coat("horse-white", "horse-white-0.normal.ktx2");
    const bay = coat("horse-bay", "../horse-white/horse-white-0.normal.ktx2");
    const files = [
      ["atlases/horse-white/horse-white-0.webp", 10],
      ["atlases/horse-white/horse-white-0.ktx2", 1000],
      ["atlases/horse-white/horse-white-0.normal.webp", 10],
      ["atlases/horse-white/horse-white-0.normal.ktx2", 4 * 1024 * 1024],
      ["atlases/horse-bay/horse-bay-0.webp", 10],
      ["atlases/horse-bay/horse-bay-0.ktx2", 1000],
    ].map(([path, bytes]) => ({ path: path as string, bytes: bytes as number }));
    const r = checkBudgets(
      files,
      [],
      [
        { path: "atlases/horse-white/horse-white.json", manifest: white },
        { path: "atlases/horse-bay/horse-bay.json", manifest: bay },
      ],
      undefined,
      [{ name: "white vs bay", atlases: ["horse-white", "horse-bay"] }, { name: "vs nobody", atlases: ["horse-grey"] }],
    );
    // 4 MB of normals once, not twice (which would be over the 6 MB a duel may download).
    expect(r.failures).toEqual(["vs nobody: atlas horse-grey not built"]);
    expect(r.lines.some((l) => l.includes("heaviest duel (white vs bay)") && l.includes("4.0 MB"))).toBe(true);
  });
});
