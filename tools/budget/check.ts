/**
 * Size budgets for the built site (./out): first-load JS, total size,
 * largest file, and every atlas under atlases/. Exits 1 if any is broken.
 *
 *   npm run build && npm run budgets
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { checkBudgets, type SiteFile } from "../../src/game/assets/budgets.ts";
import { lateAtlases, sceneAtlases, sceneOf } from "../../src/game/data/art.ts";
import { JOURNEYS } from "../../src/game/data/duels.ts";
import { LATE_SAMPLES, SAMPLE_FILES, type SampleName } from "../../src/game/duel/samplefiles.ts";

const OUT = process.argv[2] ?? "out";
if (!existsSync(join(OUT, "index.html"))) {
  console.error(`No build in ${OUT}: run \`npm run build\` first.`);
  process.exit(1);
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files: SiteFile[] = walk(OUT).map((p) => ({ path: relative(OUT, p).replace(/\\/g, "/"), bytes: statSync(p).size }));

// Scripts the entry page loads up front (any base path prefix stripped).
const html = readFileSync(join(OUT, "index.html"), "utf8");
const scripts = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => m[1]))];
const firstLoadJs = scripts.map((src) => {
  const path = src.slice(src.indexOf("/_next/") + 1);
  return { path, gzip: gzipSync(readFileSync(join(OUT, path)), { level: 9 }).length };
});

const atlases = files
  .filter((f) => f.path.startsWith("atlases/") && f.path.endsWith(".json"))
  .map((f) => ({ path: f.path, manifest: JSON.parse(readFileSync(join(OUT, f.path), "utf8")) as unknown }));

// Begin waits for the first rendered-art duel's atlases and the recorded sounds it preloads
// (the music streams; the astras' recordings are fetched after it begins).
const firstArtDuel = Object.values(JOURNEYS).flat().find((d) => sceneOf(d, true).art);
const waitedSounds = new Set(
  (Object.entries(SAMPLE_FILES) as [SampleName, string][]).filter(([n]) => !LATE_SAMPLES.has(n)).map(([, p]) => p.slice(1)),
);
const beginWait = firstArtDuel && {
  atlases: sceneAtlases(sceneOf(firstArtDuel, true)),
  files: files.filter((f) => waitedSounds.has(f.path)).map((f) => f.path),
};

const duels = Object.entries(JOURNEYS).flatMap(([hero, list]) =>
  list.map((d) => ({ name: `${hero} ${d.slot}: vs ${d.opponent}`, atlases: [...sceneAtlases(sceneOf(d, true)), ...lateAtlases(sceneOf(d, true))] })),
);
const report = checkBudgets(files, firstLoadJs, atlases, beginWait, duels);
console.log(report.lines.join("\n"));
if (report.failures.length) {
  console.error(`\nBudget broken:\n  ${report.failures.join("\n  ")}`);
  process.exit(1);
}
