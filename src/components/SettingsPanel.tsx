"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BloodLevel } from "@/game/duel/game";
import type { Graphics, Grain, Quality, Resolution } from "@/game/duel/render/quality";
import type { VolumeGroup, Volumes } from "@/game/engine/audio";
import styles from "./DuelScreen.module.css";

/** What Tab can reach inside the dialog. */
const FOCUSABLE = "button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";

const VOLUME_SLIDERS: { group: VolumeGroup; label: string }[] = [
  { group: "master", label: "Master" },
  { group: "music", label: "Music" },
  { group: "effects", label: "Effects" },
  { group: "voice", label: "Narrator" },
];

const VOICE_CHOICES: { value: boolean; label: string; hint: string }[] = [
  { value: true, label: "Spoken", hint: "Sanjaya speaks each duel's introduction" },
  { value: false, label: "Text only", hint: "Read it yourself; a button still plays it" },
];

const BLOOD_CHOICES: { value: BloodLevel; label: string; hint: string }[] = [
  { value: "full", label: "Full", hint: "Sprays, wounds and stains on the ground" },
  { value: "low", label: "Low", hint: "A little dark spray, no pools or stains" },
  { value: "off", label: "Off", hint: "Dust and a glint of armour instead" },
];

const FLASH_CHOICES: { value: boolean; label: string; hint: string }[] = [
  { value: false, label: "Full", hint: "Astras light up the whole field and shake it" },
  { value: true, label: "Reduced", hint: "Soft tints instead of bright flashes; little shaking" },
];

const QUALITY_CHOICES: { value: Quality; label: string; hint: string }[] = [
  { value: "auto", label: "Auto", hint: "Adjusts to keep the duel smooth" },
  { value: "low", label: "Low", hint: "No glow, grading or lighting; for older devices" },
  { value: "medium", label: "Medium", hint: "Glow, colour grading and lighting" },
  { value: "high", label: "High", hint: "Adds vignette and film grain" },
  { value: "ultra", label: "Ultra", hint: "Smoothest glow; for fast GPUs" },
];

const RESOLUTION_CHOICES: { value: Resolution; label: string }[] = [
  { value: "auto", label: "Auto (by effects and speed)" },
  { value: "1080p", label: "1080p" },
  { value: "1440p", label: "1440p" },
  { value: "4k", label: "4K" },
  { value: "native", label: "Native (every screen pixel)" },
];

const GRAIN_CHOICES: { value: Grain; label: string }[] = [
  { value: "auto", label: "Auto (off above 1440p)" },
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

const RENDERERS: { value: "webgl" | "canvas"; label: string; hint: string }[] = [
  { value: "webgl", label: "WebGL", hint: "Full effects, on the graphics card" },
  { value: "canvas", label: "Simple", hint: "No post-processing; for very old devices" },
];

/** Player settings, saved in the browser. */
export function SettingsPanel({
  blood,
  onBlood,
  graphics,
  onGraphics,
  readout,
  webgl,
  renderer,
  onRenderer,
  voice,
  onVoice,
  reduceFlashes,
  onReduceFlashes,
  volumes,
  onVolume,
  onClose,
}: {
  blood: BloodLevel;
  onBlood: (level: BloodLevel) => void;
  graphics: Graphics;
  onGraphics: (g: Graphics) => void;
  /** What is being drawn now ("Drawing at 3840 × 2160, 100%, 60 fps"), or null without WebGL. */
  readout: () => string | null;
  /** Graphics settings apply only to the WebGL renderer. */
  webgl: boolean;
  renderer: "webgl" | "canvas";
  onRenderer: (r: "webgl" | "canvas") => void;
  voice: boolean;
  onVoice: (on: boolean) => void;
  reduceFlashes: boolean;
  onReduceFlashes: (on: boolean) => void;
  volumes: Volumes;
  onVolume: (group: VolumeGroup, level: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setDrawing(readout());
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [readout]);
  const set = (change: Partial<Graphics>) => onGraphics({ ...graphics, ...change });
  // Focus goes back to what opened the panel (the Settings button) when it
  // closes. Taken at the first render, before autoFocus moves it to Done;
  // given back on closing rather than in an effect's cleanup, which React's
  // development double-mount would also run, just after autoFocus.
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  const close = useCallback(() => {
    onClose();
    opener?.focus?.();
  }, [onClose, opener]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        e.stopPropagation();
        close();
      } else if (e.code === "Tab" && dialog.current) {
        // A modal dialog: Tab and Shift+Tab go round its own controls.
        const stops = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
          (el) => !(el instanceof HTMLInputElement && el.type === "radio" && !el.checked),
        );
        const [first, last] = [stops[0], stops[stops.length - 1]];
        const at = document.activeElement;
        if (!first) return;
        if (!dialog.current.contains(at) || (e.shiftKey ? at === first : at === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close]);


  return (
    <div className={styles.settingsBackdrop} onClick={close}>
      <div
        ref={dialog}
        className={styles.settings}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="settings-title" className={styles.settingsTitle}>
          Settings
        </h2>
        <fieldset className={styles.settingsGroup}>
          <legend>Blood</legend>
          {BLOOD_CHOICES.map((c) => (
            <label key={c.value} className={`${styles.choice} ${blood === c.value ? styles.choiceOn : ""}`}>
              <input
                type="radio"
                name="blood"
                value={c.value}
                checked={blood === c.value}
                onChange={() => onBlood(c.value)}
              />
              <span className={styles.choiceLabel}>{c.label}</span>
              <span className={styles.choiceHint}>{c.hint}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.settingsGroup}>
          <legend>Volume</legend>
          {VOLUME_SLIDERS.map((v) => (
            <label key={v.group} className={styles.slider}>
              <span className={styles.choiceLabel}>{v.label}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(volumes[v.group] * 100)}
                onChange={(e) => onVolume(v.group, Number(e.target.value) / 100)}
                aria-valuetext={`${Math.round(volumes[v.group] * 100)}%`}
              />
              <span className={styles.sliderValue} aria-hidden>
                {Math.round(volumes[v.group] * 100)}%
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.settingsGroup}>
          <legend>Narration</legend>
          {VOICE_CHOICES.map((c) => (
            <label key={c.label} className={`${styles.choice} ${voice === c.value ? styles.choiceOn : ""}`}>
              <input type="radio" name="voice" checked={voice === c.value} onChange={() => onVoice(c.value)} />
              <span className={styles.choiceLabel}>{c.label}</span>
              <span className={styles.choiceHint}>{c.hint}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.settingsGroup}>
          <legend>Flashes</legend>
          {FLASH_CHOICES.map((c) => (
            <label key={c.label} className={`${styles.choice} ${reduceFlashes === c.value ? styles.choiceOn : ""}`}>
              <input
                type="radio"
                name="flashes"
                checked={reduceFlashes === c.value}
                onChange={() => onReduceFlashes(c.value)}
              />
              <span className={styles.choiceLabel}>{c.label}</span>
              <span className={styles.choiceHint}>{c.hint}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.settingsGroup}>
          <legend>Renderer</legend>
          {RENDERERS.map((c) => (
            <label key={c.value} className={`${styles.choice} ${renderer === c.value ? styles.choiceOn : ""}`}>
              <input
                type="radio"
                name="renderer"
                value={c.value}
                checked={renderer === c.value}
                onChange={() => onRenderer(c.value)}
              />
              <span className={styles.choiceLabel}>{c.label}</span>
              <span className={styles.choiceHint}>
                {c.value === "webgl" && renderer === "webgl" && !webgl ? "Not available on this device: using Simple" : c.hint}
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.settingsGroup} disabled={!webgl}>
          <legend>Graphics{webgl ? "" : " (needs WebGL)"}</legend>
          <label className={styles.slider}>
            <span className={styles.choiceLabel}>Resolution</span>
            <select
              className={styles.select}
              value={graphics.resolution}
              onChange={(e) => set({ resolution: e.target.value as Resolution })}
            >
              {RESOLUTION_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.slider}>
            <span className={styles.choiceLabel}>Render scale</span>
            <input
              type="range"
              min={50}
              max={100}
              step={5}
              value={Math.round(graphics.scale * 100)}
              onChange={(e) => set({ scale: Number(e.target.value) / 100 })}
              aria-valuetext={`${Math.round(graphics.scale * 100)}%`}
            />
            <span className={styles.sliderValue} aria-hidden>
              {Math.round(graphics.scale * 100)}%
            </span>
          </label>
          <label className={styles.slider}>
            <span className={styles.choiceLabel}>Film grain</span>
            <select className={styles.select} value={graphics.grain} onChange={(e) => set({ grain: e.target.value as Grain })}>
              {GRAIN_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {webgl && drawing && <p className={styles.readout}>{drawing}</p>}
        </fieldset>
        <fieldset className={styles.settingsGroup} disabled={!webgl}>
          <legend>Effects{webgl ? "" : " (needs WebGL)"}</legend>
          {QUALITY_CHOICES.map((c) => (
            <label key={c.value} className={`${styles.choice} ${graphics.effects === c.value ? styles.choiceOn : ""}`}>
              <input
                type="radio"
                name="effects"
                value={c.value}
                checked={graphics.effects === c.value}
                onChange={() => set({ effects: c.value })}
              />
              <span className={styles.choiceLabel}>{c.label}</span>
              <span className={styles.choiceHint}>{c.hint}</span>
            </label>
          ))}
        </fieldset>
        <button className={styles.button} onClick={close} autoFocus>
          Done
        </button>
      </div>
    </div>
  );
}
