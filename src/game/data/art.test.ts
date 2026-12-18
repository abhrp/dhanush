import { describe, expect, it } from "vitest";
import { ARCHERS } from "./archers";
import { ASTRA_ATLAS, ART_SETS, FALL_ARCHERS, atlasUrl, coatFor, HORSE_COATS, RENDERED_ARCHERS, SHALYA, lateAtlases, sceneAtlases, sceneOf } from "./art";
import { JOURNEYS } from "./duels";

describe("deaths (I7)", () => {
  it("comes after the duel has begun: a late atlas, never one Begin waits for", () => {
    const scene = sceneOf(JOURNEYS.arjuna[0], true);
    expect(FALL_ARCHERS).toContain("arjuna");
    expect(scene.art?.player.fall).toBe("archer-arjuna-fall");
    expect(sceneAtlases(scene)).not.toContain("archer-arjuna-fall");
    expect(lateAtlases(scene)).toEqual(["archer-arjuna-fall", ASTRA_ATLAS]); // before the astras: every duel ends in one
  });

  it("is only asked of archers whose death has been rendered", () => {
    for (const id of RENDERED_ARCHERS) expect(!!ART_SETS[id]?.fall).toBe(FALL_ARCHERS.includes(id));
    expect(lateAtlases(sceneOf(JOURNEYS.arjuna[0], false))).toEqual([]);
  });
});

describe("sceneOf", () => {
  const susharma = JOURNEYS.arjuna[0];
  const karnaNight = JOURNEYS.karna[8];

  it("stages the vertical slice at dusk, with art only when asked for", () => {
    expect(susharma.opponent).toBe("susharma");
    expect(sceneOf(susharma, false)).toEqual({ light: "dusk", art: null, env: null });
    const scene = sceneOf(susharma, true);
    expect(scene.art).toEqual({ player: ART_SETS.arjuna, enemy: ART_SETS.susharma });
    expect(scene.env).toBe("env-dusk");
    expect(sceneAtlases(scene)).toContain("env-dusk");
  });

  it("stages every one of the 60 duels in rendered art, both sides, in its light", () => {
    expect(karnaNight.opponent).toBe("ghatotkacha");
    expect(sceneOf(karnaNight, true).light).toBe("night");
    for (const duel of Object.values(JOURNEYS).flat()) {
      const scene = sceneOf(duel, true);
      expect(scene.art?.player.archer).toBe(ART_SETS[duel.player]?.archer);
      expect(scene.art?.enemy.archer).toBe(ART_SETS[duel.opponent]?.archer);
      expect(scene.env).not.toBeNull();
      expect(sceneOf(duel, false).art).toBeNull();
    }
    expect(Object.values(JOURNEYS).flat()).toHaveLength(60);
  });
});

describe("sceneAtlases", () => {
  it("lists every atlas once", () => {
    const scene = { light: "dusk" as const, env: "env", art: { player: { horses: "horse", archer: "a" }, enemy: { horses: "horse" } } };
    expect(sceneAtlases(scene).sort()).toEqual(["a", "env", "fx", "horse"]);
    expect(sceneAtlases({ light: "noon", art: null, env: null })).toEqual([]);
    expect(atlasUrl("horse")).toBe("/atlases/horse/horse.json");
  });
});

describe("rendered roster", () => {
  it("gives each rendered archer his own figure, the team nearest his horses, and Krishna only to Arjuna", () => {
    for (const id of RENDERED_ARCHERS) {
      const set = ART_SETS[id]!;
      expect(set.archer).toBe(`archer-${id}`);
      expect(HORSE_COATS.map(([a]) => a)).toContain(set.horses);
      expect(set.charioteer).toBe(id === "arjuna" ? "sarathi-krishna" : `sarathi-${id}`);
    }
    expect(coatFor("#f2efe6")).toBe("horse-white");
    expect(coatFor("#6b4226")).toBe("horse-bay");
  });

  it("has Shalya drive Karna against Arjuna, and only then", () => {
    const vsKarna = JOURNEYS.arjuna.find((d) => d.opponent === "karna")!;
    const vsArjuna = JOURNEYS.karna.find((d) => d.opponent === "arjuna")!;
    expect(sceneOf(vsKarna, true).art?.enemy.charioteer).toBe(SHALYA);
    expect(sceneOf(vsKarna, true).art?.player.charioteer).toBe("sarathi-krishna");
    expect(sceneOf(vsArjuna, true).art?.player.charioteer).toBe(SHALYA);
    const other = JOURNEYS.karna.find((d) => d.opponent !== "arjuna")!;
    expect(sceneOf(other, true).art?.player.charioteer).toBe("sarathi-karna");
    expect(ART_SETS.karna?.charioteer).toBe("sarathi-karna");
  });

  it("gives every archer the rendered coat nearest his horses' colour", () => {
    expect(coatFor("#f2efe6")).toBe("horse-white");
    expect(coatFor(ARCHERS.ghatotkacha.horse)).toBe("horse-black");
    expect(new Set(Object.values(ART_SETS).map((s) => s.horses)).size).toBeGreaterThanOrEqual(5);
  });
});
