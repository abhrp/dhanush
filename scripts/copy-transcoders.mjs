#!/usr/bin/env node
/**
 * Copies PixiJS's KTX2 transcoder (libktx, WebAssembly) into public/ so the
 * game serves it itself instead of fetching it from a CDN. Runs before dev
 * and build; the copy is gitignored. Loaded only when an atlas has KTX2 pages.
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pixi = dirname(require.resolve("pixi.js")).replace(/[/\\]lib$/, "");
const out = join("public", "transcoders", "ktx");
mkdirSync(out, { recursive: true });
for (const f of ["libktx.js", "libktx.wasm"]) copyFileSync(join(pixi, "transcoders", "ktx", f), join(out, f));
