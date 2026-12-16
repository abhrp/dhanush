"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ARCHERS } from "@/game/data/archers";
import { BATTLEFIELD, FIRST_DUEL } from "@/game/data/duels";
import { MUSIC_CREDITS, TRACKS, type TrackName } from "@/game/data/music";
import { createDuelGame, type DuelEvent, type DuelGame, type DuelStats } from "@/game/duel/game";
import { STAGE_H, STAGE_W, type Side } from "@/game/duel/layout";
import { SOUND_LENGTH, playSound, type SoundName, type SoundSink } from "@/game/duel/sfx";
import { HITS_TO_WIN } from "@/game/duel/sim";
import { AudioEngine } from "@/game/engine/audio";
import { Engine } from "@/game/engine/engine";
import { Music } from "@/game/engine/music";
import { load, save } from "@/game/engine/storage";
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
  const [muted, setMuted] = useState(false);
  const [musicOn, setMusicOn] = useState(true);
  const audioRef = useRef<AudioEngine | null>(null);
  const musicRef = useRef<Music<TrackName> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const audio = new AudioEngine();
    audioRef.current = audio;
    const music = new Music(audio, TRACKS);
    music.setEnabled(load("music", true));
    setMusicOn(music.isEnabled);
    musicRef.current = music;
    const sound: SoundSink = {
      play(name, pan) {
        const o = audio.output;
        if (o && !audio.isMuted) playSound(name, o.ctx, o.out, pan);
      },
    };
    const game = createDuelGame({ duel, sound });
    const engine = new Engine(canvas, game, {
      width: STAGE_W,
      height: STAGE_H,
      onEvent: (e) => {
        if (e.type === "score") setScore({ player: e.player, enemy: e.enemy });
        if (e.type === "end") {
          engine.pause();
          audio.stopAll(0.4); // let the death call fade, not cut
          setResult({ winner: e.winner, stats: e.stats });
          setStatus("over");
        }
      },
    });
    gameRef.current = game;
    engineRef.current = engine;
    return () => {
      engine.destroy();
      audio.close();
      engineRef.current = null;
      gameRef.current = null;
      audioRef.current = null;
      musicRef.current = null;
    };
  }, []);

  // Browsers allow audio only after a gesture: the first click or key press
  // anywhere starts the narration theme behind Sanjaya's telling.
  const [audioReady, setAudioReady] = useState(false);
  useEffect(() => {
    const wake = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.setMuted(load("muted", false));
      audio.unlock();
      musicRef.current?.preload("battle");
      setAudioReady(true);
    };
    window.addEventListener("pointerdown", wake, { once: true });
    window.addEventListener("keydown", wake, { once: true });
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, []);

  // The score follows the scene: battle music while fighting, narration otherwise.
  // (While paused the whole AudioContext is suspended.)
  useEffect(() => {
    if (!audioReady) return;
    musicRef.current?.play(status === "playing" || status === "paused" ? "battle" : "narration");
  }, [status, audioReady]);

  // Dev only: render a sound offline and report its level, for automated checks.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    Object.assign(window, {
      __renderSfx: async (name: SoundName, seconds = SOUND_LENGTH[name]) => {
        const rate = 44100;
        const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
        playSound(name, ctx, ctx.destination, 0, 0);
        const data = (await ctx.startRendering()).getChannelData(0);
        let peak = 0;
        let sum = 0;
        let bad = 0;
        let last = 0;
        data.forEach((x, i) => {
          if (!Number.isFinite(x)) bad++;
          peak = Math.max(peak, Math.abs(x));
          sum += x * x;
          if (Math.abs(x) > 0.001) last = i; // about −60 dB
        });
        return { peak, rms: Math.sqrt(sum / data.length), nonFinite: bad, audibleUntil: last / rate };
      },
    });
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      audioRef.current?.setMuted(!m);
      save("muted", !m);
      return !m;
    });
  }, []);

  const toggleMusic = useCallback(() => {
    setMusicOn((on) => {
      musicRef.current?.setEnabled(!on);
      save("music", !on);
      return !on;
    });
  }, []);

  const start = useCallback(() => {
    // A click or key press is a user gesture: the browser now allows audio.
    const m = load("muted", false);
    setMuted(m);
    audioRef.current?.setMuted(m);
    audioRef.current?.unlock();
    audioRef.current?.resume();
    audioRef.current?.newRound();
    setAudioReady(true);
    gameRef.current?.configure(urlOverrides());
    setScore({ player: 0, enemy: 0 });
    setResult(null);
    setStatus("playing");
    engineRef.current?.start();
    canvasRef.current?.focus();
  }, []);

  const pause = useCallback(() => {
    engineRef.current?.pause();
    audioRef.current?.suspend();
    setStatus("paused");
  }, []);

  const resume = useCallback(() => {
    engineRef.current?.resume();
    audioRef.current?.resume();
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
          <div className={styles.hudButtons}>
            {status === "playing" && (
              <button className={styles.pauseButton} onClick={pause} aria-label="Pause">
                ❚❚
              </button>
            )}
            <button
              className={`${styles.pauseButton} ${musicOn ? "" : styles.off}`}
              onClick={toggleMusic}
              aria-label={musicOn ? "Music off" : "Music on"}
              aria-pressed={musicOn}
            >
              ♫
            </button>
            <button className={styles.pauseButton} onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
              {muted ? "🔇" : "🔊"}
            </button>
          </div>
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
            Duel {duel.slot} · {BATTLEFIELD}
            {duel.day ? `, day ${duel.day}` : ""}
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
              <b>Drag back</b>, hold while the bow bends, and release. Pull further for more power.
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
          <p className={styles.credits}>
            Music:{" "}
            {MUSIC_CREDITS.map((c, i) => (
              <span key={c.title}>
                {i > 0 && ", "}“{c.title}”
              </span>
            ))}{" "}
            by Kevin MacLeod (
            <a href="https://incompetech.com" target="_blank" rel="noreferrer">
              incompetech.com
            </a>
            ),{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
          </p>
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
