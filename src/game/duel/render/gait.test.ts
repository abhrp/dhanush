import { describe, expect, it } from "vitest";
import { CHARIOT_MAX_SPEED } from "../sim";
import { gaitFor } from "./gait";

describe("gaitFor", () => {
  it("stands, trots and gallops as the chariot speeds up", () => {
    expect(gaitFor(0).gait).toBe("idle");
    expect(gaitFor(40).gait).toBe("trot");
    expect(gaitFor(CHARIOT_MAX_SPEED).gait).toBe("gallop");
  });

  it("plays faster at higher speed within a gait", () => {
    expect(gaitFor(80).fps).toBeGreaterThan(gaitFor(50).fps);
    expect(gaitFor(CHARIOT_MAX_SPEED).fps).toBeGreaterThan(gaitFor(100).fps);
  });
});
