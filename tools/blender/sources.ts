/**
 * Third-party source files for the art and sounds (free licences, see CREDITS.md), fetched
 * into .art/sources on first use and checked against their MD5 (Poly
 * Haven's published sums; the others as first downloaded and reviewed).
 */
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, renameSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const PH = "https://dl.polyhaven.org/file/ph-assets";

export const SOURCES = {
  "belfast_sunset_puresky_16k.hdr": {
    url: `${PH}/HDRIs/hdr/16k%2B/belfast_sunset_puresky_16k.hdr`,
    md5: "14c83d45dd2d71901122b114fded6991",
  },
  "belfast_sunset_puresky_1k.hdr": {
    url: `${PH}/HDRIs/hdr/1k/belfast_sunset_puresky_1k.hdr`,
    md5: "38890f597727936a44d17a97f7f73354",
  },
  // dawn sky (Poly Haven, CC0)
  "kloppenheim_06_puresky_8k.hdr": {
    url: `${PH}/HDRIs/hdr/8k/kloppenheim_06_puresky_8k.hdr`,
    md5: "4e853a7134635b333c1bde6d1019f452",
  },
  "kloppenheim_06_puresky_1k.hdr": {
    url: `${PH}/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr`,
    md5: "995d68b1656f26452572645c0ffe898b",
  },
  // noon sky (Poly Haven, CC0)
  "kloofendal_48d_partly_cloudy_puresky_8k.hdr": {
    url: `${PH}/HDRIs/hdr/8k/kloofendal_48d_partly_cloudy_puresky_8k.hdr`,
    md5: "28091ec4839b564f57f780c316d6e9fd",
  },
  "kloofendal_48d_partly_cloudy_puresky_1k.hdr": {
    url: `${PH}/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr`,
    md5: "c69498687e876bf68d2a8b8a62234eb9",
  },
  // night sky (Poly Haven, CC0)
  "qwantani_night_puresky_8k.hdr": {
    url: `${PH}/HDRIs/hdr/8k/qwantani_night_puresky_8k.hdr`,
    md5: "e4a895652cdee48aab9ab157d22d9884",
  },
  "qwantani_night_puresky_1k.hdr": {
    url: `${PH}/HDRIs/hdr/1k/qwantani_night_puresky_1k.hdr`,
    md5: "e8691211295e505f77c8c3bdcf3055d9",
  },
  // storm sky (Poly Haven, CC0)
  "kloppenheim_07_puresky_8k.hdr": {
    url: `${PH}/HDRIs/hdr/8k/kloppenheim_07_puresky_8k.hdr`,
    md5: "975c3c5f9346078471b8fd88440ff2c0",
  },
  "kloppenheim_07_puresky_1k.hdr": {
    url: `${PH}/HDRIs/hdr/1k/kloppenheim_07_puresky_1k.hdr`,
    md5: "63a735ad768ed8564fa19a19368ae2f4",
  },
  "gravelly_sand_diff_4k.jpg": {
    url: `${PH}/Textures/jpg/4k/gravelly_sand/gravelly_sand_diff_4k.jpg`,
    md5: "56d8d8ab93b40651f9ccab7c52b01582",
  },
  "gravelly_sand_nor_gl_4k.jpg": {
    url: `${PH}/Textures/jpg/4k/gravelly_sand/gravelly_sand_nor_gl_4k.jpg`,
    md5: "7fce0541857f6df5b0ddf599e7ca393a",
  },
  "gravelly_sand_rough_4k.jpg": {
    url: `${PH}/Textures/jpg/4k/gravelly_sand/gravelly_sand_rough_4k.jpg`,
    md5: "10b2170aaf14b307be317cc802aafeb6",
  },
  "hanuman_kalighat_960.jpg": {
    // Kalighat painting, c. 1880, Cleveland Museum of Art 1980.217 (CC0), via Wikimedia Commons.
    url:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/55/Kalighat_painting%2C_19th_century_-_Hanuman_-_1980.217_-_Cleveland_Museum_of_Art.tif/lossy-page1-960px-Kalighat_painting%2C_19th_century_-_Hanuman_-_1980.217_-_Cleveland_Museum_of_Art.tif.jpg",
    md5: "2d1308c5a7db8cbdd895f063ae465ca8",
  },
  "riggedHorse.blend": {
    // "Rigged Horse" (Lyndon Daniels' Realtime Rancher horse, rigged), OpenGameArt, CC0.
    url: "https://opengameart.org/sites/default/files/riggedHorse.blend",
    md5: "35b028f5b4dabd9b6a953c7200b8698b",
  },
  "medieval_sfx_textures_1_of_2.7z": {
    // "Medieval Sound Effects - Weapon Textures" (Still North Media), OpenGameArt, CC0. 90 MB: bows, arrows.
    url: "https://opengameart.org/sites/default/files/medieval_sfx_textures_1_of_2.7z",
    md5: "830ec4107ba6f9bf89700a306d07dd98",
  },
  // A conch (shankha) blown, by David Bolton, Wikimedia Commons, CC BY 2.5.
  "Conch_shell.ogg": {
    url: "https://upload.wikimedia.org/wikipedia/commons/2/24/Conch_shell.ogg",
    md5: "11ab38a461b6f198ed8f7d37c0324476",
  },
  // A horse neighing, by Hü., Wikimedia Commons, public domain.
  "Wiehern.ogg": {
    url: "https://upload.wikimedia.org/wikipedia/commons/d/db/Wiehern.ogg",
    md5: "7c5986bd12f5473b8efe7da9fc7bfd0c",
  },
  // "Male grunt/yelling sounds" by HaelDB, OpenGameArt, CC0 (also OGA-BY 3.0).
  "yelling_sounds.zip": {
    url: "https://opengameart.org/sites/default/files/yelling%20sounds.zip",
    md5: "993af4163a7eb43854c5e992132d1587",
  },
  "150gameeffectsounds.zip": {
    // "150 Combat Sound Effects" (untamedpixels), OpenGameArt, CC0: a compilation whose LICENSES.txt
    // credits each file's source by the _sNN suffix (lentikula's spell impacts, Kenney's sci-fi sounds, ...).
    url: "https://opengameart.org/sites/default/files/150gameeffectsounds.zip",
    md5: "9113fe73d8ee5af66d2e83be30546e39",
  },
  "horse_gallop_surfaces.zip": {
    // "Horse gallop on different surfaces" (congusbongus), OpenGameArt; per-file licences in its credits.txt.
    url: "https://opengameart.org/sites/default/files/archive_2.zip",
    md5: "2eb84116988a26fcaf86d4304e47d6ad",
  },
} as const;

export type SourceName = keyof typeof SOURCES;
export const SOURCE_DIR = join(".art", "sources");

function md5(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("md5");
    createReadStream(path)
      .on("data", (d) => h.update(d))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });
}

/** Make sure the named sources are in .art/sources (downloading and checking them). */
export async function ensureSources(names: readonly SourceName[]): Promise<string> {
  mkdirSync(SOURCE_DIR, { recursive: true });
  for (const name of names) {
    const path = join(SOURCE_DIR, name);
    const { url, md5: want } = SOURCES[name];
    if (existsSync(path) && (await md5(path)) === want) continue;
    console.log(`  fetching ${name}…`);
    // Wikimedia asks automated clients for a descriptive User-Agent.
    const res = await fetch(url, { headers: { "User-Agent": "dhanush-art-pipeline/1.0" } });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    await writeFile(`${path}.part`, Buffer.from(await res.arrayBuffer()));
    const got = await md5(`${path}.part`);
    if (got !== want) throw new Error(`${name}: MD5 ${got}, expected ${want}`);
    renameSync(`${path}.part`, path);
  }
  return SOURCE_DIR;
}
