import type { NextConfig } from "next";

/**
 * GitHub Pages serves project sites from https://<user>.github.io/<repo>/,
 * so every asset URL needs the repo name as a prefix. The deploy workflow
 * sets BASE_PATH from actions/configure-pages (it is empty for user sites
 * and custom domains). Locally it defaults to "" so `npm run dev` works at /.
 */
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  // Emit a fully static site into ./out — no Node server needed at runtime.
  output: "export",
  basePath,
  // /about -> /about/index.html, which GitHub Pages resolves without rewrites.
  trailingSlash: true,
  // The default image optimizer needs a server; serve images as-is instead.
  images: { unoptimized: true },
  // Expose the prefix to client code for assets loaded outside next/link
  // (images, audio, JSON fetched by the game). See src/game/engine/assets.ts.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // cacheComponents / partialPrefetching are not supported with output: "export".
};

export default nextConfig;
