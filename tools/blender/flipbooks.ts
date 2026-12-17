/**
 * The astras' flipbooks, in one command: Mantaflow fire, smoke, dust and
 * mist sims (tools/blender/flipbooks.py), baked and rendered frame by frame,
 * then packed (KTX2 when KTX-Software is installed) → public/atlases/fx-astra/.
 * About 4 minutes for all of them.
 *
 *   npm run art:flipbooks [-- --only fireball] [--samples 32]
 *
 * With --only, the other sims' renders are kept from the last run.
 */
import { rmSync } from "node:fs";
import { join } from "node:path";
import { pack } from "../pack/pack.ts";
import { blender, hasKtx } from "./blender.ts";

const name = "fx-astra";
const work = join(".art", name);
const renders = join(work, "renders");
const out = join("public", "atlases", name);
const rest = process.argv.slice(2);

const t0 = Date.now();
if (!rest.includes("--only")) rmSync(work, { recursive: true, force: true });
console.log("1/2 simulating and rendering…");
blender(["-b", "--factory-startup", "-P", "tools/blender/flipbooks.py", "--", renders, ...rest]);
rmSync(join(renders, "cache"), { recursive: true, force: true });
rmSync("waveletNoiseTile.bin", { force: true }); // Mantaflow's noise tile, written to the working directory
const ktx = hasKtx();
console.log(`2/2 packing${ktx ? " (with KTX2)" : ""}…`);
rmSync(out, { recursive: true, force: true });
const m = await pack({ input: renders, out, name, ktx2: ktx });
console.log(
  `done in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${Object.keys(m.frames).length} frames, ` +
    `${m.pages.map((p) => `${p.w}×${p.h}`).join(", ")} → ${out}/${name}.json`,
);
