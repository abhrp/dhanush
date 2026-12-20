"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ARCHERS, HEROES, isHero, type HeroId } from "@/game/data/archers";
import { ANJALIKA, ASTRA, ASTRAS, astrasAt, newAt, opponentKit, type AstraId, type KitEntry } from "@/game/data/astras";
import { difficultyFor } from "@/game/data/difficulty";
import { BATTLEFIELD, JOURNEYS, sentences } from "@/game/data/duels";
import { cueAt, voiceLine } from "@/game/data/voice";
import { Narrator } from "@/game/engine/narrator";
import { atlasUrl, isTimeOfDay, sceneAtlases, sceneOf, type TimeOfDay } from "@/game/data/art";
import { MUSIC_CREDIT, TRACKS, type TrackName } from "@/game/data/music";
import { asset } from "@/game/engine/assets";
import { rate, remaining } from "@/game/engine/eta";
import { atlasLoadItems } from "@/game/assets/pages";
import { FallbackRenderer } from "@/game/duel/render/fallback";
import { DEFAULT_GRAPHICS, loadGraphics, type Graphics } from "@/game/duel/render/quality";
import type { WebglRenderer } from "@/game/duel/render/webgl";
import { createDuelGame, type BloodLevel, type DuelEvent, type DuelGame, type DuelStats } from "@/game/duel/game";
import { GROUND_Y, LOCAL, STAGE_H, STAGE_W, aimPointOf, shoulderOf, type Side } from "@/game/duel/layout";
import { SOUND_LENGTH, playSound, type SoundName, type SoundSink } from "@/game/duel/sfx";
import { FieldBed } from "@/game/duel/ambience";
import { warmAstraTitles } from "@/game/duel/render/astras";
import { isControl } from "@/game/engine/input";
import { DUCK_UNDER, Hoofbeats, LATE_SAMPLES, playRecorded, RECORDED, SAMPLE_FILES, type SampleName } from "@/game/duel/recorded";
import { SampleBank } from "@/game/engine/samples";
import { powerUnder, rulesFor, type DuelRules } from "@/game/duel/rules";
import { MAX_SPEED, TEAM_SIZE } from "@/game/duel/sim";
import { solveAim } from "@/game/duel/ballistics";
import { AudioEngine, FULL_VOLUME, type VolumeGroup, type Volumes } from "@/game/engine/audio";
import { Engine } from "@/game/engine/engine";
import { Music } from "@/game/engine/music";
import { AssetLoader, type LoadItem } from "@/game/engine/loader";
import { load, save } from "@/game/engine/storage";
import styles from "./DuelScreen.module.css";
import { LoadingSpinner } from "./LoadingSpinner";
import { PerfOverlay, type PerfSample } from "./PerfOverlay";
import { Portrait } from "./Portrait";
import { SettingsPanel } from "./SettingsPanel";

type Status = "choose" | "intro" | "playing" | "paused" | "over";

const LEVELS = 10;

/** Loading shorter than this shows no spinner (no flicker on fast connections). */
const SPINNER_DELAY_MS = 300;
/** Once shown, the spinner stays at least this long. */
const SPINNER_MIN_MS = 400;
/** After this long, offer starting with the simple art (the rendered art swaps in when it arrives). */
const OFFER_SKIP_MS = 3000;
/** After this long without finishing, offer Retry too. */
const STALL_MS = 15000;

/** Dev overrides from the URL: ?hero=karna&slot=1..10&seed=123, ?art=0 for the drawn look in art duels. */
type RendererPref = "webgl" | "canvas";

function urlOverrides(): { hero?: HeroId; slot?: number; seed?: number; renderer?: string; art: boolean; light?: TimeOfDay } {
  const q = new URLSearchParams(window.location.search);
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
  const hero = q.get("hero") ?? "";
  return { hero: isHero(hero) ? hero : undefined, slot: num("slot"), seed: num("seed"), renderer: q.get("renderer") ?? undefined, art: q.get("art") !== "0", light: isTimeOfDay(q.get("light")) ? (q.get("light") as TimeOfDay) : undefined };
}

/** Highest duel unlocked in a hero's journey (Arjuna inherits the old single save). */
function savedLevel(hero: HeroId): number {
  const legacy = hero === "arjuna" ? load("level", 1) : 1;
  return Math.max(1, Math.min(LEVELS, load(`level:${hero}`, legacy)));
}

/** WebGL renderers rebuilt after lost contexts, at most, per page; then the canvas look stays. */
const REBUILDS = 2;
/** How long after a lost context the WebGL renderer is rebuilt. */
const REBUILD_AFTER_MS = 1500;

export default function DuelScreen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** Holds the WebGL canvas, under the 2D one (when the WebGL renderer is on). */
  const glHostRef = useRef<HTMLDivElement>(null);
  const [webgl, setWebgl] = useState(false);
  const webglRef = useRef<WebglRenderer | null>(null);
  const [graphics, setGraphics] = useState<Graphics>(DEFAULT_GRAPHICS);
  /** Which renderer the player wants; null until read from storage. */
  const [rendererPref, setRendererPref] = useState<RendererPref | null>(null);
  // WebGL renderers built so far: a lost context (a GPU reset, a phone
  // reclaiming memory) falls back to the canvas look at once, then a new
  // WebGL renderer is tried, at most REBUILDS times a page.
  const [glRun, setGlRun] = useState(0);
  /**
   * Whether the duel's rendered art is wanted: WebGL is the chosen renderer.
   * PixiJS may still be downloading, so this, not whether WebGL is up yet,
   * decides what Begin waits for and what the intro prefetches.
   */
  const artWanted = rendererPref === "webgl";
  const artWantedRef = useRef(false);
  /** Settles once the WebGL renderer is up or has fallen back to canvas (Begin waits for it when art is wanted). */
  const [rendererReady] = useState(() => {
    let settle = () => {};
    const promise = new Promise<void>((r) => (settle = r));
    return { promise, settle: () => settle() };
  });
  useEffect(() => {
    artWantedRef.current = artWanted;
  }, [artWanted]);
  const engineRef = useRef<Engine<DuelEvent> | null>(null);
  const gameRef = useRef<DuelGame | null>(null);
  const [status, setStatus] = useState<Status>("choose");
  // While the introduction is read: the HUD's astra titles shaped once, off screen (G8.4).
  useEffect(() => {
    if (status !== "intro") return;
    const t = window.setTimeout(() => warmAstraTitles([...ASTRAS, ANJALIKA]), 300);
    return () => window.clearTimeout(t);
  }, [status]);

  const [score, setScore] = useState({ player: 0, enemy: 0 });
  const [horses, setHorses] = useState({ player: TEAM_SIZE, enemy: TEAM_SIZE });
  const [result, setResult] = useState<{ winner: Side; felledBy: AstraId | null; stats: DuelStats } | null>(null);
  const [muted, setMuted] = useState(false);
  const [kit, setKit] = useState<KitEntry[]>([]);
  const [chosen, setChosen] = useState<AstraId | null>(null);
  /** The hero whose journey is being played. */
  const [heroId, setHeroId] = useState<HeroId>("arjuna");
  const heroRef = useRef<HeroId>("arjuna");
  useEffect(() => {
    heroRef.current = heroId;
  }, [heroId]);
  /** Level being played, and the highest level unlocked in this journey (saved). */
  const [level, setLevel] = useState(1);
  const [unlocked, setUnlocked] = useState(1);
  const levelRef = useRef(1);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);
  const duel = JOURNEYS[heroId][level - 1];
  const rules = rulesFor(duel);
  const hero = ARCHERS[duel.player];
  const foe = ARCHERS[duel.opponent];
  const [musicOn, setMusicOn] = useState(true);
  const [blood, setBlood] = useState<BloodLevel>("full");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const audioRef = useRef<AudioEngine | null>(null);
  const musicRef = useRef<Music<TrackName> | null>(null);
  const samplesRef = useRef<SampleBank<SampleName> | null>(null);
  const narratorRef = useRef<Narrator | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const [reduceFlashes, setReduceFlashes] = useState(false);
  const [volumes, setVolumes] = useState<Volumes>(FULL_VOLUME);
  /** The sentence of the narration being spoken (null when silent), and whether it is speaking. */
  const [spoken, setSpoken] = useState<number | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const hoofbeatsRef = useRef<Hoofbeats | null>(null);
  const bedRef = useRef<FieldBed | null>(null);
  const loaderRef = useRef<AssetLoader | null>(null);
  /** The pending duel start while its assets load (null when none). */
  const [loading, setLoading] = useState<{
    shown: boolean;
    progress: number | null;
    /** What is left and about how long ("1.2 MB left · about 4 s"). */
    detail: string;
    offerSkip: boolean;
    stalled: boolean;
    failed: boolean;
    art: boolean;
  } | null>(null);
  const loadTicket = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const audio = new AudioEngine();
    audioRef.current = audio;
    const savedVolumes = { ...FULL_VOLUME, ...load<Partial<Volumes>>("volumes", {}) };
    audio.setVolumes(savedVolumes);
    setVolumes(savedVolumes);
    const url = urlOverrides();
    const savedHero = load<string | null>("hero", null);
    const first = url.hero ?? (savedHero && isHero(savedHero) ? savedHero : null);
    // Returning players go straight to their journey's next duel; newcomers choose an archer.
    const saved = savedLevel(first ?? "arjuna");
    setUnlocked(Math.max(saved, url.slot ?? 1));
    setLevel(url.slot ?? saved);
    setHeroId(first ?? "arjuna");
    setStatus(first ? "intro" : "choose");
    const savedBlood = load<BloodLevel>("blood", "full");
    setBlood(savedBlood);
    // Players who ask their system for less motion start with flashes reduced.
    const savedCalm = load("reduceFlashes", window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    setReduceFlashes(savedCalm);
    setGraphics(loadGraphics(load<unknown>("graphics", null), load<unknown>("quality", null)));
    const loader = new AssetLoader();
    loaderRef.current = loader;
    const music = new Music(audio, TRACKS, loader);
    music.setEnabled(load("music", true));
    setMusicOn(music.isEnabled);
    musicRef.current = music;
    narratorRef.current = new Narrator(audio, loader);
    setVoiceOn(load("voice", true));
    // Recorded sounds where there are any (else the synth), and each chariot's hoofbeats.
    const samples = new SampleBank<SampleName>(SAMPLE_FILES, loader, LATE_SAMPLES);
    samplesRef.current = samples;
    const hoofbeats = new Hoofbeats(samples);
    hoofbeatsRef.current = hoofbeats;
    // The field's ambience and each chariot's wheels, synthesized.
    const bed = new FieldBed();
    bedRef.current = bed;
    const sound: SoundSink = {
      play(name, pan) {
        const o = audio.output;
        if (!o || audio.isMuted) return;
        if (!playRecorded(samples, name, o.ctx, o.out, pan)) playSound(name, o.ctx, o.out, pan);
        const duck = DUCK_UNDER[name];
        if (duck !== undefined) audio.duckFor(duck, SOUND_LENGTH[name]);
      },
      hooves(side, speed, pan, team) {
        const ctx = audio.musicOutput?.ctx;
        if (ctx) hoofbeats.update(side, audio.isMuted || team === 0 ? 0 : speed, pan, ctx, audio.output?.out ?? null, team);
        if (ctx) bed.wheels(side, audio.isMuted ? 0 : speed, pan, ctx);
      },
      field(light, wind) {
        const ctx = audio.musicOutput?.ctx;
        if (ctx) bed.update(light, wind, ctx, audio.isMuted ? null : (audio.output?.out ?? null));
      },
    };
    const game = createDuelGame({ duel: JOURNEYS.arjuna[0], sound, blood: savedBlood, reduceFlashes: savedCalm });
    const engine = new Engine(canvas, game, {
      width: STAGE_W,
      height: STAGE_H,
      onEvent: (e) => {
        if (e.type === "score") setScore({ player: e.player, enemy: e.enemy });
        if (e.type === "horse") setHorses((h) => ({ ...h, [e.side]: e.left }));
        if (e.type === "astras") {
          setKit(e.kit);
          setChosen(e.selected);
        }
        if (e.type === "end") {
          if (e.winner === "player") {
            // Winning opens the next level.
            const next = Math.min(LEVELS, levelRef.current + 1);
            setUnlocked((u) => {
              const n = Math.max(u, next);
              save(`level:${heroRef.current}`, n);
              return n;
            });
          }
          engine.pause();
          audio.stopAll(0.4); // let the death call fade, not cut
          bed.stop(audio.musicOutput?.ctx); // its sources end with the round's bus
          setResult({ winner: e.winner, felledBy: e.felledBy, stats: e.stats });
          setStatus("over");
        }
      },
    });
    gameRef.current = game;
    engineRef.current = engine;
    game.configure({ showHitboxes: new URLSearchParams(window.location.search).has("hitboxes"), realArt: url.art, light: url.light });

    setRendererPref(url.renderer === "canvas" || url.renderer === "webgl" ? url.renderer : load<RendererPref>("renderer", "webgl"));
    return () => {
      game.setRenderer(new FallbackRenderer()); // release the GPU
      engine.destroy();
      audio.close();
      engineRef.current = null;
      gameRef.current = null;
      audioRef.current = null;
      musicRef.current = null;
      hoofbeatsRef.current?.stop();
      bedRef.current?.stop();
      bedRef.current = null;
      narratorRef.current?.stop();
      narratorRef.current = null;
      hoofbeatsRef.current = null;
    };
  }, []);

  // The WebGL renderer (the default). PixiJS loads only when it is used; if
  // WebGL2 is missing, fails to start or the GPU context is lost, the canvas
  // renderer stays in place.
  useEffect(() => {
    const game = gameRef.current;
    const host = glHostRef.current;
    if (rendererPref !== "webgl" || !game || !host) return;
    let disposed = false;
    const gl = document.createElement("canvas"); // one per run: React may mount twice in development
    gl.className = styles.glCanvas;
    host.appendChild(gl);
    let rebuild: number | undefined;
    const fallBack = () => {
      webglRef.current = null;
      game.setRenderer(new FallbackRenderer());
      setWebgl(false);
      rendererReady.settle();
    };
    const lost = () => {
      fallBack();
      if (!disposed && glRun < REBUILDS) rebuild = window.setTimeout(() => setGlRun((n) => n + 1), REBUILD_AFTER_MS);
    };
    void (async () => {
      const { createWebglRenderer } = await import("@/game/duel/render/webgl");
      const r = await createWebglRenderer(gl, lost, loadGraphics(load<unknown>("graphics", null), load<unknown>("quality", null)), canvasRef.current ?? gl);
      if (!r) return rendererReady.settle();
      if (disposed) return r.destroy();
      const { loadAtlas } = await import("@/game/duel/render/webgl/atlas");
      r.setAtlasLoader((name) => loadAtlas(atlasUrl(name), loaderRef.current ?? new AssetLoader()));
      game.setRenderer(r);
      webglRef.current = r;
      setWebgl(true);
      rendererReady.settle();
      // Pipeline check: ?atlas=test-chariot (&pass=normal) shows a packed atlas on both chariots.
      const q = new URLSearchParams(window.location.search);
      const atlasName = q.get("atlas");
      if (atlasName && /^[a-z0-9-]+$/.test(atlasName)) {
        const pass = q.get("pass") === "normal" ? "normal" : "beauty";
        loadAtlas(`/atlases/${atlasName}/${atlasName}.json`, loaderRef.current ?? new AssetLoader(), "auto", undefined, ["beauty", pass])
          .then((atlas) => (disposed ? atlas.destroy() : r.showTestAtlas(atlas, pass)))
          .catch((e: unknown) => console.warn(`Atlas ${atlasName}:`, e));
      }
    })();
    return () => {
      disposed = true;
      window.clearTimeout(rebuild);
      if (webglRef.current) fallBack();
      gl.remove();
    };
  }, [rendererPref, rendererReady, glRun]);

  // Browsers allow audio only after a gesture: the first click or key press
  // anywhere starts the narration theme behind Sanjaya's telling.
  const [audioReady, setAudioReady] = useState(false);
  useEffect(() => {
    const wake = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.setMuted(load("muted", false));
      audio.unlock();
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
      __duel: () => gameRef.current?.debug(),
      __webgl: () => webglRef.current,
      __loadAtlas: async (url: string, format?: "ktx2" | "webp" | "png") => {
        const { loadAtlas } = await import("@/game/duel/render/webgl/atlas");
        const atlas = await loadAtlas(url, loaderRef.current ?? new AssetLoader(), format);
        const names = Object.keys(atlas.manifest.frames);
        const t = atlas.frame(names[0]);
        const out = { frames: names.length, format: t.source.format, size: [t.source.pixelWidth, t.source.pixelHeight], mips: t.source.mipLevelCount, orig: [t.orig.width, t.orig.height], anchor: [t.defaultAnchor?.x, t.defaultAnchor?.y] };
        atlas.destroy();
        return out;
      },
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

  const line = voiceLine(heroId, level, duel.narration);
  const lineFile = line?.file;

  /** Speak the duel's introduction (audio must be unlocked), captioning each sentence as it goes. */
  const speak = useCallback(() => {
    const n = narratorRef.current;
    const l = voiceLine(heroRef.current, levelRef.current, JOURNEYS[heroRef.current][levelRef.current - 1].narration);
    if (!n || !l) return;
    setSpeaking(true);
    void n.play(l.file, (t) => {
      if (t === null) {
        setSpeaking(false);
        setSpoken(null);
      } else setSpoken(cueAt(l.cues, t));
    });
  }, []);

  const hush = useCallback(() => {
    narratorRef.current?.stop();
    setSpeaking(false);
    setSpoken(null);
  }, []);

  // Sanjaya speaks each introduction as it appears, once the browser allows sound.
  useEffect(() => {
    if (status !== "intro" || !voiceOn || !audioReady || muted || !lineFile) return;
    speak();
    return hush;
  }, [status, voiceOn, audioReady, muted, lineFile, speak, hush]);

  /** The intro's play button: unlock audio if need be (a click allows it) and speak, or stop. */
  const toggleVoice = useCallback(() => {
    if (narratorRef.current?.speaking) return hush();
    const a = audioRef.current;
    if (!a) return;
    if (!audioReady) {
      const m = load("muted", false);
      setMuted(m);
      a.setMuted(m);
      a.unlock();
      setAudioReady(true);
      if (load("voice", true) && !m) return; // the effect above speaks once audio is ready
    }
    speak();
  }, [audioReady, speak, hush]);

  const chooseVolume = useCallback((group: VolumeGroup, level: number) => {
    setVolumes((v) => {
      const next = { ...v, [group]: level };
      save("volumes", next);
      audioRef.current?.setVolumes(next);
      return next;
    });
  }, []);

  const chooseFlashes = useCallback((on: boolean) => {
    setReduceFlashes(on);
    save("reduceFlashes", on);
    gameRef.current?.configure({ reduceFlashes: on });
  }, []);

  const chooseVoice = useCallback(
    (on: boolean) => {
      setVoiceOn(on);
      save("voice", on);
      if (!on) hush();
    },
    [hush],
  );

  const toggleMusic = useCallback(() => {
    setMusicOn((on) => {
      musicRef.current?.setEnabled(!on);
      save("music", !on);
      return !on;
    });
  }, []);

  /** Start the duel at once (its assets are loaded, or the player chose not to wait). */
  const begin = useCallback((at?: number) => {
    loadTicket.current++;
    setLoading(null);
    audioRef.current?.newRound();
    const lvl = at ?? levelRef.current;
    levelRef.current = lvl;
    setLevel(lvl);
    gameRef.current?.configure({ duel: JOURNEYS[heroRef.current][lvl - 1], slot: lvl, seed: urlOverrides().seed });
    setScore({ player: 0, enemy: 0 });
    setHorses({ player: TEAM_SIZE, enemy: TEAM_SIZE });
    setKit([]);
    setChosen(null);
    setResult(null);
    setStatus("playing");
    engineRef.current?.start();
    canvasRef.current?.focus();
  }, []);

  const chooseBlood = useCallback((level: BloodLevel) => {
    setBlood(level);
    save("blood", level);
    gameRef.current?.configure({ blood: level });
  }, []);

  /**
   * Begin pressed: wake audio (this is a user gesture), load what the duel
   * needs, then start. A spinner appears only if loading takes a while.
   */
  const start = useCallback(
    (at?: number) => {
      const m = load("muted", false);
      setMuted(m);
      audioRef.current?.setMuted(m);
      audioRef.current?.unlock();
      audioRef.current?.resume();
      setAudioReady(true);

      const loader = loaderRef.current;
      const ctx = audioRef.current?.musicOutput?.ctx;
      if (ctx) void samplesRef.current?.load(ctx);
      // The duel waits for its sounds (small), not for the score: the battle
      // music (several MB) is fetched after the art and sounds (see the intro's
      // prefetch), or when the duel starts, and fades in once it is decoded.
      const sounds: LoadItem[] = (samplesRef.current?.paths ?? []).map((path) => ({ path }));
      // Rendered art (WebGL only): the duel's atlas pages.
      const lvl = at ?? levelRef.current;
      const scene = sceneOf(JOURNEYS[heroRef.current][lvl - 1], urlOverrides().art, urlOverrides().light);
      const atlases = artWantedRef.current ? sceneAtlases(scene).map(atlasUrl) : [];
      if (!loader || (sounds.length === 0 && atlases.length === 0)) return begin(at);
      const ticket = ++loadTicket.current;
      const live = () => loadTicket.current === ticket;
      let shownAt = 0;
      setLoading({ shown: false, progress: null, detail: "", offerSkip: false, stalled: false, failed: false, art: atlases.length > 0 });
      const showTimer = setTimeout(() => {
        if (!live()) return;
        shownAt = performance.now();
        setLoading((l) => l && { ...l, shown: true });
      }, SPINNER_DELAY_MS);
      const skipTimer = setTimeout(() => live() && setLoading((l) => l && { ...l, offerSkip: true }), OFFER_SKIP_MS);
      const stallTimer = setTimeout(() => live() && setLoading((l) => l && { ...l, stalled: true }), STALL_MS);
      // Speed from the first progress report on (files already in hand count as loaded at the start).
      let first: { loaded: number; at: number } | null = null;
      const finish = (go: boolean) => {
        clearTimeout(showTimer);
        clearTimeout(skipTimer);
        clearTimeout(stallTimer);
        if (!live() || !go) return;
        const wait = shownAt ? Math.max(0, SPINNER_MIN_MS - (performance.now() - shownAt)) : 0;
        setTimeout(() => live() && begin(at), wait);
      };
      atlasLoadItems(atlases, loader)
        .then((pages) =>
          loader.loadAll([...sounds, ...pages], (p) => {
            if (!live()) return;
            const now = performance.now();
            first ??= { loaded: p.loaded, at: now };
            const detail = remaining(p.loaded, p.total, rate(first.loaded, p.loaded, first.at, now));
            setLoading((l) => l && { ...l, progress: p.total ? p.loaded / p.total : null, detail });
          }),
        )
        // With the art in, wait for the renderer too (PixiJS may still be on its
        // way) and for it to build the textures, so the duel opens with its art
        // rather than swapping it in.
        .then(() => (atlases.length ? rendererReady.promise.then(() => webglRef.current?.prepare(scene)) : undefined))
        .then(
          () => finish(true),
          () => {
            clearTimeout(showTimer);
            clearTimeout(skipTimer);
            clearTimeout(stallTimer);
            if (live()) setLoading((l) => l && { ...l, shown: true, failed: true });
          },
        );
    },
    [begin, rendererReady],
  );

  /** For the perf overlay and benchmarks (window.__perf with ?perf). */
  const perfSample = useCallback((): PerfSample | null => {
    const engine = engineRef.current;
    if (!engine) return null;
    const gl = webglRef.current;
    const d = gameRef.current?.debug();
    const q = gl?.qualityState;
    gl?.countDrawCalls();
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return {
      ...engine.stats.summary(),
      renderer: gl ? "webgl" : "canvas",
      quality: q ? `${q.setting === "auto" ? `auto→${q.tier}` : q.tier} ×${q.scale} @${q.res.toFixed(2)}` : undefined,
      drawCalls: gl?.lastDrawCalls,
      particles: d?.particles,
      arrows: d?.arrows,
      heapMb: mem ? mem.usedJSHeapSize / 1048576 : undefined,
    };
  }, []);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("astratest")) return;
    // Dev only: loose any astra from either side straight at the other's heart, for captures.
    Object.assign(window, {
      __astra: (id: AstraId, side: Side = "player") => {
        const sim = gameRef.current?.debug().sim;
        if (!sim) return false;
        const me = sim.fighters[side];
        const foe = sim.fighters[side === "player" ? "enemy" : "player"];
        const s = shoulderOf(side, me.x);
        const h = aimPointOf(foe.side, foe.x);
        me.nock = 0;
        return sim.fire(side, solveAim(s.x, s.y, h.x, h.y, MAX_SPEED, sim.air) ?? 0, MAX_SPEED, id);
      },
      // Both sides loose an astra at once, to meet in the air (captures of clashes and the cataclysm).
      __meet: (mine: AstraId = "brahma", his: AstraId = mine) => {
        const w = window as unknown as { __astra(id: AstraId, side: Side): boolean };
        return w.__astra(mine, "player") && w.__astra(his, "enemy");
      },
      // Set how many strikes a side has landed (captures of the long duel, rules.ts).
      __strikes: (side: Side, n: number) => {
        const sim = gameRef.current?.debug().sim;
        if (sim) sim.fighters[side].score = n;
      },
      // An ordinary arrow into the middle of the foe's team (captures of horses falling, I4).
      __team: (side: Side = "player") => {
        const sim = gameRef.current?.debug().sim;
        if (!sim) return false;
        const me = sim.fighters[side];
        const foe = sim.fighters[side === "player" ? "enemy" : "player"];
        const s = shoulderOf(side, me.x);
        const mid = (LOCAL.horses.x0 + LOCAL.horses.x1) / 2;
        me.nock = 0;
        return sim.fire(side, solveAim(s.x, s.y, foe.x + foe.facing * mid, GROUND_Y - 40, 900, sim.air) ?? 0, 900);
      },
      // Keep the duel going between filmed astras.
      __astraReset: () => {
        const sim = gameRef.current?.debug().sim;
        if (sim && !sim.winner) for (const f of Object.values(sim.fighters)) Object.assign(f, { score: 0, stun: 0, disarm: 0 });
      },
      // The mix (G7): each sound rendered offline as the game plays it (recorded layers where loaded,
      // else the synth), and its loudness: RMS over the part above -50 dB, in dBFS.
      __mix: async () => {
        const out: Record<string, { dB: number; recorded: boolean }> = {};
        for (const name of Object.keys(SOUND_LENGTH) as SoundName[]) {
          const ctx = new OfflineAudioContext(1, Math.ceil(44100 * (SOUND_LENGTH[name] + 0.5)), 44100);
          const bank = samplesRef.current;
          const recorded = !!bank && !!RECORDED[name]?.every((l) => bank.get(l.sample));
          if (!bank || !playRecorded(bank, name, ctx, ctx.destination, 0, () => 0.5)) playSound(name, ctx, ctx.destination, 0, 0);
          const data = (await ctx.startRendering()).getChannelData(0);
          let sum = 0;
          let n = 0;
          for (const x of data) {
            if (Math.abs(x) <= 0.00316) continue;
            sum += x * x;
            n++;
          }
          out[name] = { dB: n ? Math.round(10 * Math.log10(sum / n) * 10) / 10 : -120, recorded };
        }
        return out;
      },
    });
  }, []);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("perf")) return;
    Object.assign(window, {
      __perf: perfSample,
      __perfReset: () => engineRef.current?.stats.reset(),
    });
  }, [perfSample]);

  const chooseRenderer = useCallback((r: RendererPref) => {
    setRendererPref(r);
    save("renderer", r);
  }, []);

  const chooseGraphics = useCallback((g: Graphics) => {
    setGraphics(g);
    save("graphics", g);
    webglRef.current?.setGraphics(g);
  }, []);

  // The settings' live readout: what is drawn now, and how fast.
  const graphicsReadout = useCallback(() => {
    const q = webglRef.current?.qualityState;
    if (!q) return null;
    const fps = q.fps ? `, ${Math.round(q.fps)} fps` : "";
    return `Drawing at ${q.width} × ${q.height}, ${Math.round(q.scale * 100)}%, ${q.tier} effects${fps}`;
  }, []);

  // In a duel, a HUD button pressed with the mouse gives focus back to the
  // stage, so Space draws the bow again rather than pressing the button.
  const backToStage = () => {
    if (status === "playing") canvasRef.current?.focus();
  };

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
      // Enter on a focused button presses that button (Begin, Fight again,
      // Settings); anywhere else it begins, restarts or resumes the duel.
      const enter = e.code === "Enter" && !isControl(e.target);
      if (settingsOpen) return; // the settings dialog handles its own keys
      if (status === "playing" && pauseKey) pause();
      else if (status === "paused" && (pauseKey || enter)) resume();
      else if ((status === "intro" || status === "over") && enter) start();
      else if (status === "intro" && e.code === "Backspace") setStatus("choose");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, start, pause, resume, settingsOpen]);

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

  // Production: a service worker keeps the game's versioned files for good
  // (public/sw.js), so a repeat visit loads them at once. ?nosw removes it.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    if (new URLSearchParams(window.location.search).has("nosw")) {
      void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
      void caches?.keys().then((ks) => ks.forEach((k) => void caches.delete(k)));
      return;
    }
    navigator.serviceWorker.register(asset("/sw.js"), { scope: asset("/") }).catch(() => {});
  }, []);

  // While the introduction is read (or heard), fetch what Begin will wait for:
  // the duel's atlas pages, the recorded sounds and the KTX2 transcoder. The
  // loader shares each file, so Begin picks up whatever is in flight or done
  // slow connection it does not hold up the art. Behind the choice of archers,
  // only the art of the duel shown there.
  useEffect(() => {
    if ((status !== "intro" && status !== "choose") || rendererPref === null) return;
    const loader = loaderRef.current;
    if (!loader) return;
    const atlases = artWanted ? sceneAtlases(sceneOf(duel, urlOverrides().art, urlOverrides().light)).map(atlasUrl) : [];
    const timer = setTimeout(() => {
      // (after the intro has painted)
      const art = atlases.length ? atlasLoadItems(atlases, loader).then((items) => loader.loadAll(items)) : Promise.resolve();
      if (status === "choose") return void art.catch(() => {});
      const sounds = (samplesRef.current?.paths ?? []).map((path) => loader.fetch(path));
      // The transcoder is fetched by PixiJS's worker: warm the browser's cache for it.
      if (atlases.length) for (const f of ["libktx.js", "libktx.wasm"]) void fetch(asset(`/transcoders/ktx/${f}`)).catch(() => {});
      void Promise.allSettled([art, ...sounds]).then(() => {
        if (load("music", true)) musicRef.current?.preload("battle");
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [status, duel, artWanted, rendererPref]);

  // Behind the choice of archers and each duel's introduction, the two chariots
  // that are about to meet. Their art may still be on its way: until it is in,
  // the field stays veiled rather than showing the drawn look for a moment.
  const [unveiled, setUnveiled] = useState<typeof duel | null>(null);
  const beforeDuel = status === "choose" || status === "intro";
  useEffect(() => {
    if (!beforeDuel || rendererPref === null) return;
    gameRef.current?.configure({ duel, slot: level });
    engineRef.current?.preview();
    let live = true;
    const show = () => {
      if (live) setUnveiled(duel);
    };
    const { art, light } = urlOverrides();
    const ready = artWanted ? rendererReady.promise.then(() => webglRef.current?.prepare(sceneOf(duel, art, light))) : Promise.resolve();
    ready.then(show, show); // art that fails to load leaves the drawn look
    return () => {
      live = false;
    };
  }, [beforeDuel, duel, level, artWanted, rendererPref, rendererReady]);

  /** Show the next duel's narration before it starts: each opponent has his own story. */
  const setNextIntro = (n: number) => {
    setLevel(n);
    setStatus("intro");
  };

  return (
    <div className={styles.frame}>
      <div ref={glHostRef} className={styles.glHost} hidden={!webgl} aria-hidden />
      <PerfOverlay sample={perfSample} />
      <canvas
        ref={canvasRef}
        className={`${styles.canvas} ${webgl ? styles.overlayCanvas : ""}`}
        tabIndex={0}
        aria-label="Duel"
      />
      {beforeDuel && <div className={`${styles.veil} ${unveiled === duel ? styles.veilLifted : ""}`} aria-hidden />}

      {status !== "intro" && status !== "choose" && (
        <div className={styles.hud}>
          <Tally name={hero.name} hits={score.player} rules={rules} horses={horses.player} side="left" />
          <div className={styles.hudButtons}>
            {status === "playing" && (
              <button className={styles.pauseButton} onClick={pause} aria-label="Pause">
                ❚❚
              </button>
            )}
            <button
              className={`${styles.pauseButton} ${musicOn ? "" : styles.off}`}
              onClick={() => {
                toggleMusic();
                backToStage();
              }}
              aria-label={musicOn ? "Music off" : "Music on"}
              aria-pressed={musicOn}
            >
              ♫
            </button>
            <button
              className={styles.pauseButton}
              onClick={() => {
                toggleMute();
                backToStage();
              }}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? "🔇" : "🔊"}
            </button>
            <button
              className={styles.pauseButton}
              onClick={() => {
                if (status === "playing") pause();
                setSettingsOpen(true);
              }}
              aria-label="Settings"
            >
              ⚙
            </button>
          </div>
          <Tally name={foe.name} hits={score.enemy} rules={rules} horses={horses.enemy} side="right" />
        </div>
      )}

      {status === "playing" && kit.length > 0 && (
        <div className={styles.astraBar} role="toolbar" aria-label="Astras">
          {kit.map((k, i) => {
            const def = ASTRA[k.id];
            return (
              <button
                key={k.id}
                className={`${styles.astra} ${chosen === k.id ? styles.astraOn : ""} ${k.answers || k.gift ? styles.astraAnswer : ""}`}
                style={{ "--astra": def.color, "--astra-glow": def.glow } as React.CSSProperties}
                disabled={!k.ready}
                aria-pressed={chosen === k.id}
                title={`${def.name} (${def.deity}): ${powerUnder(rules, def)}`}
                onClick={() => {
                  gameRef.current?.selectAstra(k.id);
                  canvasRef.current?.focus();
                }}
              >
                <span className={styles.astraKey}>{(i + 1) % 10}</span>
                <span className={styles.astraName}>{def.id[0].toUpperCase() + def.id.slice(1)}</span>
                <span className={styles.astraUses}>{k.ready ? "●".repeat(k.left) : k.reason}</span>
              </button>
            );
          })}
        </div>
      )}

      {status === "playing" && (
        <div className={styles.drive}>
          <DriveButton label="Drive left" dir={-1} game={gameRef} stranded={horses.player === 0} />
          <DriveButton label="Drive right" dir={1} game={gameRef} stranded={horses.player === 0} />
        </div>
      )}

      {(status === "choose" || status === "intro") && (
        <button className={`${styles.pauseButton} ${styles.gear}`} onClick={() => setSettingsOpen(true)} aria-label="Settings">
          ⚙
        </button>
      )}

      {loading?.shown && (
        <LoadingSpinner
          label="Preparing the field…"
          progress={loading.progress}
          detail={loading.detail}
          offerSkip={loading.offerSkip}
          stalled={loading.stalled}
          failed={loading.failed}
          art={loading.art}
          onRetry={() => start()}
          onSkip={() => begin()}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          blood={blood}
          onBlood={chooseBlood}
          graphics={graphics}
          onGraphics={chooseGraphics}
          readout={graphicsReadout}
          webgl={webgl}
          renderer={rendererPref ?? "webgl"}
          onRenderer={chooseRenderer}
          voice={voiceOn}
          onVoice={chooseVoice}
          reduceFlashes={reduceFlashes}
          onReduceFlashes={chooseFlashes}
          volumes={volumes}
          onVolume={chooseVolume}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {status === "choose" && (
        <div className={styles.overlay}>
          <p className={styles.kicker}>{BATTLEFIELD}</p>
          <h1 className={styles.title}>Choose your archer</h1>
          <p className={styles.chooseNote}>
            Each walks his own road through the war: ten duels against the greatest archers of the other army.
          </p>
          <div className={styles.heroes}>
            {HEROES.map((id) => {
              const a = ARCHERS[id];
              const done = savedLevel(id) - 1;
              return (
                <button
                  key={id}
                  className={`${styles.heroCard} ${id === heroId ? styles.heroOn : ""}`}
                  style={{ "--robe": a.robe, "--banner": a.banner, "--trim": a.trim } as React.CSSProperties}
                  onClick={() => {
                    const saved = savedLevel(id);
                    save("hero", id);
                    setHeroId(id);
                    setUnlocked(saved);
                    setLevel(saved);
                    setStatus("intro");
                  }}
                >
                  <Portrait id={id} />
                  <span className={styles.heroName}>{a.name}</span>
                  <span className={styles.heroDeva} lang="sa">{a.devanagari}</span>
                  <span className={styles.heroArmy}>{a.army === "pandava" ? "Pandava" : "Kaurava"}</span>
                  <span className={styles.heroBlurb}>{a.blurb}</span>
                  <span className={styles.heroProgress}>{done > 0 ? `${done} of ${LEVELS} duels won` : "Journey not begun"}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {status === "intro" && (
        <div className={styles.overlay}>
          <p className={styles.kicker}>
            {hero.name}&apos;s journey · Duel {level}: {duel.title} · {BATTLEFIELD}
            {duel.day ? `, day ${duel.day}` : ""}
          </p>
          <div className={styles.portraits}>
            <Portrait id={heroId} large />
            <h1 className={styles.title}>
              {hero.name} <span className={styles.vs}>vs</span> {foe.name}
            </h1>
            <Portrait id={duel.opponent} large facing="left" />
          </div>
          <p className={styles.devanagari} lang="sa">
            {hero.devanagari} · {foe.devanagari}
          </p>
          <blockquote className={`${styles.narration} ${speaking ? styles.speaking : ""}`}>
            {sentences(duel.narration).map((s, i) => (
              <span key={i} className={i === spoken ? styles.spoken : undefined}>
                {s}{" "}
              </span>
            ))}
            <cite>
              Sanjaya
              {line && (
                <button
                  className={styles.hear}
                  onClick={toggleVoice}
                  aria-label={speaking ? "Stop the narration" : "Hear Sanjaya speak"}
                >
                  {speaking ? "■ Stop" : "▶ Hear"}
                </button>
              )}
            </cite>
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
              {rules.warded === "enemy" ? (
                <>
                  One strike in {rules.strikesPerBlood} draws blood, and no arrow can fell {foe.name}: only the{" "}
                  <b>Brahmastra</b>. He wins with {rules.hitsToWin} strikes on you.
                </>
              ) : (
                <>
                  Strike {foe.name}&apos;s body {rules.hitsToWin} times before he strikes you.
                </>
              )}
            </li>
            <li>
              <b>Astras:</b> press <b>{astrasAt(level).length >= 10 ? "1–9, 0" : astrasAt(level).length > 1 ? `1–${astrasAt(level).length}` : "1"}</b> or tap one, draw fully, and hold the
              arrow&apos;s path on his heart until the mantra completes. Then release.
            </li>
          </ul>
          <div className={styles.levels} role="group" aria-label="Level">
            <span className={styles.levelsLabel}>Level</span>
            {Array.from({ length: LEVELS }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                className={`${styles.level} ${n === level ? styles.levelOn : ""}`}
                disabled={n > unlocked}
                aria-pressed={n === level}
                aria-label={n > unlocked ? `Level ${n} (locked)` : `Level ${n}`}
                title={n > unlocked ? "Win the duel before to open this one" : `vs ${ARCHERS[JOURNEYS[heroId][n - 1].opponent].name}`}
                onClick={() => setLevel(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <AstraList level={level} rules={rules} />
          <FoeAstras level={level} name={foe.name} />
          <div className={styles.resultButtons}>
            {/* Focus lands here, so Enter (or Space) begins, as Enter did before. */}
            <button className={styles.button} onClick={() => start()} autoFocus>
              Begin the duel
            </button>
            <button className={styles.buttonQuiet} onClick={() => setStatus("choose")}>
              Choose another archer
            </button>
          </div>
          <p className={styles.credits}>{MUSIC_CREDIT}</p>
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
              ? result.felledBy
                ? `${hero.name} fells ${foe.name} with the ${ASTRA[result.felledBy].name}.`
                : `${hero.name} strikes ${foe.name} ${rules.hitsToWin} times and takes the day.`
              : result.felledBy
                ? `${foe.name} fells ${hero.name} with the ${ASTRA[result.felledBy].name}. Meet it with your own, and try again.`
                : `${foe.name} strikes ${hero.name} ${rules.hitsToWin} times. Steady your hand and try again.`}
          </p>
          <dl className={styles.stats}>
            <dt>Arrows loosed</dt>
            <dd>{result.stats.shots}</dd>
            <dt>Hits</dt>
            <dd>{result.stats.hits}</dd>
            <dt>Accuracy</dt>
            <dd>{result.stats.shots ? Math.min(100, Math.round((100 * result.stats.hits) / result.stats.shots)) : 0}%</dd>
            <dt>Hits taken</dt>
            <dd>{result.stats.taken}</dd>
            <dt>Time</dt>
            <dd>{Math.round(result.stats.seconds)}s</dd>
          </dl>
          {won && level < LEVELS && (
            <p className={styles.unlock}>
              Next: {ARCHERS[JOURNEYS[heroId][level].opponent].name}, “{JOURNEYS[heroId][level].title}”
              {newAt(level + 1).length > 0 && (
                <>
                  {" "}
                  · new astras: {newAt(level + 1).map((a) => `${a.devanagari} ${a.name}`).join(", ")}
                </>
              )}
            </p>
          )}
          {won && level === LEVELS && (
            <p className={styles.unlock}>{hero.name}&apos;s journey through the war is complete.</p>
          )}
          <div className={styles.resultButtons}>
            {won && level < LEVELS && (
              <button className={styles.button} onClick={() => setNextIntro(level + 1)}>
                Next duel
              </button>
            )}
            <button className={won && level < LEVELS ? styles.buttonQuiet : styles.button} onClick={() => start()}>
              {won ? "Fight again" : "Retry"}
            </button>
            <button className={styles.buttonQuiet} onClick={() => setStatus("choose")}>
              Choose another archer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The astras open at a level, new ones marked. */
function AstraList({ level, rules }: { level: number; rules: DuelRules }) {
  const list = astrasAt(level);
  if (!list.length) return null;
  return (
    <ul className={styles.astraList} aria-label="Astras at this level">
      {list.map((a) => (
        <li key={a.id} style={{ "--astra": a.color } as React.CSSProperties} title={`${a.lore}\n\n${powerUnder(rules, a)}`}>
          <span className={styles.astraDeva} lang="sa">{a.devanagari}</span> {a.name}
          {a.unlock === level && <em> new</em>}
          <small>{powerUnder(rules, a)}</small>
        </li>
      ))}
    </ul>
  );
}

/** What the opponent can call on at this level. */
function FoeAstras({ level, name }: { level: number; name: string }) {
  const kit = opponentKit(level, difficultyFor(level).astras);
  if (!kit.attacks.length) return null;
  const names = kit.attacks.map((id) => ASTRA[id].name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return (
    <p className={styles.foeAstras} title="Strike him while he invokes to break his mantra, or answer with a counter-astra.">
      {name} wields {list}, and counters yours.
    </p>
  );
}

/** Hold-to-drive button for touch screens. */
function DriveButton({
  label,
  dir,
  game,
  stranded,
}: {
  label: string;
  dir: number;
  game: React.RefObject<DuelGame | null>;
  /** All his horses have fallen: the buttons stay (to read the state) but dim. */
  stranded: boolean;
}) {
  const stop = () => game.current?.setMove(0);
  return (
    <button
      className={`${styles.driveButton} ${stranded ? styles.driveStranded : ""}`}
      aria-label={stranded ? `${label} (stranded: no horses)` : label}
      aria-disabled={stranded}
      // For touch: keyboards drive with A D or the arrows, and a click must
      // not leave focus here, where Space would no longer draw the bow.
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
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

function Tally({ name, hits, rules, horses, side }: { name: string; hits: number; rules: DuelRules; horses: number; side: "left" | "right" }) {
  // A mark per strike that draws blood; in a longer duel each fills, from its foot up, with the strikes that lead to it.
  const { hitsToWin, strikesPerBlood: every } = rules;
  return (
    <div className={`${styles.tally} ${side === "right" ? styles.tallyRight : ""}`}>
      <span className={styles.tallyName}>{name}</span>
      <span className={styles.pips} role="img" aria-label={`${hits} of ${hitsToWin} hits`}>
        {Array.from({ length: hitsToWin / every }, (_, i) => {
          const full = Math.min(1, Math.max(0, hits / every - i));
          return (
            <span
              key={i}
              className={full === 1 ? styles.pipOn : styles.pip}
              style={full > 0 && full < 1 ? { backgroundImage: `linear-gradient(315deg, var(--accent) ${full * 100}%, transparent ${full * 100}%)` } : undefined}
            />
          );
        })}
        {every > 1 && <span className={styles.strikes}>{hits}/{hitsToWin}</span>}
      </span>
      {/* His team: a mark per horse, dimmed as they fall (the opponent's hits on them, sim.ts HORSE_GRACE). */}
      <span className={styles.team} role="img" aria-label={horses > 0 ? `${horses} of ${TEAM_SIZE} horses` : "All his horses have fallen: the chariot is stranded"}>
        {Array.from({ length: TEAM_SIZE }, (_, i) => (
          <span key={i} className={i < horses ? styles.horse : styles.horseLost} />
        ))}
        {horses === 0 && <span className={styles.stranded}>stranded</span>}
      </span>
    </div>
  );
}
