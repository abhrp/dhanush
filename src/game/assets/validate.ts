import { MANIFEST_VERSION, PASSES, type AtlasManifest } from "./manifest.ts";

/**
 * Checks an atlas manifest: shape, every frame inside its page and its
 * untrimmed render, no two frames overlapping, every animation frame and
 * event present. Returns a list of problems (empty when valid).
 */
export function validateManifest(input: unknown): string[] {
  const errors: string[] = [];
  const err = (msg: string) => errors.push(msg);
  const m = input as Partial<AtlasManifest>;
  if (!m || typeof m !== "object") return ["manifest is not an object"];
  if (m.version !== MANIFEST_VERSION) err(`version ${String(m.version)}, expected ${MANIFEST_VERSION}`);
  if (typeof m.name !== "string" || !m.name) err("name missing");
  if (!(typeof m.scale === "number" && m.scale > 0)) err("scale must be a positive number");
  const passes = Array.isArray(m.passes) ? m.passes : [];
  if (!passes.includes("beauty")) err("passes must include beauty");
  for (const p of passes) if (!PASSES.includes(p)) err(`unknown pass ${String(p)}`);
  const pages = Array.isArray(m.pages) ? m.pages : [];
  if (!pages.length) err("no pages");
  pages.forEach((p, i) => {
    if (!(p.w > 0 && p.h > 0)) err(`page ${i}: bad size`);
    for (const pass of passes) {
      const f = p.files?.[pass];
      // A page ships as WebP (and KTX2), or as PNG where there is no WebP.
      const kind = !f ? undefined : typeof f.webp === "string" ? "webp" : typeof f.png === "string" ? "png" : undefined;
      if (!f || !kind) err(`page ${i}: no ${pass} file`);
      else if (!((f.bytes?.[kind] ?? 0) > 0)) err(`page ${i}: ${pass} size unknown`);
    }
  });

  const frames = m.frames && typeof m.frames === "object" ? m.frames : {};
  const names = Object.keys(frames);
  if (!names.length) err("no frames");
  const byPage = new Map<number, string[]>();
  for (const name of names) {
    const f = frames[name];
    const page = pages[f.page];
    if (!page) {
      err(`${name}: page ${f.page} does not exist`);
      continue;
    }
    if (!(f.w > 0 && f.h > 0)) err(`${name}: empty rectangle`);
    if (f.x < 0 || f.y < 0 || f.x + f.w > page.w || f.y + f.h > page.h) err(`${name}: outside page ${f.page}`);
    if (f.ox < 0 || f.oy < 0 || f.ox + f.w > f.sw || f.oy + f.h > f.sh) err(`${name}: trim outside its render`);
    if (!isPoint(f.pivot)) err(`${name}: bad pivot`);
    for (const [a, p] of Object.entries(f.anchors ?? {})) if (!isPoint(p)) err(`${name}: bad anchor ${a}`);
    byPage.set(f.page, [...(byPage.get(f.page) ?? []), name]);
  }
  for (const list of byPage.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = frames[list[i]];
        const b = frames[list[j]];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) err(`${list[i]} overlaps ${list[j]}`);
      }
    }
  }

  for (const [name, a] of Object.entries(m.animations ?? {})) {
    if (!a.frames?.length) err(`animation ${name}: no frames`);
    for (const f of a.frames ?? []) if (!frames[f]) err(`animation ${name}: frame ${f} missing`);
    if (!(a.fps > 0)) err(`animation ${name}: fps must be positive`);
    for (const [ev, at] of Object.entries(a.events ?? {})) {
      for (const i of at) if (!(Number.isInteger(i) && i >= 0 && i < (a.frames?.length ?? 0))) err(`animation ${name}: event ${ev} at ${i} out of range`);
    }
  }
  return errors;
}

function isPoint(p: unknown): boolean {
  return Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n));
}
