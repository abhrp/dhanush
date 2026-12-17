import { describe, expect, it } from "vitest";
import { rate, remaining } from "./eta";

const MB = 1024 * 1024;

describe("loading eta", () => {
  it("measures speed only after a second, from bytes loaded since the start", () => {
    expect(rate(0, MB, 0, 500)).toBeNull();
    expect(rate(MB, MB, 0, 2000)).toBeNull();
    expect(rate(MB, 3 * MB, 1000, 3000)).toBe(MB);
  });

  it("says what is left and about how long", () => {
    expect(remaining(0, 0, null)).toBe("");
    expect(remaining(0, 2.5 * MB, null)).toBe("2.5 MB left");
    expect(remaining(MB, 2.5 * MB, MB / 2)).toBe("1.5 MB left · about 3 s");
    expect(remaining(0, 300 * 1024, 1024)).toBe("300 KB left · about 5 min");
    expect(remaining(2 * MB, 2 * MB, MB)).toBe("1 KB left · about 1 s");
  });
});
