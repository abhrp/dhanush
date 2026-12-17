"use client";

import styles from "./DuelScreen.module.css";

/**
 * Shown while a duel's assets download: a ring that fills with the bytes
 * loaded (or turns, while the size is unknown), with what is left and about
 * how long. On a slow connection the player may start at once with the
 * simple art (the rendered art swaps in when it arrives); after a long stall
 * or a failed request they may also retry, and a failure says what it means.
 */
export function LoadingSpinner({
  label,
  progress,
  detail,
  offerSkip,
  stalled,
  failed,
  art,
  onRetry,
  onSkip,
}: {
  label: string;
  /** 0–1, or null while the total is unknown. */
  progress: number | null;
  /** "1.2 MB left · about 4 s", or "". */
  detail: string;
  /** Offer starting without waiting (a slow connection). */
  offerSkip: boolean;
  stalled: boolean;
  failed: boolean;
  /** Whether rendered art is part of the wait (else only sounds). */
  art: boolean;
  onRetry: () => void;
  onSkip: () => void;
}) {
  const R = 26;
  const C = 2 * Math.PI * R;
  const pct = progress === null ? null : Math.round(progress * 100);
  const skip = art ? "Play now (simple art)" : "Play now";
  return (
    <div className={styles.loading} role="status" aria-live="polite">
      <svg className={progress === null && !failed ? styles.spin : undefined} width="72" height="72" viewBox="0 0 72 72" aria-hidden>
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
      {!failed && <span className={styles.pulseDot} aria-hidden />}
      <p className={styles.loadingLabel}>
        {failed
          ? art
            ? "The art couldn't load: you can play with the simple art, or try again."
            : "Some sounds couldn't load: you can play without them, or try again."
          : `${label}${pct !== null ? ` ${pct} %` : ""}`}
      </p>
      {!failed && detail && <p className={styles.loadingDetail}>{stalled ? `Still downloading: ${detail}` : detail}</p>}
      {(offerSkip || stalled || failed) && (
        <div className={styles.resultButtons}>
          {(stalled || failed) && (
            <button className={styles.button} onClick={onRetry}>
              Retry
            </button>
          )}
          <button className={failed ? styles.button : styles.buttonQuiet} onClick={onSkip}>
            {skip}
          </button>
        </div>
      )}
    </div>
  );
}
