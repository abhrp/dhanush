/**
 * Sprite packer: render passes in, atlas pages and a manifest out.
 *
 *   node tools/pack/pack.ts <renders dir> <out dir> [--name set] [--max 2048] [--padding 2] [--pot]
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
 * MaxRects, and written as PNG pages plus a WebP fallback.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { basename, join, relative } from "node:path";
import sharp from "sharp";
import { packRects } from "../../src/game/assets/maxrects.ts";
import {
  MANIFEST_VERSION,
  PASSES,
  PASS_SUFFIX,
  type AtlasAnimation,
  type AtlasFrame,
  type AtlasManifest,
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
            : [sharp(s.files[pass]!).extract({ left: s.tx, top: s.ty, width: s.tw, height: s.th }).png().toBuffer()
                .then((input) => ({ input, left: placed[i].x, top: placed[i].y }))],
        ),
      );
      const base = `${name}-${pi}${PASS_SUFFIX[pass]}`;
      const img = sharp({ create: { width: page.w, height: page.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite(layers);
      const png = await img.clone().png({ compressionLevel: 9, palette: false }).toBuffer();
      writeFileSync(join(a.out, `${base}.png`), png);
      const files = { png: `${base}.png`, bytes: { png: png.length } } as AtlasManifest["pages"][number]["files"][Pass] & object;
      if (a.webp !== false) {
        // Data passes (normals, masks) must stay exact: lossless WebP for them.
        const webp = await img.clone().webp(pass === "beauty" || pass === "emission" ? { quality: 90, alphaQuality: 100 } : { lossless: true }).toBuffer();
        writeFileSync(join(a.out, `${base}.webp`), webp);
        files.webp = `${base}.webp`;
        files.bytes.webp = webp.length;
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
    console.error("Usage: node tools/pack/pack.ts <renders dir> <out dir> [--name set] [--max 2048] [--padding 2] [--pot] [--no-webp]");
    process.exit(1);
  }
  const m = await pack({
    input, out, name: flag("name"),
    maxSize: flag("max") ? Number(flag("max")) : undefined,
    padding: flag("padding") ? Number(flag("padding")) : undefined,
    pot: argv.includes("--pot"), webp: !argv.includes("--no-webp"),
  });
  const bytes = m.pages.flatMap((p) => Object.values(p.files)).reduce((s, f) => s + (f?.bytes.png ?? 0), 0);
  console.log(`${m.name}: ${Object.keys(m.frames).length} frames, ${m.pages.length} page(s) × ${m.passes.join("/")}, ${(bytes / 1024).toFixed(0)} KB PNG`);
}
