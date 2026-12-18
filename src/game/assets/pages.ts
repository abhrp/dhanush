import type { AssetLoader, LoadItem } from "../engine/loader";
import type { AtlasManifest, Pass } from "./manifest";
import { validateManifest } from "./validate.ts";

/**
 * Page format: KTX2 (Basis Universal, transcoded to the GPU's compressed
 * format, ~4–6× less GPU memory) when the atlas has it, else WebP, else PNG.
 * "auto" picks per pass and device (formatFor).
 */
export type PageFormat = "ktx2" | "webp" | "png";

/** Colour passes (vs data passes such as normal maps). */
const COLOUR: ReadonlySet<Pass> = new Set<Pass>(["beauty", "emission"]);

/**
 * Where colour pages come from. Colour KTX2 is ETC1S: small, but blocky, with
 * ragged alpha edges, which show now the stage draws at the screen's full
 * resolution. The colour WebP is about the same download and decodes clean,
 * but sits on the GPU uncompressed (about 4× the memory): fine on a desktop
 * or laptop, too much for a phone or tablet, which keep KTX2. Normal maps are
 * UASTC (clean) and stay KTX2 everywhere.
 */
export function colourFormat(): PageFormat {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "ktx2";
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return !touch && (memory === undefined || memory >= 4) ? "webp" : "ktx2";
}

/**
 * The format to fetch a pass in: `format`, or for "auto" the device's choice
 * for colour and KTX2 for normal maps. Masks (flat flags) follow the colour
 * choice: as lossless WebP they are about a seventh of their KTX2 size, and a
 * phone keeps KTX2 for its GPU memory.
 */
export function formatFor(pass: Pass, format: PageFormat | "auto", colour: PageFormat = colourFormat()): PageFormat {
  if (format !== "auto") return format;
  return COLOUR.has(pass) || pass === "mask" ? colour : "ktx2";
}

export interface PageFile {
  page: number;
  pass: Pass;
  kind: PageFormat;
  path: string;
  bytes?: number;
}

/**
 * The passes the game draws today: beauty only. Normal maps are packed for
 * live lighting (G4) but not downloaded until something uses them.
 */
export const DRAWN_PASSES: readonly Pass[] = ["beauty"];

/**
 * A page file's path: relative to its manifest's folder, and possibly in a
 * sibling atlas's (`../horse-white/…`, a shared pass), resolved so that the
 * same file always has the same path (and is fetched and cached once).
 */
export function resolvePath(base: string, file: string): string {
  const out: string[] = [];
  for (const part of (base + file).split("/")) {
    if (part === "..") out.pop();
    else if (part !== ".") out.push(part);
  }
  return out.join("/");
}

/** The files to download for an atlas's `passes`, in the preferred format where the atlas has it. */
export function pageFiles(
  manifest: AtlasManifest,
  manifestUrl: string,
  format: PageFormat | "auto" = "auto",
  passes: readonly Pass[] = DRAWN_PASSES,
  colour: PageFormat = colourFormat(),
): PageFile[] {
  const base = manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1);
  return manifest.pages.flatMap((page, i) =>
    manifest.passes.filter((p) => passes.includes(p)).map((pass) => {
      const f = page.files[pass]!;
      const want = formatFor(pass, format, colour);
      const kind: PageFormat = want === "ktx2" && f.ktx2 ? "ktx2" : (want !== "png" || !f.png) && f.webp ? "webp" : "png";
      return { page: i, pass, kind, path: resolvePath(base, f[kind]!), bytes: f.bytes[kind] ?? 0 };
    }),
  );
}

/** Fetch an atlas's manifest through the shared loader (cached) and validate it. */
export async function fetchManifest(manifestUrl: string, loader: AssetLoader): Promise<AtlasManifest> {
  const manifest = JSON.parse(new TextDecoder().decode(await loader.fetch(manifestUrl))) as AtlasManifest;
  const problems = validateManifest(manifest);
  if (problems.length) throw new Error(`Bad atlas ${manifestUrl}: ${problems.slice(0, 3).join("; ")}`);
  return manifest;
}

/**
 * What must download before a duel with these atlases can start: the page
 * files (the manifests are fetched here, they are small). Once loaded, the
 * renderer builds its textures from the loader's cache.
 */
export async function atlasLoadItems(manifestUrls: readonly string[], loader: AssetLoader): Promise<LoadItem[]> {
  const manifests = await Promise.all(manifestUrls.map((u) => fetchManifest(u, loader)));
  return manifests.flatMap((m, i) => pageFiles(m, manifestUrls[i]).map(({ path, bytes }) => ({ path, bytes })));
}
