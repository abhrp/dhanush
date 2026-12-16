import { ImageSource, Rectangle, Texture } from "pixi.js";
import { frameGeometry } from "@/game/assets/frames";
import type { AtlasManifest, Pass } from "@/game/assets/manifest";
import { validateManifest } from "@/game/assets/validate";
import type { AssetLoader } from "@/game/engine/loader";

/** A loaded sprite atlas: one texture per frame and pass. */
export interface Atlas {
  readonly manifest: AtlasManifest;
  frame(name: string, pass?: Pass): Texture;
  animation(name: string, pass?: Pass): Texture[];
  destroy(): void;
}

/** Page formats in order of preference (KTX2 joins when the transcoder is in). */
export type PageFormat = "webp" | "png";

/**
 * Load an atlas: manifest first (validated), then every page of every pass
 * through the shared asset loader, so the loading spinner sees real bytes.
 */
export async function loadAtlas(
  manifestUrl: string,
  loader: AssetLoader,
  format: PageFormat = "webp",
  onProgress?: (fraction: number) => void,
): Promise<Atlas> {
  const manifest = JSON.parse(new TextDecoder().decode(await loader.fetch(manifestUrl))) as AtlasManifest;
  const problems = validateManifest(manifest);
  if (problems.length) throw new Error(`Bad atlas ${manifestUrl}: ${problems.slice(0, 3).join("; ")}`);
  const base = manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1);

  const items = manifest.pages.flatMap((page, i) =>
    manifest.passes.map((pass) => {
      const f = page.files[pass]!;
      const file = format === "webp" && f.webp ? f.webp : f.png;
      const bytes = format === "webp" && f.webp ? f.bytes.webp : f.bytes.png;
      return { page: i, pass, path: base + file, bytes };
    }),
  );
  await loader.loadAll(items, (p) => onProgress?.(p.total ? p.loaded / p.total : 0));

  const sources = new Map<string, ImageSource>();
  await Promise.all(
    items.map(async (it) => {
      const data = await loader.fetch(it.path, it.bytes);
      // Normal and mask pages hold data, not colour: no premultiplying or colour conversion.
      const isData = it.pass === "normal" || it.pass === "mask";
      const bitmap = await createImageBitmap(new Blob([data]), {
        premultiplyAlpha: isData ? "none" : "default",
        colorSpaceConversion: isData ? "none" : "default",
      });
      sources.set(`${it.page}:${it.pass}`, new ImageSource({
        resource: bitmap,
        alphaMode: isData ? "no-premultiply-alpha" : "premultiply-alpha-on-upload",
        label: it.path,
      }));
    }),
  );

  const cache = new Map<string, Texture>();
  const frame = (name: string, pass: Pass = "beauty"): Texture => {
    const key = `${pass}:${name}`;
    let t = cache.get(key);
    if (t) return t;
    const f = manifest.frames[name];
    if (!f) throw new Error(`${manifest.name}: no frame ${name}`);
    const source = sources.get(`${f.page}:${pass}`);
    if (!source) throw new Error(`${manifest.name}: no ${pass} pass`);
    const g = frameGeometry(f);
    t = new Texture({
      source,
      frame: new Rectangle(g.frame.x, g.frame.y, g.frame.w, g.frame.h),
      orig: new Rectangle(g.orig.x, g.orig.y, g.orig.w, g.orig.h),
      trim: new Rectangle(g.trim.x, g.trim.y, g.trim.w, g.trim.h),
      defaultAnchor: g.anchor,
      label: `${manifest.name}/${name}`,
    });
    cache.set(key, t);
    return t;
  };

  return {
    manifest,
    frame,
    animation: (name, pass = "beauty") => {
      const a = manifest.animations[name];
      if (!a) throw new Error(`${manifest.name}: no animation ${name}`);
      return a.frames.map((f) => frame(f, pass));
    },
    destroy() {
      for (const t of cache.values()) t.destroy(false);
      for (const s of sources.values()) s.destroy();
      cache.clear();
      sources.clear();
    },
  };
}
