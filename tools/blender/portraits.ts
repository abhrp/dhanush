/**
 * Portraits of the archers (head and shoulders, three-quarter view) for the
 * choose-your-archer cards and the duel introductions, rendered by
 * tools/blender/portrait.py from each archer's built scene and written as
 * small WebP images to public/portraits/<id>.webp.
 *
 *   npm run art:portraits [-- karna drona]   (default: every archer built in .art/)
 *
 * Build an archer first (`npm run art -- archer-<id>`).
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { blender } from "./blender.ts";
import { VARIATIONS } from "./looks.ts";

const OUT = join("public", "portraits");
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(VARIATIONS);
mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
for (const id of ids) {
  const blend = join(".art", `archer-${id}`, `archer-${id}.blend`);
  if (!existsSync(blend)) {
    console.log(`  ${id}: not built (npm run art -- archer-${id})`);
    continue;
  }
  const png = join(".art", `archer-${id}`, "portrait.png");
  blender(["-b", blend, "--disable-autoexec", "-P", "tools/blender/portrait.py", "--", png, "--samples", "96"]);
  const out = join(OUT, `${id}.webp`);
  await sharp(png).webp({ quality: 82, alphaQuality: 90 }).toFile(out);
  console.log(`  ${out}`);
}
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
