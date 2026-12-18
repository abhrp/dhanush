/**
 * Sprite packer: render passes in, atlas pages and a manifest out.
 *
 *   node tools/pack/pack.ts <renders dir> <out dir> [--name set] [--max 2048] [--padding 2] [--pot] [--ktx2]
 *
 * Input: PNG renders, one per frame and pass: idle_0001.png (beauty),
 * idle_0001.normal.png, idle_0001.mask.png, idle_0001.emit.png. Frame names
 * are paths without extension. Optional pack.json in the renders dir:
 *
 *   { "scale": 2, "pivots": { "*": [256, 480], "wheel*": [64, 64] },
 *     "anchors": { "*": { "banner": [300, 40] } },
 *     "animations": { "idle": { "frames": "idle_*", "fps": 24, "loop": true, "events": { "hoof": [3, 9] } } } }
 *
 * Patterns use * as a wildcard; the last matching pattern wins. Frames are
 * trimmed to the beauty pass's alpha (shared by every pass), packed with
 * MaxRects, and written as PNG pages plus a WebP fallback; with --ktx2 also
 * as KTX2 (Basis Universal: ETC1S for colour, UASTC for normal and mask
 * data, with mipmaps), which stays compressed on the GPU.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative } from "node:path";
import sharp, { type Sharp } from "sharp";
import { packRects } from "../../src/game/assets/maxrects.ts";
import {
  MANIFEST_VERSION,
  PASSES,
  PASS_SUFFIX,
  type AtlasAnimation,
  type AtlasFrame,
  type AtlasManifest,
  type PageFiles,
  type Pass,
} from "../../src/game/assets/manifest.ts";
import { validateManifest } from "../../src/game/assets/validate.ts";

interface PackMeta {
  scale?: number;
  pivots?: Record<string, [number, number]>;
  anchors?: Record<string, Record<string, [number, number]>>;
  animations?: Record<string, { frames: string | string[]; fps: number; loop?: boolean; events?: Record<string, number[]> }>;
}

interface Source {
  name: string;
  files: Partial<Record<Pass, string>>;
  sw: number;
  sh: number;
  /** Trim box from the beauty alpha. */
  tx: number;
  ty: number;
  tw: number;
  th: number;
}

export interface PackArgs {
  input: string;
  out: string;
  name?: string;
  maxSize?: number;
  padding?: number;
  pot?: boolean;
  webp?: boolean;
  /** Keep PNG pages beside the WebP ones (by default PNG is written only without WebP). */
  png?: boolean;
  /** Also encode KTX2 (Basis Universal) pages with KTX-Software's `ktx`. */
  ktx2?: boolean;
  /**
   * Encode normal maps lossily (WebP q90, about 5° off on average; KTX2 in
   * ETC1S, about 10°): around a third the size. For art seen briefly and in
   * motion, like a fall; the mask stays exact.
   */
  lossyNormals?: boolean;
}

export async function pack(a: PackArgs): Promise<AtlasManifest> {
  const name = a.name ?? basename(a.out);
  const meta: PackMeta = existsSync(join(a.input, "pack.json")) ? JSON.parse(readFileSync(join(a.input, "pack.json"), "utf8")) : {};
  const sources = await readSources(a.input);
  if (!sources.length) throw new Error(`No PNG renders in ${a.input}`);

  const { placed, pages } = packRects(
    sources.map((s) => ({ w: s.tw, h: s.th })),
    { maxSize: a.maxSize ?? 2048, padding: a.padding ?? 2, pot: a.pot },
  );
  const passes = PASSES.filter((p) => sources.some((s) => s.files[p]));
  for (const s of sources) {
    for (const p of passes) if (!s.files[p]) throw new Error(`${s.name}: missing ${p} pass (${s.name}${PASS_SUFFIX[p]}.png)`);
  }

  mkdirSync(a.out, { recursive: true });
  const manifest: AtlasManifest = {
    version: MANIFEST_VERSION,
    name,
    scale: meta.scale ?? 1,
    passes,
    pages: pages.map((p) => ({ w: p.w, h: p.h, files: {} })),
    frames: {},
    animations: {},
  };

  for (const [i, s] of sources.entries()) {
    const at = placed[i];
    const frame: AtlasFrame = {
      page: at.page, x: at.x, y: at.y, w: s.tw, h: s.th, ox: s.tx, oy: s.ty, sw: s.sw, sh: s.sh,
      pivot: lastMatch(meta.pivots, s.name) ?? [Math.round(s.sw / 2), s.sh],
    };
    const anchors = lastMatch(meta.anchors, s.name);
    if (anchors) frame.anchors = anchors;
    manifest.frames[s.name] = frame;
  }

  for (const [pi, page] of pages.entries()) {
    for (const pass of passes) {
      const layers = await Promise.all(
        sources.flatMap((s, i) =>
          placed[i].page !== pi
            ? []
            : [(pass === "mask" ? maskLayer(s) : sharp(s.files[pass]!).extract({ left: s.tx, top: s.ty, width: s.tw, height: s.th }).png().toBuffer())
                .then((input) => ({ input, left: placed[i].x, top: placed[i].y }))],
        ),
      );
      const base = `${name}-${pi}${PASS_SUFFIX[pass]}`;
      const img = sharp({ create: { width: page.w, height: page.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite(layers);
      const files: PageFiles = { bytes: {} };
      if (a.png || a.webp === false) {
        const png = await img.clone().png({ compressionLevel: 9, palette: false }).toBuffer();
        writeFileSync(join(a.out, `${base}.png`), png);
        files.png = `${base}.png`;
        files.bytes.png = png.length;
      } else rmSync(join(a.out, `${base}.png`), { force: true }); // from an earlier pack
      if (a.webp !== false) {
        // Data passes (normals, masks) must stay exact: lossless WebP for them (normals may be let off).
        const lossy = pass === "beauty" || pass === "emission" || (pass === "normal" && a.lossyNormals);
        const webp = await img.clone().webp(lossy ? { quality: 90, alphaQuality: 100 } : { lossless: true }).toBuffer();
        writeFileSync(join(a.out, `${base}.webp`), webp);
        files.webp = `${base}.webp`;
        files.bytes.webp = webp.length;
      }
      if (a.ktx2) {
        const file = `${base}.ktx2`;
        files.ktx2 = file;
        files.bytes.ktx2 = await encodeKtx2(img.clone(), pass, join(a.out, file), pass === "normal" && !!a.lossyNormals);
      }
      manifest.pages[pi].files[pass] = files;
    }
  }

  const names = Object.keys(manifest.frames);
  for (const [anim, spec] of Object.entries(meta.animations ?? {})) {
    const patterns = Array.isArray(spec.frames) ? spec.frames : [spec.frames];
    const frames = patterns.flatMap((p) => names.filter((n) => glob(p).test(n)));
    if (!frames.length) throw new Error(`Animation ${anim}: no frames match ${patterns.join(", ")}`);
    const out: AtlasAnimation = { frames, fps: spec.fps, loop: spec.loop ?? true };
    if (spec.events) out.events = spec.events;
    manifest.animations[anim] = out;
  }

  const problems = validateManifest(manifest);
  if (problems.length) throw new Error(`Invalid atlas ${name}:\n  ${problems.join("\n  ")}`);
  writeFileSync(join(a.out, `${name}.json`), JSON.stringify(manifest, null, 1) + "\n");
  return manifest;
}

/** The `ktx` tool: $KTX, KTX-Software in ~/.local/ktx, or on the PATH. */
export function ktxTool(): string {
  if (process.env.KTX) return process.env.KTX;
  const local = join(homedir(), ".local/ktx/bin/ktx");
  return existsSync(local) ? local : "ktx";
}

/**
 * Encode one page as KTX2. Colour (beauty, emission) is premultiplied first,
 * then ETC1S in sRGB: small, and PixiJS blends premultiplied. Data (normal,
 * mask) stays straight and linear in UASTC with Zstandard, which keeps
 * normals smooth. Mipmaps for the lower quality tiers.
 */
async function encodeKtx2(img: Sharp, pass: Pass, out: string, lossy = false): Promise<number> {
  const isData = pass === "normal" || pass === "mask";
  const tmp = `${out}.tmp.png`;
  if (isData) await img.png().toFile(tmp);
  else {
    const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      data[i] = Math.round(data[i] * a);
      data[i + 1] = Math.round(data[i + 1] * a);
      data[i + 2] = Math.round(data[i + 2] * a);
    }
    await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toFile(tmp);
  }
  const args = lossy
    ? ["--format", "R8G8B8A8_UNORM", "--assign-tf", "linear", "--encode", "basis-lz", "--clevel", "2", "--qlevel", "255"]
    : isData
      ? ["--format", "R8G8B8A8_UNORM", "--assign-tf", "linear", "--encode", "uastc", "--uastc-quality", "2", "--zstd", "18"]
      : ["--format", "R8G8B8A8_SRGB", "--encode", "basis-lz", "--clevel", "2", "--qlevel", "160"];
  try {
    execFileSync(ktxTool(), ["create", ...args, "--generate-mipmap", tmp, out], { stdio: ["ignore", "ignore", "pipe"] });
  } catch (e) {
    const err = e as { code?: string; stderr?: Buffer };
    if (err.code === "ENOENT") throw new Error("KTX-Software's `ktx` tool not found: install it to ~/.local/ktx or set $KTX");
    throw new Error(`ktx create failed for ${out}: ${err.stderr?.toString().trim()}`);
  } finally {
    rmSync(tmp, { force: true });
  }
  return statSync(out).size;
}

async function readSources(dir: string): Promise<Source[]> {
  const files = walk(dir).filter((f) => f.endsWith(".png"));
  const byName = new Map<string, Partial<Record<Pass, string>>>();
  for (const f of files) {
    const rel = relative(dir, f).replace(/\\/g, "/").replace(/\.png$/, "");
    const pass = (PASSES.find((p) => p !== "beauty" && rel.endsWith(PASS_SUFFIX[p])) ?? "beauty") as Pass;
    const frame = pass === "beauty" ? rel : rel.slice(0, -PASS_SUFFIX[pass].length);
    byName.set(frame, { ...byName.get(frame), [pass]: f });
  }
  const names = [...byName.keys()].sort((x, y) => x.localeCompare(y, "en", { numeric: true }));
  return Promise.all(
    names.map(async (name) => {
      const files = byName.get(name)!;
      if (!files.beauty) throw new Error(`${name}: passes without a beauty render`);
      const { data, info } = await sharp(files.beauty).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const box = alphaBox(data, info.width, info.height);
      return { name, files, sw: info.width, sh: info.height, ...box };
    }),
  );
}

/** A frame's mask pass, trimmed like the others and made exact with snapMask. */
async function maskLayer(s: Source): Promise<Buffer> {
  const box = { left: s.tx, top: s.ty, width: s.tw, height: s.th };
  const [m, b] = await Promise.all(
    [s.files.mask!, s.files.beauty!].map((f) => sharp(f).ensureAlpha().extract(box).raw().toBuffer()),
  );
  return sharp(snapMask(m, b, s.tw, s.th), { raw: { width: s.tw, height: s.th, channels: 4 } }).png().toBuffer();
}

/**
 * A mask pass made exact: each channel is a flag (0 or 255), over exactly the
 * beauty pass's coverage (opaque where the beauty has any alpha, clear
 * elsewhere), so the game can test it at one half. Pixels the beauty covers
 * but the mask render missed (antialiased edges) take the flags of the
 * nearest pixel it has.
 */
export function snapMask(mask: Uint8Array, beauty: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const known = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (mask[i * 4 + 3] < 128 || beauty[i * 4 + 3] === 0) continue;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = mask[i * 4 + c] >= 128 ? 255 : 0; // straight alpha
    known[i] = 1;
  }
  // Grow the known flags outward, a ring at a time, into what the beauty covers.
  for (let ring = 0, grew = true; grew && ring < 8; ring++) {
    grew = false;
    const next = known.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (known[i] || beauty[i * 4 + 3] === 0) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || !known[ny * w + nx]) continue;
          out.copyWithin(i * 4, (ny * w + nx) * 4, (ny * w + nx) * 4 + 3);
          next[i] = 1;
          grew = true;
          break;
        }
      }
    }
    known.set(next);
  }
  for (let i = 0; i < w * h; i++) {
    if (beauty[i * 4 + 3] > 0) out[i * 4 + 3] = 255;
    else out.fill(0, i * 4, i * 4 + 4);
  }
  return out;
}

/** Smallest box holding every pixel with alpha > 0 (1×1 for an empty frame). */
export function alphaBox(rgba: Uint8Array, w: number, h: number): { tx: number; ty: number; tw: number; th: number } {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { tx: 0, ty: 0, tw: 1, th: 1 };
  return { tx: x0, ty: y0, tw: x1 - x0 + 1, th: y1 - y0 + 1 };
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function glob(pattern: string): RegExp {
  return new RegExp(`^${pattern.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
}

function lastMatch<T>(table: Record<string, T> | undefined, name: string): T | undefined {
  let found: T | undefined;
  for (const [pattern, v] of Object.entries(table ?? {})) if (glob(pattern).test(name)) found = v;
  return found;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const flag = (k: string) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const [input, out] = argv.filter((x, i) => !x.startsWith("--") && !argv[i - 1]?.match(/^--(name|max|padding)$/));
  if (!input || !out) {
    console.error("Usage: node tools/pack/pack.ts <renders dir> <out dir> [--name set] [--max 2048] [--padding 2] [--pot] [--no-webp] [--png] [--ktx2]");
    process.exit(1);
  }
  const m = await pack({
    input, out, name: flag("name"),
    maxSize: flag("max") ? Number(flag("max")) : undefined,
    padding: flag("padding") ? Number(flag("padding")) : undefined,
    pot: argv.includes("--pot"), webp: !argv.includes("--no-webp"), png: argv.includes("--png"), ktx2: argv.includes("--ktx2"),
    lossyNormals: argv.includes("--lossy-normals"),
  });
  const sum = (k: "png" | "webp" | "ktx2") => m.pages.flatMap((p) => Object.values(p.files)).reduce((s, f) => s + (f?.bytes[k] ?? 0), 0);
  const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
  console.log(
    `${m.name}: ${Object.keys(m.frames).length} frames, ${m.pages.length} page(s) × ${m.passes.join("/")}; ` +
      `PNG ${kb(sum("png"))}, WebP ${kb(sum("webp"))}${sum("ktx2") ? `, KTX2 ${kb(sum("ktx2"))}` : ""}`,
  );
}

/**
 * Point one pass of a packed atlas at another atlas's pages instead of its
 * own, and delete its own: for sets that differ only in colour, such as the
 * horse coats, whose normal maps (pure geometry) would be the same files.
 * The two atlases must have the same frames on the same pages, which is
 * checked. The pages are named `../<from>/<file>`, which the game and the
 * budget check resolve, so a duel with two coats downloads one normal map.
 */
export function sharePass(outDir: string, name: string, pass: Pass, from: string): void {
  const own = JSON.parse(readFileSync(join(outDir, `${name}.json`), "utf8")) as AtlasManifest;
  const src = JSON.parse(readFileSync(join(outDir, "..", from, `${from}.json`), "utf8")) as AtlasManifest;
  const same =
    JSON.stringify(own.frames) === JSON.stringify(src.frames) &&
    own.pages.length === src.pages.length &&
    own.pages.every((p, i) => p.w === src.pages[i].w && p.h === src.pages[i].h);
  if (!same) throw new Error(`${name} cannot share ${from}'s ${pass} pages: their frames differ`);
  if (!src.passes.includes(pass)) throw new Error(`${from} has no ${pass} pass`);
  for (const [i, page] of own.pages.entries()) {
    const theirs = src.pages[i].files[pass]!;
    for (const kind of ["png", "webp", "ktx2"] as const) {
      const f = page.files[pass]?.[kind];
      if (f) rmSync(join(outDir, f), { force: true });
    }
    const files: PageFiles = { bytes: { ...theirs.bytes } };
    for (const kind of ["png", "webp", "ktx2"] as const) if (theirs[kind]) files[kind] = `../${from}/${theirs[kind]}`;
    page.files[pass] = files;
  }
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify(own, null, 1) + "\n");
}
