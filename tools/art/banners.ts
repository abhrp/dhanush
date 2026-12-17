/**
 * Banner cloths (dhvaja pennants) for every archer: one
 * texture each, drawn as SVG and rasterised with sharp, packed as the
 * "banners" atlas. In the game each is mapped onto a live mesh that
 * streams in the gameplay wind (src/game/duel/render/webgl/pennant.ts).
 *
 *   npm run art:banners
 *
 * Arjuna's banner bears Hanuman (Kapidhvaja), from a 19th-century Kalighat
 * painting (CC0, Cleveland Museum of Art), set in a gold medallion near the
 * staff. Per plan §3.1 the banner is never torn, burned or stuck with arrows.
 * Where the epic gives an archer's emblem (Yudhishthira's moon, Bhishma's
 * palm and five stars, Drona's altar, Karna's elephant-rope, Duryodhana's
 * cobra, Shalya's ploughshare, Dhrishtadyumna's kovidara tree), it is drawn
 * simply in the medallion; the rest are plain cloth in their colour
 * (archers.ts) with a gold border.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { pack } from "../pack/pack.ts";
import { hasKtx } from "../blender/blender.ts";
import { ensureSources } from "../blender/sources.ts";
import { ARCHERS, type ArcherId } from "../../src/game/data/archers.ts";

/** Logical size of the pennant cloth (the canvas pennant is 52 × 30 px) and the texture scale. */
const W = 56;
const H = 30;
const SCALE = 4;

interface Banner {
  cloth: string;
  /** Embroidered emblem: an image in a gold medallion near the staff. */
  emblem?: { image: string; crop: { left: number; top: number; width: number; height: number } };
  /** Or a simple mark, SVG drawn in a 100 × 130 box, embroidered in dark thread in the medallion. */
  mark?: string;
}

/** Five small stars (Bhishma's), or `n` along an arc. */
const stars = (pts: [number, number][]) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5"/>`).join("");

/** Emblems the epic gives (Drona Parva's roll of the banners), drawn simply. */
const MARKS: Partial<Record<ArcherId, string>> = {
  // A moon with the planets round it.
  yudhishthira: `<mask id="crescent"><rect width="100" height="130" fill="#fff"/><circle cx="62" cy="56" r="34" fill="#000"/></mask>
    <circle cx="46" cy="66" r="40" mask="url(#crescent)"/>${stars([[78, 100], [88, 80], [90, 22]])}`,
  // A golden palm tree and five stars.
  bhishma: `<rect x="46" y="52" width="8" height="66" rx="3"/>
    <path d="M50 56 C30 40 18 46 10 58 C26 50 36 52 50 60Z M50 56 C70 40 82 46 90 58 C74 50 64 52 50 60Z M50 54 C38 30 30 26 22 30 C36 34 42 42 50 58Z M50 54 C62 30 70 26 78 30 C64 34 58 42 50 58Z M50 54 C48 34 50 22 52 14 C54 26 54 40 50 58Z"/>
    ${stars([[18, 92], [30, 104], [50, 8], [70, 104], [82, 92]])}`,
  // A golden altar (vedi) and a water-pot on it.
  drona: `<rect x="18" y="96" width="64" height="14" rx="2"/><rect x="26" y="82" width="48" height="12" rx="2"/><rect x="34" y="70" width="32" height="10" rx="2"/>
    <circle cx="50" cy="52" r="15"/><rect x="45" y="28" width="10" height="12" rx="2"/><path d="M62 46 L78 38 L76 44 L64 52Z"/>`,
  // The rope that girths an elephant, coiled in a ring.
  karna: `<circle cx="50" cy="65" r="34" fill="none" stroke="currentColor" stroke-width="11" stroke-dasharray="7 4"/><circle cx="50" cy="65" r="20" fill="none" stroke="currentColor" stroke-width="4"/>`,
  // A cobra rising, hood spread.
  duryodhana: `<path d="M50 118 C20 112 24 92 46 88 C70 84 74 66 54 60" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round"/>
    <path d="M54 66 C14 58 8 34 26 20 C38 10 70 10 82 20 C100 34 94 58 54 66Z"/><path d="M54 52 C46 40 46 26 54 18 C62 26 62 40 54 52Z" fill="#efe0bf"/>`,
  // A ploughshare.
  shalya: `<path d="M50 12 L66 60 L58 64 L58 116 L42 116 L42 64 L34 60Z"/>`,
  // A kovidara tree.
  dhrishtadyumna: `<rect x="45" y="70" width="10" height="46" rx="3"/><circle cx="50" cy="46" r="26"/><circle cx="28" cy="60" r="16"/><circle cx="72" cy="60" r="16"/>`,
};

const BANNERS: Record<string, Banner> = Object.fromEntries(
  (Object.keys(ARCHERS) as ArcherId[]).map((id) => [id, { cloth: ARCHERS[id].banner, mark: MARKS[id] }]),
);
BANNERS.arjuna = {
  cloth: "#e8892a", // saffron
  emblem: { image: "hanuman_kalighat_960.jpg", crop: { left: 40, top: 0, width: 880, height: 1200 } },
};
BANNERS.susharma = { cloth: "#8e2a22" }; // Trigarta red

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
    b.mark
      ? `<ellipse cx="${ox}" cy="${oy}" rx="${rx + 1.4 * SCALE}" ry="${ry + 1.4 * SCALE}" fill="url(#gold)"/>
  <ellipse cx="${ox}" cy="${oy}" rx="${rx}" ry="${ry}" fill="#efe0bf"/>
  <g transform="translate(${ox - rx * 0.8} ${oy - ry * 0.8}) scale(${(rx * 1.6) / 100} ${(ry * 1.6) / 130})" fill="#5a3a12" color="#5a3a12">${b.mark}</g>`
      : ""
  }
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
