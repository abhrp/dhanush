/**
 * Build, render and pack one set of sprite parts, in one command:
 * the builder script → .blend → tools/blender/render_parts.py (every
 * "part.*" collection, beauty + normal) → pack (KTX2 when KTX-Software is
 * installed) → public/atlases/<name>/.
 *
 *   npm run art -- ratha [--samples 96] [--only wheel]
 */
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pack, sharePass } from "../pack/pack.ts";
import { blender, hasKtx } from "./blender.ts";
import { ensureSources, type SourceName } from "./sources.ts";
import { charioteerLooks, lookOf, VARIATIONS } from "./looks.ts";
import type { ArcherId } from "../../src/game/data/archers.ts";

/** `normalsOf`: use that set's normal pages (same geometry, other colours; see sharePass). */
/** `briefNormals`: smaller normal maps, for art seen only briefly (see PackArgs). */
const SETS: Record<string, { script: string; sources?: SourceName[]; args?: string[]; normalsOf?: string; briefNormals?: boolean }> = {
  ratha: { script: "tools/blender/ratha.py" },
  "horse-white": { script: "tools/blender/horse.py", sources: ["riggedHorse.blend"], args: ["--coat", "white"] },
  // The other coats share the white team's normal maps.
  ...Object.fromEntries(
    ["bay", "chestnut", "grey", "black", "dun"].map((coat) => [
      `horse-${coat}`,
      { script: "tools/blender/horse.py", sources: ["riggedHorse.blend"] as SourceName[], args: ["--coat", coat], normalsOf: "horse-white" },
    ]),
  ),
  // Every archer, his look from looks.ts.
  ...Object.fromEntries(
    (Object.keys(VARIATIONS) as ArcherId[]).map((id) => [
      `archer-${id}`,
      { script: "tools/blender/archer.py", args: ["--who", id, "--look", JSON.stringify(lookOf(id))] },
    ]),
  ),
  // Each archer's death (I7), in its own atlas: fetched after the duel begins.
  ...Object.fromEntries(
    (Object.keys(VARIATIONS) as ArcherId[]).map((id) => [
      `archer-${id}-fall`,
      { script: "tools/blender/archer.py", args: ["--who", id, "--look", JSON.stringify(lookOf(id)), "--fall"], briefNormals: true },
    ]),
  ),
  "sarathi-krishna": { script: "tools/blender/sarathi.py", args: ["--who", "krishna"] },
  // Every other charioteer, his look from looks.ts.
  ...Object.fromEntries(
    Object.entries(charioteerLooks()).map(([name, look]) => [name, { script: "tools/blender/sarathi.py", args: ["--who", "sarathi", "--look", JSON.stringify(look)] }]),
  ),
  fx: { script: "tools/blender/fx.py" },
};

const [name = "", ...rest] = process.argv.slice(2);
const set = SETS[name];
if (!set) throw new Error(`No art set "${name}" (have: ${Object.keys(SETS).join(", ")})`);
const work = join(".art", name);
const out = join("public", "atlases", name);

const t0 = Date.now();
const src = set.sources ? await ensureSources(set.sources) : "";
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const blend = join(work, `${name}.blend`);
console.log("1/3 building…");
blender(["-b", "--factory-startup", "-P", set.script, "--", blend, ...(src ? [src] : []), ...(set.args ?? [])]);
console.log("2/3 rendering parts…");
blender(["-b", blend, "-P", "tools/blender/render_parts.py", "--", join(work, "renders"), ...rest]);
const ktx = hasKtx();
console.log(`3/3 packing${ktx ? " (with KTX2)" : ""}…`);
rmSync(out, { recursive: true, force: true });
const m = await pack({ input: join(work, "renders"), out, name, ktx2: ktx, briefNormals: set.briefNormals });
if (set.normalsOf) {
  // Pure geometry, the same for every coat: one set of files.
  sharePass(out, name, "normal", set.normalsOf);
  if (m.passes.includes("mask")) sharePass(out, name, "mask", set.normalsOf);
}
console.log(
  `done in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${Object.keys(m.frames).length} frames, ` +
    `${m.pages.map((p) => `${p.w}×${p.h}`).join(", ")} → ${out}/${name}.json`,
);
