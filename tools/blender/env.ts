/**
 * The duel's backdrop for one time of day, in one command: fetch the CC0
 * sources → render in Blender → pack (KTX2 when KTX-Software is installed)
 * → public/atlases/env-<time>/.
 *
 *   npm run art:env -- dusk [--samples 160]
 */
import { rmSync } from "node:fs";
import { join } from "node:path";
import { pack } from "../pack/pack.ts";
import { blender, hasKtx } from "./blender.ts";
import { ensureSources, type SourceName } from "./sources.ts";

const ENVS: Record<string, { script: string; sources: SourceName[] }> = {
  dusk: {
    script: "tools/blender/env_scene.py",
    sources: ["belfast_sunset_puresky_16k.hdr", "belfast_sunset_puresky_1k.hdr", "gravelly_sand_diff_4k.jpg", "gravelly_sand_nor_gl_4k.jpg", "gravelly_sand_rough_4k.jpg"],
  },
  dawn: {
    script: "tools/blender/env_scene.py",
    sources: ["kloppenheim_06_puresky_8k.hdr", "kloppenheim_06_puresky_1k.hdr", "gravelly_sand_diff_4k.jpg", "gravelly_sand_nor_gl_4k.jpg", "gravelly_sand_rough_4k.jpg"],
  },
  noon: {
    script: "tools/blender/env_scene.py",
    sources: ["kloofendal_48d_partly_cloudy_puresky_8k.hdr", "kloofendal_48d_partly_cloudy_puresky_1k.hdr", "gravelly_sand_diff_4k.jpg", "gravelly_sand_nor_gl_4k.jpg", "gravelly_sand_rough_4k.jpg"],
  },
  night: {
    script: "tools/blender/env_scene.py",
    sources: ["qwantani_night_puresky_8k.hdr", "qwantani_night_puresky_1k.hdr", "gravelly_sand_diff_4k.jpg", "gravelly_sand_nor_gl_4k.jpg", "gravelly_sand_rough_4k.jpg"],
  },
  storm: {
    script: "tools/blender/env_scene.py",
    sources: ["kloppenheim_07_puresky_8k.hdr", "kloppenheim_07_puresky_1k.hdr", "gravelly_sand_diff_4k.jpg", "gravelly_sand_nor_gl_4k.jpg", "gravelly_sand_rough_4k.jpg"],
  },
};

const [time = "dusk", ...rest] = process.argv.slice(2);
const env = ENVS[time];
if (!env) throw new Error(`No environment "${time}" (have: ${Object.keys(ENVS).join(", ")})`);
const name = `env-${time}`;
const work = join(".art", name);
const out = join("public", "atlases", name);

const t0 = Date.now();
console.log("1/3 sources…");
const src = await ensureSources(env.sources);
rmSync(work, { recursive: true, force: true });
console.log("2/3 rendering…");
blender(["-b", "--factory-startup", "-P", env.script, "--", src, join(work, "renders"), "--time", time, ...rest]);
const ktx = hasKtx();
console.log(`3/3 packing${ktx ? " (with KTX2)" : ""}…`);
rmSync(out, { recursive: true, force: true });
const m = await pack({ input: join(work, "renders"), out, name, ktx2: ktx, webp: true });
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${m.pages.map((p) => `${p.w}×${p.h}`).join(", ")} → ${out}/${name}.json`);
