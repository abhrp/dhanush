import { describe, expect, it } from "vitest";
import { createRng } from "../engine/rng";
import { Fx } from "./fx";

describe("Fx.burst", () => {
  it("gives each particle the burst's kind, so renderers can draw it with its sprite", () => {
    const fx = new Fx(createRng(1));
    fx.burst(0, 0, 5, ["#9b111e"], { kind: "drop" });
    fx.burst(0, 0, 3, ["#fff"]);
    expect(fx.particles.filter((p) => p.kind === "drop")).toHaveLength(5);
    expect(fx.particles.filter((p) => p.kind === undefined)).toHaveLength(3);
  });
});
