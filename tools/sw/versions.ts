/**
 * Content versions for the game's files in public/: a short hash of each,
 * written to src/game/data/asset-versions.json. asset() adds it to the URL
 * (?v=…), so a changed file gets a new URL and the service worker
 * (public/sw.js), which keeps versioned files for good, can never serve a
 * stale copy. Runs before every build (npm run build); a test checks the
 * committed file is current.
 *
 *   node tools/sw/versions.ts [--check]
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";

export const VERSIONED_DIRS = ["atlases", "music", "voice", "sfx"];
/** The KTX2 transcoder is copied from pixi.js into public/ before dev and build (gitignored): hash it at its source. */
const TRANSCODERS = ["libktx.js", "libktx.wasm"];
const OUT = "src/game/data/asset-versions.json";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const hash = (file: string) => createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 10);

export function versions(root = "public"): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of VERSIONED_DIRS) {
    for (const file of walk(join(root, d)).sort()) {
      if (/(^|\/)\.|\.txt$/.test(file)) continue;
      out[`/${relative(root, file).replace(/\\/g, "/")}`] = hash(file);
    }
  }
  const pixi = dirname(createRequire(import.meta.url).resolve("pixi.js")).replace(/[/\\]lib$/, "");
  for (const f of TRANSCODERS) out[`/transcoders/ktx/${f}`] = hash(join(pixi, "transcoders", "ktx", f));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const json = `${JSON.stringify(versions(), null, 0).replace(/,"/g, ',\n"').replace(/^\{/, "{\n").replace(/\}$/, "\n}")}\n`;
  if (process.argv.includes("--check")) {
    if (readFileSync(OUT, "utf8") !== json) {
      console.error(`${OUT} is out of date: run node tools/sw/versions.ts`);
      process.exit(1);
    }
  } else writeFileSync(OUT, json);
  console.log(`${Object.keys(JSON.parse(json)).length} asset versions → ${OUT}`);
}
