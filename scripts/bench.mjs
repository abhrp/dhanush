#!/usr/bin/env node
/**
 * Renderer benchmark: plays scripted duels in headless Chrome and reports
 * frame-time percentiles for each renderer and quality.
 *
 *   npm run build && npm run bench
 *   npm run bench -- --seconds 30 --configs canvas,webgl:low,webgl:high --dpr 2
 *
 * Serves ./out itself. Uses Chrome from $CHROME (or the usual macOS path)
 * with GPU flags and the frame-rate cap off, so frame time is the cost of a
 * frame. Headless numbers are indicative only: compare runs on the same
 * machine, not against a real display. Writes bench.json.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const SECONDS = Number(args.seconds ?? 20);
const CONFIGS = (args.configs ?? "canvas,webgl:low,webgl:medium,webgl:high,webgl:ultra").split(",");
const SLOT = Number(args.slot ?? 10);
const DPR = Number(args.dpr ?? 1);
const OUT_DIR = "out";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9400 + Math.floor(Math.random() * 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(join(OUT_DIR, "index.html"))) {
  console.error("No build in ./out: run `npm run build` first.");
  process.exit(1);
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2",
  ".svg": "image/svg+xml", ".ktx2": "image/ktx2", ".txt": "text/plain" };
const server = createServer((req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  let file = join(OUT_DIR, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
}).listen(PORT);

const profile = mkdtempSync(join(tmpdir(), "dhanush-bench-"));
const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT + 1}`, `--user-data-dir=${profile}`,
  "--autoplay-policy=no-user-gesture-required", "--window-size=1280,720", "--hide-scrollbars",
  "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-frame-rate-limit", `--force-device-scale-factor=${DPR}`, "about:blank",
], { stdio: "ignore" });

let ws;
let id = 0;
const pending = new Map();
const send = (method, params = {}) =>
  new Promise((res) => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
const js = async (expression) =>
  (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
const mouse = (type, x, y) =>
  send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT + 1}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error("Chrome did not start (set $CHROME?)");
}

async function run(config) {
  // renderer:effects[:resolution], e.g. webgl:ultra:4k (a fixed resolution, so the render scale can't adapt mid-run).
  const [renderer, quality = "auto", resolution = "auto"] = config.split(":");
  const graphics = { resolution, scale: 1, effects: quality, grain: "auto" };
  await js(`localStorage.setItem("dhanush:graphics", JSON.stringify(${JSON.stringify(graphics)})); localStorage.setItem("dhanush:music", "false")`);
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/?hero=arjuna&slot=${SLOT}&seed=7&renderer=${renderer}&perf` });
  await sleep(2500);
  await js(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Begin"))?.click()`);
  await sleep(1500);
  const rect = await js(`(() => { const r = document.querySelector("canvas[tabindex]").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; })()`);
  const k = rect.w / 960;
  const at = (x, y) => [rect.x + x * k, rect.y + y * k];
  await js(`window.__perfReset?.()`);
  const end = Date.now() + SECONDS * 1000;
  let rounds = 1;
  let peakParticles = 0;
  let peakDraws = 0;
  while (Date.now() < end) {
    // Fire a full draw, aimed roughly at the foe, with a little variety.
    const [x0, y0] = at(300, 300);
    await mouse("mousePressed", x0, y0);
    const pull = 120 + Math.random() * 40;
    for (let i = 1; i <= 6; i++) {
      const [x, y] = at(300 - pull * (i / 6), 300 + (30 + Math.random() * 20) * (i / 6));
      await mouse("mouseMoved", x, y);
      await sleep(60);
    }
    const [x1, y1] = at(300 - pull, 345);
    await mouse("mouseReleased", x1, y1);
    await sleep(500);
    const s = await js(`window.__perf?.()`);
    if (s) {
      peakParticles = Math.max(peakParticles, s.particles ?? 0);
      peakDraws = Math.max(peakDraws, s.drawCalls ?? 0);
    }
    // Duel over: start the next round so the clock keeps running.
    const again = await js(`(() => { const b = [...document.querySelectorAll("button")].find((b) => /Again|Next|Begin|Fight/.test(b.textContent)); if (b) { b.click(); return true; } return false; })()`);
    if (again) {
      rounds++;
      await sleep(1200);
    }
  }
  const s = await js(`window.__perf?.()`);
  return { config, rounds, ...s, peakParticles, peakDraws };
}

const results = [];
try {
  ws = new WebSocket(await connect());
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    }
  });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/` });
  await sleep(1500);
  const gpu = await js(`(() => { const g = document.createElement("canvas").getContext("webgl2"); const d = g?.getExtension("WEBGL_debug_renderer_info"); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g ? "webgl2" : "none"; })()`);
  console.log(`GPU: ${gpu}; ${SECONDS} s per config, duel ${SLOT}, device pixel ratio ${DPR}\n`);
  for (const c of CONFIGS) {
    process.stdout.write(`${c.padEnd(14)} `);
    const r = await run(c);
    results.push(r);
    console.log(
      `${String(r.renderer).padEnd(6)} avg ${r.avgMs?.toFixed(2)} ms  p95 ${r.p95Ms}  p99 ${r.p99Ms}  max ${Math.round(r.maxMs)}  ` +
        `long ${r.longFrames}/${r.frames}  draws≤${r.peakDraws}  particles≤${r.peakParticles}  ${r.quality ?? ""}`,
    );
  }
  writeFileSync("bench.json", JSON.stringify({ gpu, seconds: SECONDS, slot: SLOT, dpr: DPR, date: new Date().toISOString(), results }, null, 2));
} finally {
  chrome.kill();
  server.close();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
