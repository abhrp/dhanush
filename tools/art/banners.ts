/**
 * Banner cloths (dhvaja pennants) for the archers with rendered art: one
 * texture each, drawn as SVG and rasterised with sharp, packed as the
 * "banners" atlas. In the game each is mapped onto a live mesh that
 * streams in the gameplay wind (src/game/duel/render/webgl/pennant.ts).
 *
 *   npm run art:banners
 *
 * Arjuna's banner bears Hanuman (Kapidhvaja), from a 19th-century Kalighat
 * painting (CC0, Cleveland Museum of Art), set in a gold medallion near the
 * staff. Per plan §3.1 the banner is never torn, burned or stuck with arrows.
 * Banners for archers whose emblem the epic doesn't give are plain cloth in
 * their colour with a gold border.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { pack } from "../pack/pack.ts";
import { hasKtx } from "../blender/blender.ts";
import { ensureSources } from "../blender/sources.ts";

/** Logical size of the pennant cloth (the canvas pennant is 52 × 30 px) and the texture scale. */
const W = 56;
const H = 30;
const SCALE = 4;

interface Banner {
  cloth: string;
  /** Embroidered emblem: an image in a gold medallion near the staff. */
  emblem?: { image: string; crop: { left: number; top: number; width: number; height: number } };
}

const BANNERS: Record<string, Banner> = {
  arjuna: {
    cloth: "#e8892a", // saffron
    emblem: { image: "hanuman_kalighat_960.jpg", crop: { left: 40, top: 0, width: 880, height: 1200 } },
  },
  susharma: { cloth: "#8e2a22" }, // Trigarta red
};

function svg(b: Banner, emblemData?: string): string {
  const w = W * SCALE;
  const h = H * SCALE;
  const border = 3.2 * SCALE;
  // The medallion: an upright oval near the staff (u = 0 is the staff side).
  const ox = 15 * SCALE;
  const oy = h / 2;
  const rx = 9 * SCALE;
  const ry = 12.4 * SCALE;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs>
    <filter id="weave"><feTurbulence type="fractalNoise" baseFrequency="0.9 0.25" numOctaves="2" seed="3"/>
      <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f7d77a"/><stop offset="0.5" stop-color="#c8922e"/><stop offset="1" stop-color="#8a5a18"/></linearGradient>
    <clipPath id="oval"><ellipse cx="${ox}" cy="${oy}" rx="${rx}" ry="${ry}"/></clipPath>
  </defs>
  <rect width="${w}" height="${h}" fill="${b.cloth}"/>
  <rect width="${w}" height="${h}" fill="#000" filter="url(#weave)"/>
  <rect y="0" width="${w}" height="${border}" fill="url(#gold)"/>
  <rect y="${h - border}" width="${w}" height="${border}" fill="url(#gold)"/>
  <rect y="${border}" width="${w}" height="${SCALE * 0.6}" fill="#000" opacity="0.25"/>
  <rect y="${h - border - SCALE * 0.6}" width="${w}" height="${SCALE * 0.6}" fill="#000" opacity="0.25"/>
  ${
    emblemData
      ? `<ellipse cx="${ox}" cy="${oy}" rx="${rx + 1.4 * SCALE}" ry="${ry + 1.4 * SCALE}" fill="url(#gold)"/>
  <ellipse cx="${ox}" cy="${oy}" rx="${rx}" ry="${ry}" fill="#efe0bf"/>
  <image href="${emblemData}" x="${ox - rx}" y="${oy - ry}" width="${rx * 2}" height="${ry * 2}" preserveAspectRatio="xMidYMin slice" clip-path="url(#oval)"/>`
      : ""
  }
</svg>`;
}

const t0 = Date.now();
const src = await ensureSources(["hanuman_kalighat_960.jpg"]);
const work = join(".art", "banners", "renders");
const out = join("public", "atlases", "banners");
rmSync(join(".art", "banners"), { recursive: true, force: true });
mkdirSync(work, { recursive: true });
for (const [id, b] of Object.entries(BANNERS)) {
  let emblem: string | undefined;
  if (b.emblem) {
    const jpg = await sharp(readFileSync(join(src, b.emblem.image))).extract(b.emblem.crop).resize({ height: 200 }).jpeg({ quality: 92 }).toBuffer();
    emblem = `data:image/jpeg;base64,${jpg.toString("base64")}`;
  }
  await sharp(Buffer.from(svg(b, emblem))).png().toFile(join(work, `${id}.png`));
}
writeFileSync(join(work, "pack.json"), JSON.stringify({ scale: SCALE, pivots: { "*": [0, 0] } }, null, 1));
rmSync(out, { recursive: true, force: true });
const m = await pack({ input: work, out, name: "banners", ktx2: hasKtx() });
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${Object.keys(m.frames).join(", ")} → ${out}/banners.json`);
