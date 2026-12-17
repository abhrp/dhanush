import type { AssetLoader, LoadItem } from "../engine/loader";
import type { AtlasManifest, Pass } from "./manifest";
import { validateManifest } from "./validate.ts";

/**
 * Page format: KTX2 (Basis Universal, transcoded to the GPU's compressed
 * format, ~4–6× less GPU memory) when the atlas has it, else WebP, else PNG.
 */
export type PageFormat = "ktx2" | "webp" | "png";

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
  format: PageFormat = "ktx2",
  passes: readonly Pass[] = DRAWN_PASSES,
): PageFile[] {
  const base = manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1);
  return manifest.pages.flatMap((page, i) =>
    manifest.passes.filter((p) => passes.includes(p)).map((pass) => {
      const f = page.files[pass]!;
      const kind: PageFormat = format === "ktx2" && f.ktx2 ? "ktx2" : (format !== "png" || !f.png) && f.webp ? "webp" : "png";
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
