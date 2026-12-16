/**
 * The art pipeline end to end, on a test chariot, in one command:
 * build the .blend → render beauty and normal passes → pack (KTX2 when
 * KTX-Software is installed) → public/atlases/test-chariot/.
 *
 *   npm run art:test-chariot          then open /?atlas=test-chariot (WebGL)
 *
 * Blender: $BLENDER, the macOS app, or `blender` on the PATH. Work files
 * (.blend, raw renders) go to .art/ (gitignored); the atlas is gitignored too.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ktxTool, pack } from "../pack/pack.ts";

const BLENDER =
  process.env.BLENDER ??
  (existsSync("/Applications/Blender.app/Contents/MacOS/Blender") ? "/Applications/Blender.app/Contents/MacOS/Blender" : "blender");
const WORK = join(".art", "test-chariot");
const OUT = join("public", "atlases", "test-chariot");

const run = (args: string[]) => {
  try {
    // --python-exit-code: a Python error fails the command (Blender exits 0 otherwise).
    execFileSync(BLENDER, ["--python-exit-code", "1", ...args], { stdio: ["ignore", "ignore", "inherit"] });
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") throw new Error("Blender not found: install it or set $BLENDER");
    throw e;
  }
};
const hasKtx = (() => {
  try {
    execFileSync(ktxTool(), ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const t0 = Date.now();
rmSync(WORK, { recursive: true, force: true });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
const blend = join(WORK, "test-chariot.blend");
console.log("1/3 building the scene…");
run(["-b", "--factory-startup", "-P", "tools/blender/test_chariot.py", "--", blend]);
console.log("2/3 rendering beauty and normal passes…");
run(["-b", blend, "-P", "tools/blender/render_sprites.py", "--", join(WORK, "renders"), "--anim", "roll", "--scale", "2"]);
console.log(`3/3 packing${hasKtx ? " (with KTX2)" : " (no ktx tool: PNG and WebP only)"}…`);
const m = await pack({ input: join(WORK, "renders"), out: OUT, name: "test-chariot", ktx2: hasKtx });
console.log(
  `done in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${Object.keys(m.frames).length} frames, ` +
    `${m.pages.length} page(s) ${m.pages.map((p) => `${p.w}×${p.h}`).join(", ")} → ${OUT}/test-chariot.json`,
);
