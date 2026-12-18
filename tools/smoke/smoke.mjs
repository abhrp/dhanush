/**
 * Production smoke test: the built site (out/), served under its base path
 * as GitHub Pages serves it, opened in headless Chrome. Begins the first
 * rendered-art duel and fails if any request errors, the loading screen
 * stalls, or the duel starts without its art.
 *
 *   node tools/smoke/smoke.mjs [out dir] [base path]     (e.g. out /dhanush)
 *
 * No dependencies: Node's http server and WebSocket, and Chrome's DevTools
 * protocol. Chrome is $CHROME, or found in the usual places. WebGL runs on
 * SwiftShader, so no GPU is needed (as on CI runners).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const OUT = process.argv[2] ?? "out";
const BASE = (process.argv[3] ?? process.env.BASE_PATH ?? "").replace(/\/$/, "");
const DUEL = "?hero=arjuna&slot=1"; // the first duel with rendered art
const TIMEOUT_MS = 60_000;

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".webp": "image/webp", ".png": "image/png",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".txt": "text/plain",
  ".woff2": "font/woff2",
};

/** Serve OUT under BASE, as GitHub Pages does (directories → index.html, anything else → 404). */
function serve() {
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    let path = decodeURIComponent(url.pathname);
    if (BASE && !(path === BASE || path.startsWith(`${BASE}/`))) return void res.writeHead(404).end();
    path = normalize(path.slice(BASE.length) || "/");
    let file = join(OUT, path);
    if (!file.startsWith(normalize(OUT))) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
    if (!existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function findChrome() {
  const candidates = [
    process.env.CHROME,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  const found = candidates.find((c) => c && existsSync(c));
  if (!found) throw new Error("Chrome not found: set $CHROME");
  return found;
}

/** Launch Chrome and connect to its first page over the DevTools protocol. */
async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "dhanush-smoke-"));
  const chrome = spawn(findChrome(), [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
    "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
    "--autoplay-policy=no-user-gesture-required", "--window-size=1280,720", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const browserWs = await new Promise((resolve, reject) => {
    let err = "";
    const timer = setTimeout(() => reject(new Error(`Chrome did not start:\n${err}`)), 20_000);
    chrome.stderr.on("data", (d) => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });
  const port = new URL(browserWs).port;
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    page = list.find((t) => t.type === "page");
    if (!page) await new Promise((r) => setTimeout(r, 100));
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method) for (const l of listeners) l(msg);
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const i = ++id;
      pending.set(i, resolve);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const close = () => {
    ws.close();
    chrome.kill();
    setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500);
  };
  return { send, evaluate, on: (f) => listeners.push(f), close };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, test, ms = TIMEOUT_MS) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await test();
    if (v) return v;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await launch();
const failures = [];
const responses = new Map(); // requestId → { url, status, bytes }
browser.on((m) => {
  if (m.method === "Network.responseReceived") {
    const { requestId, response } = m.params;
    responses.set(requestId, { url: response.url, status: response.status, bytes: 0 });
  } else if (m.method === "Network.loadingFinished") {
    const r = responses.get(m.params.requestId);
    if (r) r.bytes = m.params.encodedDataLength;
  } else if (m.method === "Network.loadingFailed" && !m.params.canceled) {
    failures.push(`${m.params.errorText} (${responses.get(m.params.requestId)?.url ?? m.params.requestId})`);
  } else if (m.method === "Runtime.exceptionThrown") {
    failures.push(`page error: ${m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text}`);
  }
});

let code = 0;
try {
  await browser.send("Network.enable");
  await browser.send("Runtime.enable");
  await browser.send("Page.enable");
  const url = `${origin}${BASE}/${DUEL}`;
  console.log(`smoke: ${url}`);
  await browser.send("Page.navigate", { url });
  const clickBegin = `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Begin the duel')); if(!b) return false; b.click(); return true})()`;
  await until("the duel's introduction", () => browser.evaluate(clickBegin), 30_000);
  const t0 = Date.now();
  const state = await until("the duel to start", () =>
    browser.evaluate(`(()=>{
      if ([...document.querySelectorAll('button')].some((b) => b.textContent === 'Retry')) return 'stalled';
      if (!document.querySelector('[role=status]') && document.querySelector('[aria-label$=" hits"]')) return 'started';
      return false})()`),
  );
  const ms = Date.now() - t0;
  await sleep(1500); // let anything requested as the duel starts arrive
  const all = [...responses.values()];
  const bad = all.filter((r) => r.status >= 400);
  // Colour pages are WebP on a desktop and KTX2 on a phone (pages.ts colourFormat); normal maps KTX2.
  const pages = all.filter((r) => /\/atlases\/.+\.(ktx2|webp)(\?|$)/.test(r.url) && r.status === 200);
  const bytes = all.reduce((a, r) => a + r.bytes, 0);
  if (state === "stalled") failures.push("the loading screen stalled or failed (it offers Retry)");
  for (const r of bad) failures.push(`HTTP ${r.status} ${r.url.replace(origin, "")}`);
  if (pages.length === 0) failures.push("no atlas pages loaded: the duel started without its rendered art (no WebGL?)");
  console.log(`smoke: Begin → duel ${ms} ms; ${all.length} requests, ${(bytes / 1048576).toFixed(1)} MB; ${pages.length} atlas pages`);
} catch (e) {
  failures.push(e.message);
} finally {
  browser.close();
  server.close();
}
if (failures.length) {
  code = 1;
  console.error(`smoke: FAILED\n  ${[...new Set(failures)].join("\n  ")}`);
} else console.log("smoke: ok");
process.exit(code);
