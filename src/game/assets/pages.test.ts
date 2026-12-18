import { afterEach, describe, expect, it, vi } from "vitest";
import { AssetLoader } from "../engine/loader";
import type { AtlasManifest } from "./manifest";
import { atlasUrl } from "../data/art";
import { atlasLoadItems, colourFormat, pageFiles, resolvePath } from "./pages";

const manifest = (): AtlasManifest => ({
  version: 1,
  name: "t",
  scale: 2,
  passes: ["beauty", "normal"],
  pages: [
    {
      w: 64,
      h: 64,
      files: {
        beauty: { png: "t-0.png", webp: "t-0.webp", ktx2: "t-0.ktx2", bytes: { png: 30, webp: 20, ktx2: 10 } },
        normal: { png: "t-0.normal.png", bytes: { png: 40 } },
      },
    },
  ],
  frames: { a: { page: 0, x: 0, y: 0, w: 10, h: 10, ox: 0, oy: 0, sw: 10, sh: 10, pivot: [5, 10] } },
  animations: {},
});

describe("pageFiles", () => {
  it("serves WebP where a page ships no PNG, even when PNG is asked for", () => {
    const m = manifest();
    m.pages[0].files.beauty = { webp: "t-0.webp", ktx2: "t-0.ktx2", bytes: { webp: 20, ktx2: 10 } };
    for (const format of ["webp", "png"] as const) {
      expect(pageFiles(m, "/atlases/t/t.json", format, ["beauty"]).map((f) => [f.kind, f.path, f.bytes])).toEqual([["webp", "/atlases/t/t-0.webp", 20]]);
    }
  });

  it("picks the preferred format where the atlas has it, next to the manifest", () => {
    const m = manifest();
    expect(pageFiles(m, "/atlases/t/t.json", "ktx2", ["beauty", "normal"]).map((f) => [f.path, f.bytes])).toEqual([
      ["/atlases/t/t-0.ktx2", 10],
      ["/atlases/t/t-0.normal.png", 40],
    ]);
    expect(pageFiles(m, "/atlases/t/t.json", "webp")[0].path).toBe("/atlases/t/t-0.webp");
    expect(pageFiles(m, "/atlases/t/t.json", "png")[0].path).toBe("/atlases/t/t-0.png");
  });
});

describe("auto format", () => {
  it("fetches colour in the device's format and data (normal maps) as KTX2", () => {
    const m = manifest();
    m.pages[0].files.normal = { webp: "t-0.normal.webp", ktx2: "t-0.normal.ktx2", bytes: { webp: 50, ktx2: 45 } };
    const kinds = (colour: "ktx2" | "webp") => pageFiles(m, "/atlases/t/t.json", "auto", ["beauty", "normal"], colour).map((f) => f.kind);
    expect(kinds("webp")).toEqual(["webp", "ktx2"]); // a desktop: clean colour, compressed normals
    expect(kinds("ktx2")).toEqual(["ktx2", "ktx2"]); // a phone: everything compressed
  });

  it("fetches masks like colour: small lossless WebP on a desktop, KTX2 on a phone", () => {
    const m = manifest();
    m.passes.push("mask");
    m.pages[0].files.mask = { webp: "t-0.mask.webp", ktx2: "t-0.mask.ktx2", bytes: { webp: 7, ktx2: 47 } };
    const kinds = (colour: "ktx2" | "webp") => pageFiles(m, "/atlases/t/t.json", "auto", ["mask"], colour).map((f) => f.kind);
    expect(kinds("webp")).toEqual(["webp"]);
    expect(kinds("ktx2")).toEqual(["ktx2"]);
  });

  it("keeps KTX2 where there is no window to ask (build tools, tests)", () => {
    expect(colourFormat()).toBe("ktx2");
  });
});

describe("atlasLoadItems", () => {
  it("fetches and validates the manifests, then lists the pages of the passes drawn", async () => {
    const loader = new AssetLoader(async () => new Response(JSON.stringify(manifest())));
    const items = await atlasLoadItems(["/a/t.json"], loader);
    expect(items).toEqual([{ path: "/a/t-0.ktx2", bytes: 10 }]); // normal maps wait for live lighting
  });

  it("rejects a broken manifest", async () => {
    const bad = { ...manifest(), version: 99 };
    const loader = new AssetLoader(async () => new Response(JSON.stringify(bad)));
    await expect(atlasLoadItems(["/a/t.json"], loader)).rejects.toThrow(/Bad atlas/);
  });
});

describe("atlas loading under a base path (as on GitHub Pages)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("requests the manifest and its pages with the base path once", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/dhanush");
    const asked: string[] = [];
    const loader = new AssetLoader(async (u) => {
      asked.push(u);
      return new Response(JSON.stringify(manifest()));
    });
    const items = await atlasLoadItems([atlasUrl("t")], loader);
    await loader.loadAll(items);
    expect(asked).toEqual(["/dhanush/atlases/t/t.json", "/dhanush/atlases/t/t-0.ktx2"]);
  });
});

describe("resolvePath", () => {
  it("resolves a page shared from a sibling atlas to that atlas's own path", () => {
    expect(resolvePath("/dhanush/atlases/horse-bay/", "../horse-white/horse-white-0.normal.ktx2")).toBe(
      "/dhanush/atlases/horse-white/horse-white-0.normal.ktx2",
    );
    expect(resolvePath("atlases/set/", "set-0.webp")).toBe("atlases/set/set-0.webp");
    expect(resolvePath("atlases/set/", "./set-0.webp")).toBe("atlases/set/set-0.webp");
  });
});
