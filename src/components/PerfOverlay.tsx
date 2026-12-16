"use client";

import { useEffect, useState } from "react";
import styles from "./DuelScreen.module.css";

export interface PerfSample {
  fps: number;
  avgMs: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  longFrames: number;
  frames: number;
  updateMs: number;
  renderMs: number;
  renderer: string;
  quality?: string;
  drawCalls?: number;
  particles?: number;
  arrows?: number;
  heapMb?: number;
}

/**
 * Frame time, percentiles, draw calls and counts, refreshed twice a second.
 * Shown with ?perf in the URL, or toggled with F3.
 */
export function PerfOverlay({ sample }: { sample: () => PerfSample | null }) {
  const [on, setOn] = useState(false);
  const [s, setS] = useState<PerfSample | null>(null);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).has("perf");
    const t = window.setTimeout(() => setOn(fromUrl), 0);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "F3") return;
      e.preventDefault();
      setOn((v) => !v);
    };
    window.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", key);
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setS(sample()), 500);
    return () => window.clearInterval(id);
  }, [on, sample]);

  if (!on || !s) return null;
  const n = (x: number | undefined, d = 1) => (x === undefined ? "–" : x.toFixed(d));
  return (
    <pre className={styles.perf} aria-hidden>
      {`${n(s.fps, 0)} fps  ${s.renderer}${s.quality ? ` ${s.quality}` : ""}
frame avg ${n(s.avgMs)}  p95 ${s.p95Ms}  p99 ${s.p99Ms}  max ${n(s.maxMs, 0)} ms
long ${s.longFrames}/${s.frames}  update ${n(s.updateMs, 2)}  render ${n(s.renderMs, 2)} ms
draws ${s.drawCalls ?? "–"}  particles ${s.particles ?? "–"}  arrows ${s.arrows ?? "–"}${s.heapMb ? `  heap ${n(s.heapMb, 0)} MB` : ""}`}
    </pre>
  );
}
