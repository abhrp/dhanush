import type { AtlasManifest, Pass } from "./manifest.ts";
import { resolvePath } from "./pages.ts";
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
  /** What Begin waits for before the first rendered-art duel: its drawn atlas pages and the sounds (not the music, which streams). */
  beginWait: 4 * MB,
  /**
   * Everything one duel downloads for its art (every pass of its atlases, preferred format): plan G6.
   * 8 MB since the character redesign, whose archers carry more detail (the user's call, C9);
   * 10 MB for the death animation, an atlas per archer (the user's call, I7).
   */
  perDuel: 10 * MB,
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
  /** The first art duel: the atlases it draws (by name) and the other files Begin waits for (site paths). */
  beginWait?: { atlases: readonly string[]; files: readonly string[] },
  /** Every duel and the atlases (by name) it draws. */
  duels?: readonly { name: string; atlases: readonly string[] }[],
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
          const actual = sizes.get(resolvePath(dir, file));
          if (actual === undefined) failures.push(`${path}: missing ${resolvePath(dir, file)}`);
          else if (actual !== f.bytes[kind]) failures.push(`${path}: ${file} is ${actual} bytes, manifest says ${f.bytes[kind]}`);
        }
        preferred += served(pass, f).bytes;
      }
    }
    row(`atlas ${m.name}`, preferred, BUDGETS.atlasSet);
  }

  if (beginWait) {
    let bytes = 0;
    for (const name of beginWait.atlases) {
      const m = atlases.find((a) => (a.manifest as AtlasManifest)?.name === name)?.manifest as AtlasManifest | undefined;
      if (!m) {
        failures.push(`first duel: atlas ${name} not built`);
        continue;
      }
      for (const page of m.pages) {
        const f = page.files.beauty;
        if (f) bytes += served("beauty", f).bytes;
      }
    }
    for (const p of beginWait.files) bytes += sizes.get(p) ?? 0;
    row("first duel: Begin waits for", bytes, BUDGETS.beginWait);
  }

  if (duels?.length) {
    // Each file once: atlases that share a pass's pages (the horse coats' normals) download it once.
    const setFiles = (name: string): Map<string, number> | null => {
      const a = atlases.find((x) => (x.manifest as AtlasManifest)?.name === name);
      if (!a) return null;
      const dir = a.path.slice(0, a.path.lastIndexOf("/") + 1);
      const out = new Map<string, number>();
      for (const page of (a.manifest as AtlasManifest).pages)
        for (const [pass, f] of Object.entries(page.files)) {
          const { kind, bytes } = served(pass, f);
          out.set(resolvePath(dir, f[kind]!), bytes);
        }
      return out;
    };
    let worst = { name: "", bytes: 0 };
    for (const d of duels) {
      const files = new Map<string, number>();
      for (const name of d.atlases) {
        const f = setFiles(name);
        if (f === null) failures.push(`${d.name}: atlas ${name} not built`);
        else for (const [p, b] of f) files.set(p, b);
      }
      let bytes = 0;
      for (const b of files.values()) bytes += b;
      if (bytes > BUDGETS.perDuel) failures.push(`${d.name}: downloads ${fmt(bytes)}, over ${fmt(BUDGETS.perDuel)}`);
      if (bytes > worst.bytes) worst = { name: d.name, bytes };
    }
    row(`heaviest duel (${worst.name})`, worst.bytes, BUDGETS.perDuel);
  }
  return { lines, failures };
}

/**
 * The file a device downloads for a page's pass, and its size: data passes
 * in the preferred format (KTX2, else WebP, else PNG); colour in WebP on
 * desktops and KTX2 on phones (pages.ts colourFormat), so the larger of the
 * two counts against the budgets.
 */
function served(pass: string, f: AtlasManifest["pages"][number]["files"][Pass]): { kind: "png" | "webp" | "ktx2"; bytes: number } {
  const of = (kind: "png" | "webp" | "ktx2") => ({ kind, bytes: f!.bytes[kind] ?? 0 });
  const preferred = of(f!.ktx2 ? "ktx2" : f!.webp ? "webp" : "png");
  if (pass !== "beauty" && pass !== "emission") return preferred;
  const webp = f!.webp ? of("webp") : null;
  return webp && webp.bytes > preferred.bytes ? webp : preferred;
}

function fmt(n: number): string {
  return n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.round(n / KB)} KB`;
}
