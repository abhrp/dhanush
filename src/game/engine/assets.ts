/**
 * Prefix a path in /public with the site's base path.
 *
 * next/link and next/image handle basePath automatically, but anything the
 * game loads by URL (new Image(), new Audio(), fetch) does not. Always go
 * through this helper so the game works both locally (/) and on GitHub
 * Pages (/<repo>/).
 *
 *   loadImage(asset("/sprites/player.png"))
 *
 * The AssetLoader (and everything built on it: atlases, music, samples,
 * narration) adds the base path itself: give it site paths ("/atlases/…"),
 * never asset() output.
 */
export function asset(path: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  // Already prefixed: leave it (a doubled base path 404s on GitHub Pages).
  if (base && (path === base || path.startsWith(`${base}/`))) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}
