/*
 * Dhanush's service worker. GitHub Pages lets browsers keep files for only
 * ten minutes, so a repeat visit used to ask again for every atlas, track
 * and chunk. This keeps, for good, the files whose URL names their content:
 * the game's files with a content version (…?v=<hash>, added by asset()) and
 * Next's hashed static chunks. A changed file has a new URL, so nothing kept
 * is ever stale; the older copy of a file is dropped when its new one
 * arrives. Everything else, pages included, goes to the network untouched.
 * Open the site with ?nosw to unregister it and clear what it kept.
 */
const CACHE = "dhanush-files-v1";
const MAX_CHUNKS = 300; // Next's chunks change name with every build: keep the newest

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const versioned = url.searchParams.has("v");
  const chunk = url.pathname.includes("/_next/static/");
  if (!versioned && !chunk) return;
  event.respondWith(kept(event, req, url, versioned));
});

async function kept(event, req, url, versioned) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200 && res.type === "basic") {
    const copy = res.clone();
    event.waitUntil(
      (async () => {
        await cache.put(req, copy);
        const keys = await cache.keys();
        if (versioned) {
          // One version of each file: drop the others.
          for (const k of keys) {
            const u = new URL(k.url);
            if (u.pathname === url.pathname && u.search !== url.search) await cache.delete(k);
          }
        } else {
          const chunks = keys.filter((k) => k.url.includes("/_next/static/"));
          for (const k of chunks.slice(0, Math.max(0, chunks.length - MAX_CHUNKS))) await cache.delete(k);
        }
      })(),
    );
  }
  return res;
}
