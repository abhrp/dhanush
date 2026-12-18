#!/usr/bin/env node
/**
 * Writes public/THIRD_PARTY_NOTICES.txt: the licence of every package in the
 * production dependency tree (the code shipped to the browser comes from
 * these; a few only run at build time, listed anyway to be safe), plus the
 * KTX2 transcoder copied from PixiJS (libktx, from Khronos's KTX-Software,
 * Apache-2.0). Runs before dev and build; the output is gitignored, so it
 * always matches the installed versions.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join("public", "THIRD_PARTY_NOTICES.txt");
const RULE = "-".repeat(78);

const dirs = execFileSync("npm", ["ls", "--omit=dev", "--all", "--parseable"], { encoding: "utf8" })
  .trim()
  .split("\n")
  .slice(1); // the first line is the project itself

const seen = new Map();
for (const dir of dirs) {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const id = `${pkg.name}@${pkg.version}`;
  if (seen.has(id)) continue;
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  const licence = typeof pkg.license === "string" ? pkg.license : (pkg.licenses ?? []).map((l) => l.type).join(" OR ") || "see package";
  seen.set(id, { id, licence, text: file ? readFileSync(join(dir, file), "utf8").trim() : null });
}

const sections = [...seen.values()]
  .sort((a, b) => a.id.localeCompare(b.id))
  .map(({ id, licence, text }) => `${id} (${licence})\n\n${text ?? `Licensed under ${licence}; the package ships no licence file.`}`);

// The transcoder: libktx from KTX-Software, under Apache-2.0 (its full text
// comes with @swc/helpers, also Apache-2.0, above).
const apache = [...seen.values()].find((p) => p.licence === "Apache-2.0" && p.text?.includes("Apache License"));
sections.push(
  "libktx (transcoders/ktx/libktx.js, libktx.wasm), from KTX-Software, as shipped by pixi.js (Apache-2.0)\n\n" +
    "Copyright The Khronos Group Inc. Licensed under the Apache License, Version 2.0" +
    (apache ? ` (the full text is reproduced above, with ${apache.id}).` : ": https://www.apache.org/licenses/LICENSE-2.0"),
);

const head =
  "Third-party software in Dhanush\n\n" +
  "Dhanush includes the open-source software below, each under its own licence.\n" +
  "Dhanush's own code and assets are covered by its LICENSE; third-party art and\n" +
  "audio are credited in CREDITS.md.";
if (!existsSync("public")) throw new Error("run from the project root");
writeFileSync(OUT, `${head}\n\n${RULE}\n\n${sections.join(`\n\n${RULE}\n\n`)}\n`);
console.log(`notices: ${seen.size} packages + libktx → ${OUT}`);
