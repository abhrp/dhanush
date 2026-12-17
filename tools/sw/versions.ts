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
import { join, relative } from "node:path";

export const VERSIONED_DIRS = ["atlases", "music", "voice", "sfx", "transcoders"];
const OUT = "src/game/data/asset-versions.json";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function versions(root = "public"): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of VERSIONED_DIRS) {
    for (const file of walk(join(root, d)).sort()) {
      if (/(^|\/)\.|\.txt$/.test(file)) continue;
      out[`/${relative(root, file).replace(/\\/g, "/")}`] = createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 10);
    }
  }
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
