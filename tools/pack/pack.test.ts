import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { alphaBox, ktxTool, pack, snapMask } from "./pack.ts";

const hasKtx = (() => {
  try {
    execFileSync(ktxTool(), ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const dir = mkdtempSync(join(tmpdir(), "pack-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A 200×160 render with a solid disc of colour `fill` at (cx, cy). */
const disc = (cx: number, cy: number, r: number, fill: string) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="160"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/></svg>`))
    .png()
    .toBuffer();

describe("pack", () => {
  it("trims, packs every pass with one layout, and writes a manifest", async () => {
    const input = join(dir, "renders");
    mkdirSync(join(input, "run"), { recursive: true });
    for (let i = 1; i <= 6; i++) {
      writeFileSync(join(input, "run", `run_${i}.png`), await disc(40 + i * 15, 80, 20 + i, "#c04020"));
      writeFileSync(join(input, "run", `run_${i}.normal.png`), await disc(40 + i * 15, 80, 20 + i, "#8080ff"));
    }
    writeFileSync(
      join(input, "pack.json"),
      JSON.stringify({ scale: 2, pivots: { "*": [100, 150] }, animations: { run: { frames: "run/run_*", fps: 12, events: { hoof: [2, 5] } } } }),
    );
    const out = join(dir, "out");
    const m = await pack({ input, out, name: "test", maxSize: 256, padding: 2, png: true });

    expect(m.passes).toEqual(["beauty", "normal"]);
    expect(m.scale).toBe(2);
    expect(Object.keys(m.frames)).toEqual(["run/run_1", "run/run_2", "run/run_3", "run/run_4", "run/run_5", "run/run_6"]);
    expect(m.animations.run).toEqual({ frames: Object.keys(m.frames), fps: 12, loop: true, events: { hoof: [2, 5] } });
    const f = m.frames["run/run_3"];
    // Trimmed to the disc (r = 23 around x = 85), the untrimmed size kept.
    expect([f.w, f.h, f.sw, f.sh]).toEqual([46, 46, 200, 160]);
    expect(f.ox).toBe(62);
    expect(f.pivot).toEqual([100, 150]);
    for (const p of m.pages) {
      for (const pass of m.passes) {
        expect(existsSync(join(out, p.files[pass]!.png!))).toBe(true);
        expect(existsSync(join(out, p.files[pass]!.webp!))).toBe(true);
      }
    }
    expect(existsSync(join(out, "test.json"))).toBe(true);

    // The frame's centre pixel is the disc colour on the beauty page and the normal colour on the normal page.
    const page = m.pages[f.page];
    const at = async (file: string) => {
      const { data } = await sharp(join(out, file)).raw().toBuffer({ resolveWithObject: true });
      const i = ((f.y + f.h / 2) * page.w + f.x + f.w / 2) * 4;
      return [data[i], data[i + 1], data[i + 2], data[i + 3]];
    };
    expect(await at(page.files.beauty!.png!)).toEqual([0xc0, 0x40, 0x20, 255]);
    expect(await at(page.files.normal!.png!)).toEqual([0x80, 0x80, 0xff, 255]);
    // Lossless WebP keeps data passes exact.
    expect(await at(page.files.normal!.webp!)).toEqual([0x80, 0x80, 0xff, 255]);

    // By default PNG pages are not shipped beside WebP ones, and an earlier pack's are removed.
    const lean = await pack({ input, out, name: "test", maxSize: 256, padding: 2 });
    for (const p of lean.pages) {
      for (const pass of lean.passes) {
        expect(p.files[pass]!.png).toBeUndefined();
        expect(p.files[pass]!.bytes.png).toBeUndefined();
        expect(existsSync(join(out, p.files[pass]!.webp!))).toBe(true);
      }
    }
    expect(readdirSync(out).filter((f) => f.endsWith(".png"))).toEqual([]);
  });

  // Needs KTX-Software's `ktx` (not installed in CI).
  it.skipIf(!hasKtx)("encodes KTX2 pages: ETC1S for colour, UASTC for data, with mipmaps", async () => {
    const input = join(dir, "k");
    mkdirSync(input, { recursive: true });
    writeFileSync(join(input, "a.png"), await disc(100, 80, 30, "#c04020"));
    writeFileSync(join(input, "a.normal.png"), await disc(100, 80, 30, "#8080ff"));
    const out = join(dir, "kout");
    const m = await pack({ input, out, name: "k", ktx2: true });
    const files = m.pages[0].files;
    for (const pass of ["beauty", "normal"] as const) {
      const bytes = readFileSync(join(out, files[pass]!.ktx2!));
      expect(bytes.subarray(1, 7).toString("latin1")).toBe("KTX 20");
      expect(files[pass]!.bytes.ktx2).toBe(bytes.length);
    }
    const info = (f: string) => execFileSync(ktxTool(), ["info", join(out, f)]).toString();
    expect(info(files.beauty!.ktx2!)).toMatch(/KTX_SS_BASIS_LZ/);
    expect(info(files.normal!.ktx2!)).toMatch(/KTX_SS_ZSTD/);
    expect(info(files.beauty!.ktx2!)).toMatch(/levelCount: [2-9]/);
  });

  it("snapMask makes flags exact over the beauty's coverage, filling edges the mask missed", () => {
    // 4×1: the mask has a red pixel and a half-green one; the beauty covers the first three.
    const mask = new Uint8Array([200, 0, 0, 255, 0, 140, 0, 255, 0, 0, 0, 0, 255, 255, 255, 255]);
    const beauty = new Uint8Array([9, 9, 9, 255, 9, 9, 9, 128, 9, 9, 9, 10, 0, 0, 0, 0]);
    expect([...snapMask(mask, beauty, 4, 1)]).toEqual([
      255, 0, 0, 255, // snapped
      0, 255, 0, 255, // snapped, opaque where the beauty has any alpha
      0, 255, 0, 255, // missed by the mask: its neighbour's flags
      0, 0, 0, 0, // outside the beauty: clear
    ]);
  });

  it("alphaBox finds the opaque bounds", () => {
    const w = 5;
    const px = new Uint8Array(w * 4 * 4);
    px[(1 * w + 2) * 4 + 3] = 255;
    px[(3 * w + 3) * 4 + 3] = 10;
    expect(alphaBox(px, w, 4)).toEqual({ tx: 2, ty: 1, tw: 2, th: 3 });
    expect(alphaBox(new Uint8Array(16), 2, 2)).toEqual({ tx: 0, ty: 0, tw: 1, th: 1 });
  });
});
