import { Assets, ImageSource, Rectangle, Texture, setKTXTranscoderPath, type TextureSource } from "pixi.js";
import "pixi.js/ktx2";
import { frameGeometry } from "@/game/assets/frames";
import type { AtlasManifest, Pass } from "@/game/assets/manifest";
import { validateManifest } from "@/game/assets/validate";
import { asset } from "@/game/engine/assets";
import type { AssetLoader } from "@/game/engine/loader";

/** A loaded sprite atlas: one texture per frame and pass. */
export interface Atlas {
  readonly manifest: AtlasManifest;
  frame(name: string, pass?: Pass): Texture;
  animation(name: string, pass?: Pass): Texture[];
  destroy(): void;
}

/**
 * Page format: KTX2 (Basis Universal, transcoded to the GPU's compressed
 * format, ~4–6× less GPU memory) when the atlas has it, else WebP, else PNG.
 */
export type PageFormat = "ktx2" | "webp" | "png";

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
 * Load an atlas: manifest first (validated), then every page of every pass
 * through the shared asset loader, so the loading spinner sees real bytes.
 */
export async function loadAtlas(
  manifestUrl: string,
  loader: AssetLoader,
  format: PageFormat = "ktx2",
  onProgress?: (fraction: number) => void,
): Promise<Atlas> {
  const manifest = JSON.parse(new TextDecoder().decode(await loader.fetch(manifestUrl))) as AtlasManifest;
  const problems = validateManifest(manifest);
  if (problems.length) throw new Error(`Bad atlas ${manifestUrl}: ${problems.slice(0, 3).join("; ")}`);
  const base = manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1);

  const items = manifest.pages.flatMap((page, i) =>
    manifest.passes.map((pass) => {
      const f = page.files[pass]!;
      const kind: PageFormat = format === "ktx2" && f.ktx2 ? "ktx2" : format !== "png" && f.webp ? "webp" : "png";
      return { page: i, pass, kind, path: base + f[kind]!, bytes: f.bytes[kind] };
    }),
  );
  await loader.loadAll(items, (p) => onProgress?.(p.total ? p.loaded / p.total : 0));

  const sources = new Map<string, TextureSource>();
  const blobs: string[] = [];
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
      // KTX2 sources belong to PixiJS's Assets: unload those, destroy the rest.
      for (const s of sources.values()) if (!s.label?.endsWith(".ktx2")) s.destroy();
      for (const url of blobs) {
        void Assets.unload(url).finally(() => URL.revokeObjectURL(url));
      }
      cache.clear();
      sources.clear();
    },
  };
}
