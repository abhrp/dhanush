"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ARCHERS } from "@/game/data/archers";
import { FIRST_DUEL } from "@/game/data/duels";
import { createDuelGame, type DuelEvent, type DuelGame, type DuelStats } from "@/game/duel/game";
import { STAGE_H, STAGE_W, type Side } from "@/game/duel/layout";
import { HITS_TO_WIN } from "@/game/duel/sim";
import { Engine } from "@/game/engine/engine";
import styles from "./DuelScreen.module.css";

type Status = "intro" | "playing" | "paused" | "over";

const duel = FIRST_DUEL;
const hero = ARCHERS[duel.player];
const foe = ARCHERS[duel.opponent];

/** Dev overrides from the URL: ?slot=1..10&seed=123 */
function urlOverrides(): { slot?: number; seed?: number } {
  const q = new URLSearchParams(window.location.search);
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
  return { slot: num("slot"), seed: num("seed") };
}

export default function DuelScreen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine<DuelEvent> | null>(null);
  const gameRef = useRef<DuelGame | null>(null);
  const [status, setStatus] = useState<Status>("intro");
  const [score, setScore] = useState({ player: 0, enemy: 0 });
  const [result, setResult] = useState<{ winner: Side; stats: DuelStats } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = createDuelGame({ duel });
    const engine = new Engine(canvas, game, {
      width: STAGE_W,
      height: STAGE_H,
      onEvent: (e) => {
        if (e.type === "score") setScore({ player: e.player, enemy: e.enemy });
        if (e.type === "end") {
          engine.pause();
          setResult({ winner: e.winner, stats: e.stats });
          setStatus("over");
        }
      },
    });
    gameRef.current = game;
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
      gameRef.current = null;
    };
  }, []);

  const start = useCallback(() => {
    gameRef.current?.configure(urlOverrides());
    setScore({ player: 0, enemy: 0 });
    setResult(null);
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

  // Enter starts / restarts / resumes; Esc or P toggles pause. (Space is the bow.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const pauseKey = e.code === "Escape" || e.code === "KeyP";
      const enter = e.code === "Enter";
      if (status === "playing" && pauseKey) pause();
      else if (status === "paused" && (pauseKey || enter)) resume();
      else if ((status === "intro" || status === "over") && enter) start();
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

  const won = result?.winner === "player";

  return (
    <div className={styles.frame}>
      <canvas ref={canvasRef} className={styles.canvas} tabIndex={0} aria-label="Duel" />

      {status !== "intro" && (
        <div className={styles.hud}>
          <Tally name={hero.name} hits={score.player} side="left" />
          {status === "playing" && (
            <button className={styles.pauseButton} onClick={pause} aria-label="Pause">
              ❚❚
            </button>
          )}
          <Tally name={foe.name} hits={score.enemy} side="right" />
        </div>
      )}

      {status === "playing" && (
        <div className={styles.drive}>
          <DriveButton label="Drive left" dir={-1} game={gameRef} />
          <DriveButton label="Drive right" dir={1} game={gameRef} />
        </div>
      )}

      {status === "intro" && (
        <div className={styles.overlay}>
          <p className={styles.kicker}>
            Duel {duel.slot} · {duel.setting}
          </p>
          <h1 className={styles.title}>
            {hero.name} <span className={styles.vs}>vs</span> {foe.name}
          </h1>
          <p className={styles.devanagari}>
            {hero.devanagari} · {foe.devanagari}
          </p>
          <blockquote className={styles.narration}>
            {duel.narration}
            <cite>Sanjaya</cite>
          </blockquote>
          <ul className={styles.controls}>
            <li>
              <b>Drag back</b> and release to loose an arrow. Pull further for more power.
            </li>
            <li>
              Or hold <b>Space</b> to draw, aim with <b>↑ ↓</b>, release to shoot.
            </li>
            <li>
              Drive the chariot with <b>A D</b> or <b>← →</b> to dodge his arrows.
            </li>
            <li>
              Strike {foe.name}&apos;s body {HITS_TO_WIN} times before he strikes you.
            </li>
          </ul>
          <button className={styles.button} onClick={start}>
            Begin the duel
          </button>
        </div>
      )}

      {status === "paused" && (
        <div className={styles.overlay}>
          <h2 className={styles.title}>Paused</h2>
          <button className={styles.button} onClick={resume}>
            Resume
          </button>
        </div>
      )}

      {status === "over" && result && (
        <div className={styles.overlay}>
          <h2 className={`${styles.title} ${won ? styles.victory : styles.defeat}`}>
            {won ? "Victory" : "Defeat"}
          </h2>
          <p>
            {won
              ? `${hero.name} strikes ${foe.name} ${HITS_TO_WIN} times and takes the day.`
              : `${foe.name} strikes ${hero.name} ${HITS_TO_WIN} times. Steady your hand and try again.`}
          </p>
          <dl className={styles.stats}>
            <dt>Arrows loosed</dt>
            <dd>{result.stats.shots}</dd>
            <dt>Hits</dt>
            <dd>{result.stats.hits}</dd>
            <dt>Accuracy</dt>
            <dd>{result.stats.shots ? Math.round((100 * result.stats.hits) / result.stats.shots) : 0}%</dd>
            <dt>Hits taken</dt>
            <dd>{result.stats.taken}</dd>
            <dt>Time</dt>
            <dd>{Math.round(result.stats.seconds)}s</dd>
          </dl>
          <button className={styles.button} onClick={start}>
            {won ? "Fight again" : "Retry"}
          </button>
        </div>
      )}
    </div>
  );
}

/** Hold-to-drive button for touch screens. */
function DriveButton({
  label,
  dir,
  game,
}: {
  label: string;
  dir: number;
  game: React.RefObject<DuelGame | null>;
}) {
  const stop = () => game.current?.setMove(0);
  return (
    <button
      className={styles.driveButton}
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        game.current?.setMove(dir);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      {dir < 0 ? "◀" : "▶"}
    </button>
  );
}

function Tally({ name, hits, side }: { name: string; hits: number; side: "left" | "right" }) {
  return (
    <div className={`${styles.tally} ${side === "right" ? styles.tallyRight : ""}`}>
      <span className={styles.tallyName}>{name}</span>
      <span className={styles.pips} aria-label={`${hits} of ${HITS_TO_WIN} hits`}>
        {Array.from({ length: HITS_TO_WIN }, (_, i) => (
          <span key={i} className={i < hits ? styles.pipOn : styles.pip} />
        ))}
      </span>
    </div>
  );
}
