"use client";

import styles from "./DuelScreen.module.css";

/**
 * Shown while a duel's assets download: a ring that fills with the bytes
 * loaded (or turns, while the size is unknown). After a long stall the
 * player may retry or carry on without waiting.
 */
export function LoadingSpinner({
  label,
  progress,
  stalled,
  onRetry,
  onSkip,
}: {
  label: string;
  /** 0–1, or null while the total is unknown. */
  progress: number | null;
  stalled: boolean;
  onRetry: () => void;
  onSkip: () => void;
}) {
  const R = 26;
  const C = 2 * Math.PI * R;
  const pct = progress === null ? null : Math.round(progress * 100);
  return (
    <div className={styles.loading} role="status" aria-live="polite">
      <svg className={progress === null ? styles.spin : undefined} width="72" height="72" viewBox="0 0 72 72" aria-hidden>
        <circle cx="36" cy="36" r={R} className={styles.ringTrack} />
        <circle
          cx="36"
          cy="36"
          r={R}
          className={styles.ringFill}
          strokeDasharray={C}
          strokeDashoffset={progress === null ? C * 0.75 : C * (1 - progress)}
          transform="rotate(-90 36 36)"
        />
      </svg>
      <span className={styles.pulseDot} aria-hidden />
      <p className={styles.loadingLabel}>
        {label}
        {pct !== null && ` ${pct} %`}
      </p>
      {stalled && (
        <div className={styles.resultButtons}>
          <button className={styles.button} onClick={onRetry}>
            Retry
          </button>
          <button className={styles.buttonQuiet} onClick={onSkip}>
            Play without waiting
          </button>
        </div>
      )}
    </div>
  );
}
