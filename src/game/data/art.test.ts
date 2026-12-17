import { describe, expect, it } from "vitest";
import { ART_SETS, atlasUrl, sceneAtlases, sceneOf } from "./art";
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

  it("never mixes looks: art needs both sides", () => {
    expect(karnaNight.opponent).toBe("ghatotkacha");
    expect(sceneOf(karnaNight, true)).toEqual({ light: "night", art: null, env: null });
    expect(sceneOf(JOURNEYS.arjuna[1], true)).toEqual({ light: "noon", art: null, env: null });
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
