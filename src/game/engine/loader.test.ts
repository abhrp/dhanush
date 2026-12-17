import { afterEach, describe, expect, it, vi } from "vitest";
import { AssetLoader, type LoadProgress } from "./loader";

/** A response whose body arrives in chunks. */
function chunked(parts: number[], status = 200): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const n of parts) c.enqueue(new Uint8Array(n));
      c.close();
    },
  });
  const total = parts.reduce((a, b) => a + b, 0);
  return new Response(body, { status, headers: { "content-length": String(total) } });
}

describe("AssetLoader", () => {
  it("fetches each file once and reports byte progress across a set", async () => {
    let calls = 0;
    const loader = new AssetLoader(async (url) => {
      calls++;
      return url.endsWith("a.bin") ? chunked([100, 100]) : chunked([50]);
    });
    const seen: LoadProgress[] = [];
    const items = [{ path: "/a.bin", bytes: 200 }, { path: "/b.bin", bytes: 50 }];
    await loader.loadAll(items, (p) => seen.push(p));
    expect(seen.at(-1)).toEqual({ loaded: 250, total: 250 });
    expect((await loader.fetch("/a.bin")).byteLength).toBe(200);
    expect(calls).toBe(2);
  });

  it("learns sizes from Content-Length when no manifest size is given", async () => {
    const loader = new AssetLoader(async () => chunked([10, 20, 30]));
    await loader.loadAll([{ path: "/c.bin" }]);
    expect(loader.progress([{ path: "/c.bin" }])).toEqual({ loaded: 60, total: 60 });
  });

  it("forgets a failed file so it can be retried", async () => {
    let fail = true;
    const loader = new AssetLoader(async () => (fail ? chunked([], 503) : chunked([5])));
    await expect(loader.fetch("/d.bin")).rejects.toThrow("503");
    fail = false;
    expect((await loader.fetch("/d.bin")).byteLength).toBe(5);
  });
});

describe("AssetLoader under a base path (as on GitHub Pages)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("requests each site path with the base path exactly once", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/dhanush");
    const asked: string[] = [];
    const loader = new AssetLoader(async (u) => {
      asked.push(u);
      return chunked([4]);
    });
    await loader.fetch("/atlases/none/none.json");
    expect(asked).toEqual(["/dhanush/atlases/none/none.json"]);
  });
});
