"use client";

import { useEffect } from "react";
import type { BloodLevel } from "@/game/duel/game";
import styles from "./DuelScreen.module.css";

const BLOOD_CHOICES: { value: BloodLevel; label: string; hint: string }[] = [
  { value: "full", label: "Full", hint: "Sprays, wounds and stains on the ground" },
  { value: "low", label: "Low", hint: "A little dark spray, no pools or stains" },
  { value: "off", label: "Off", hint: "Dust and a glint of armour instead" },
];

/** Player settings, saved in the browser. More arrive with the new renderer. */
export function SettingsPanel({
  blood,
  onBlood,
  onClose,
}: {
  blood: BloodLevel;
  onBlood: (level: BloodLevel) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className={styles.settingsBackdrop} onClick={onClose}>
      <div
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
        <button className={styles.button} onClick={onClose} autoFocus>
          Done
        </button>
      </div>
    </div>
  );
}
