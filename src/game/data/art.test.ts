import { describe, expect, it } from "vitest";
import { ART_SETS, atlasUrl, coatFor, HORSE_COATS, RENDERED_ARCHERS, sceneAtlases, sceneOf } from "./art";
import { JOURNEYS } from "./duels";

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
      expect(scene.art?.player).toBe(ART_SETS[duel.player]);
      expect(scene.art?.enemy).toBe(ART_SETS[duel.opponent]);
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
      expect(set.charioteer).toBe(id === "arjuna" ? "sarathi-krishna" : "sarathi");
    }
    expect(coatFor("#f2efe6")).toBe("horse-white");
    expect(coatFor("#6b4226")).toBe("horse-bay");
  });
});
