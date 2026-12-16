"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createDodgeGame } from "@/game/dodge/dodge";
import { Engine } from "@/game/engine/engine";
import { KEYS } from "@/game/engine/input";
import { load, save } from "@/game/engine/storage";
import type { GameEvent } from "@/game/engine/types";
import styles from "./GameCanvas.module.css";

const WIDTH = 960;
const HEIGHT = 540;

type Status = "menu" | "playing" | "paused" | "over";

// Best score lives in localStorage. useSyncExternalStore keeps the server
// render (0) and the first client render consistent, avoiding hydration errors.
const bestListeners = new Set<() => void>();
let bestCache: number | null = null;
const bestScore = {
  get: () => (bestCache ??= load("best", 0)),
  set(value: number) {
    bestCache = value;
    save("best", value);
    bestListeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    bestListeners.add(listener);
    return () => bestListeners.delete(listener);
  },
};

export default function GameCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [status, setStatus] = useState<Status>("menu");
  const [score, setScore] = useState(0);
  const best = useSyncExternalStore(bestScore.subscribe, bestScore.get, () => 0);

  // Mount the engine once. It runs outside React; React only draws overlays.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onEvent = (e: GameEvent) => {
      if (e.type === "score") setScore(e.score);
      if (e.type === "gameover") {
        engineRef.current?.pause();
        setStatus("over");
        if (e.score > bestScore.get()) bestScore.set(e.score);
      }
    };
    const engine = new Engine(canvas, createDodgeGame(), { width: WIDTH, height: HEIGHT, onEvent });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const start = useCallback(() => {
    setScore(0);
    setStatus("playing");
    engineRef.current?.start();
    canvasRef.current?.focus();
  }, []);

  const pause = useCallback(() => {
    engineRef.current?.pause();
    setStatus("paused");
  }, []);

  const resume = useCallback(() => {
    engineRef.current?.resume();
    setStatus("playing");
    canvasRef.current?.focus();
  }, []);

  // Menu keys: confirm to start/restart/resume, Esc/P to toggle pause.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const confirm = (KEYS.CONFIRM as readonly string[]).includes(e.code);
      const pauseKey = (KEYS.PAUSE as readonly string[]).includes(e.code);
      if (status === "playing" && pauseKey) pause();
      else if (status === "paused" && (pauseKey || confirm)) resume();
      else if ((status === "menu" || status === "over") && confirm) start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, start, pause, resume]);

  // Auto-pause when the tab is hidden or the window loses focus.
  useEffect(() => {
    if (status !== "playing") return;
    const onHide = () => {
      if (document.hidden || !document.hasFocus()) pause();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", onHide);
    };
  }, [status, pause]);

  return (
    <div className={styles.frame}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        tabIndex={0}
        aria-label="Game canvas"
      />

      <div className={styles.hud}>
        <span>Score {score}</span>
        <span>Best {best}</span>
        {status === "playing" && (
          <button className={styles.hudButton} onClick={pause} aria-label="Pause">
            ❚❚
          </button>
        )}
      </div>

      {status !== "playing" && (
        <div className={styles.overlay}>
          {status === "menu" && (
            <>
              <h1 className={styles.title}>Dhanush</h1>
              <p>Dodge the falling arrows.</p>
              <p className={styles.hint}>← → / A D to move · drag on touch · Esc to pause</p>
              <button className={styles.button} onClick={start}>Play</button>
            </>
          )}
          {status === "paused" && (
            <>
              <h2 className={styles.title}>Paused</h2>
              <button className={styles.button} onClick={resume}>Resume</button>
            </>
          )}
          {status === "over" && (
            <>
              <h2 className={styles.title}>Game over</h2>
              <p>
                Score {score}
                {score > 0 && score >= best ? " · new best!" : ""}
              </p>
              <button className={styles.button} onClick={start}>Play again</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
