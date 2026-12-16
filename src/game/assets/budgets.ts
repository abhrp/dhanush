import type { AtlasManifest } from "./manifest.ts";
import { validateManifest } from "./validate.ts";

const KB = 1024;
const MB = 1024 * KB;

/** Download and size budgets (GRAPHICS_PLAN §7), checked in CI after the build. */
export const BUDGETS = {
  /** JavaScript the first page needs before it can run (gzip). PixiJS and the transcoder load later. */
  firstLoadJsGzip: 350 * KB,
  /** Everything the site serves. */
  siteTotal: 120 * MB,
  /** GitHub rejects files over 100 MB; stay well clear. */
  largestFile: 50 * MB,
  /** One atlas set, all passes, in its preferred format (KTX2, else WebP). */
  atlasSet: 6 * MB,
  /** One atlas page side, px. */
  atlasPageSide: 4096,
} as const;

export interface SiteFile {
  /** Path relative to the site root, with forward slashes. */
  path: string;
  bytes: number;
}

export interface BudgetReport {
  lines: string[];
  failures: string[];
}

/**
 * Check a built site against the budgets. `firstLoadJs` are the gzip sizes
 * of the scripts the entry page loads; `atlases` are the manifests found,
 * by path.
 */
export function checkBudgets(
  files: readonly SiteFile[],
  firstLoadJs: readonly { path: string; gzip: number }[],
  atlases: readonly { path: string; manifest: unknown }[],
): BudgetReport {
  const lines: string[] = [];
  const failures: string[] = [];
  const row = (label: string, value: number, budget: number) => {
    const ok = value <= budget;
    lines.push(`${ok ? "ok  " : "FAIL"} ${label.padEnd(34)} ${fmt(value).padStart(10)} / ${fmt(budget)}`);
    if (!ok) failures.push(`${label}: ${fmt(value)} over ${fmt(budget)}`);
  };

  row("first-load JS (gzip)", firstLoadJs.reduce((s, f) => s + f.gzip, 0), BUDGETS.firstLoadJsGzip);
  row("site total", files.reduce((s, f) => s + f.bytes, 0), BUDGETS.siteTotal);
  const largest = files.reduce<SiteFile | null>((m, f) => (!m || f.bytes > m.bytes ? f : m), null);
  if (largest) row(`largest file (${largest.path})`, largest.bytes, BUDGETS.largestFile);

  const sizes = new Map(files.map((f) => [f.path, f.bytes]));
  for (const { path, manifest } of atlases) {
    const problems = validateManifest(manifest);
    if (problems.length) {
      failures.push(`${path}: ${problems.join("; ")}`);
      lines.push(`FAIL ${path}: invalid manifest`);
      continue;
    }
    const m = manifest as AtlasManifest;
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    let preferred = 0;
    for (const [i, page] of m.pages.entries()) {
      if (page.w > BUDGETS.atlasPageSide || page.h > BUDGETS.atlasPageSide) failures.push(`${path}: page ${i} is ${page.w}×${page.h}`);
      for (const pass of m.passes) {
        const f = page.files[pass]!;
        for (const kind of ["png", "webp", "ktx2"] as const) {
          const file = f[kind];
          if (!file) continue;
          const actual = sizes.get(dir + file);
          if (actual === undefined) failures.push(`${path}: missing ${dir + file}`);
          else if (actual !== f.bytes[kind]) failures.push(`${path}: ${file} is ${actual} bytes, manifest says ${f.bytes[kind]}`);
        }
        preferred += f.bytes.ktx2 ?? f.bytes.webp ?? f.bytes.png;
      }
    }
    row(`atlas ${m.name}`, preferred, BUDGETS.atlasSet);
  }
  return { lines, failures };
}

function fmt(n: number): string {
  return n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.round(n / KB)} KB`;
}
