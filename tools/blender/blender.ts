/** Running Blender and KTX-Software from the art scripts. */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { ktxTool } from "../pack/pack.ts";

export const BLENDER =
  process.env.BLENDER ??
  (existsSync("/Applications/Blender.app/Contents/MacOS/Blender") ? "/Applications/Blender.app/Contents/MacOS/Blender" : "blender");

/** Run Blender; a Python error fails the command (Blender exits 0 otherwise). */
export function blender(args: string[]): void {
  try {
    execFileSync(BLENDER, ["--python-exit-code", "1", ...args], { stdio: ["ignore", "ignore", "inherit"] });
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") throw new Error("Blender not found: install it or set $BLENDER");
    throw e;
  }
}

/** Is KTX-Software's `ktx` tool installed (for KTX2 pages)? */
export function hasKtx(): boolean {
  try {
    execFileSync(ktxTool(), ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
