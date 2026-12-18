import { Assets, ImageSource, Rectangle, Texture, setKTXTranscoderPath, type TextureSource } from "pixi.js";
import "pixi.js/ktx2";
import { frameGeometry } from "@/game/assets/frames";
import type { AtlasManifest, Pass } from "@/game/assets/manifest";
import { DRAWN_PASSES, fetchManifest, pageFiles, type PageFormat } from "@/game/assets/pages";
import { asset } from "@/game/engine/assets";
import type { AssetLoader } from "@/game/engine/loader";

/** A loaded sprite atlas: one texture per frame and pass. */
export interface Atlas {
  readonly manifest: AtlasManifest;
  frame(name: string, pass?: Pass): Texture;
  animation(name: string, pass?: Pass): Texture[];
  /** Whether a pass's pages are loaded. */
  has(pass: Pass): boolean;
  /** Load another pass (e.g. the normal maps, after the duel has begun); resolves at once if loaded or not in the atlas. */
  loadPass(pass: Pass): Promise<void>;
  destroy(): void;
}

/** Each frame texture's atlas and name, to find its twin in another pass. */
const ORIGIN = new WeakMap<Texture, { atlas: Atlas; name: string }>();

/** A frame's texture in another pass (its normal map), if that pass is loaded; null for textures not from an atlas. */
export function twin(texture: Texture, pass: Pass): Texture | null {
  const o = ORIGIN.get(texture);
  return o && o.atlas.has(pass) ? o.atlas.frame(o.name, pass) : null;
}

export type { PageFormat };

let transcoderSet = false;

/** Serve the KTX2 transcoder ourselves (copied into public/ at build), not from a CDN. */
function useLocalTranscoder(): void {
  if (transcoderSet) return;
  transcoderSet = true;
  // Absolute URLs: PixiJS's worker runs from a blob: URL, where relative paths don't resolve.
  setKTXTranscoderPath({
    jsUrl: new URL(asset("/transcoders/ktx/libktx.js"), location.href).href,
    wasmUrl: new URL(asset("/transcoders/ktx/libktx.wasm"), location.href).href,
  });
}

/**
 * Load an atlas: manifest first (validated), then the pages of `passes`
 * (by default those the game draws) through the shared asset loader, so the
 * loading spinner sees real bytes.
 */
export async function loadAtlas(
  manifestUrl: string,
  loader: AssetLoader,
  format: PageFormat | "auto" = "auto",
  onProgress?: (fraction: number) => void,
  passes: readonly Pass[] = DRAWN_PASSES,
): Promise<Atlas> {
  const manifest = await fetchManifest(manifestUrl, loader);
  const sources = new Map<string, TextureSource>();
  const blobs: string[] = [];
  const loaded = new Set<Pass>();
  const pending = new Map<Pass, Promise<void>>();

  const loadPages = async (wanted: readonly Pass[], onBytes?: (fraction: number) => void): Promise<void> => {
    const items = pageFiles(manifest, manifestUrl, format, wanted);
    await loader.loadAll(items, (p) => onBytes?.(p.total ? p.loaded / p.total : 0));
    await Promise.all(
      items.map(async (it) => {
        const data = await loader.fetch(it.path, it.bytes);
        // Normal and mask pages hold data, not colour: no premultiplying or colour conversion.
        const isData = it.pass === "normal" || it.pass === "mask";
        if (it.kind === "ktx2") {
          // Already downloaded (with progress): hand the bytes to PixiJS's KTX2 worker as a blob.
          useLocalTranscoder();
          const url = URL.createObjectURL(new Blob([data], { type: "image/ktx2" }));
          blobs.push(url);
          const texture = await Assets.load<Texture>({ src: url, parser: "loadKTX2" });
          // The packer premultiplies colour pages before encoding; data pages stay straight.
          texture.source.alphaMode = isData ? "no-premultiply-alpha" : "premultiplied-alpha";
          texture.source.label = it.path;
          sources.set(`${it.page}:${it.pass}`, texture.source);
          return;
        }
        const bitmap = await createImageBitmap(new Blob([data]), {
          premultiplyAlpha: isData ? "none" : "default",
          colorSpaceConversion: isData ? "none" : "default",
        });
        sources.set(`${it.page}:${it.pass}`, new ImageSource({
          resource: bitmap,
          alphaMode: isData ? "no-premultiply-alpha" : "premultiply-alpha-on-upload",
          // Drawn smaller than rendered (Low, the far horses, small screens): without mipmaps edges alias.
          autoGenerateMipmaps: true,
          label: it.path,
        }));
      }),
    );
    for (const p of wanted) if (manifest.passes.includes(p)) loaded.add(p);
  };
  await loadPages(passes, onProgress);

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
    ORIGIN.set(t, { atlas, name });
    return t;
  };

  let destroyed = false;
  const release = () => {
    for (const t of cache.values()) t.destroy(false);
    // KTX2 sources belong to PixiJS's Assets: unload those, destroy the rest.
    for (const s of sources.values()) if (!s.label?.endsWith(".ktx2")) s.destroy();
    for (const url of blobs) {
      void Assets.unload(url).finally(() => URL.revokeObjectURL(url));
    }
    blobs.length = 0;
    cache.clear();
    sources.clear();
  };
  const atlas: Atlas = {
    manifest,
    frame,
    has: (pass) => loaded.has(pass),
    loadPass(pass) {
      if (loaded.has(pass) || !manifest.passes.includes(pass) || destroyed) return Promise.resolve();
      let p = pending.get(pass);
      if (!p) {
        // Destroyed while loading: free what arrived.
        p = loadPages([pass]).finally(() => {
          pending.delete(pass);
          if (destroyed) release();
        });
        pending.set(pass, p);
      }
      return p;
    },
    animation: (name, pass = "beauty") => {
      const a = manifest.animations[name];
      if (!a) throw new Error(`${manifest.name}: no animation ${name}`);
      return a.frames.map((f) => frame(f, pass));
    },
    destroy() {
      destroyed = true;
      release();
    },
  };
  return atlas;
}
