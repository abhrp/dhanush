/**
 * What the loading screen says about a download in progress: how much is
 * left and, once the speed is known, about how long it will take.
 */

const MB = 1024 * 1024;

/** Bytes per second since `startedAt` (ms), from bytes loaded then and now; null until there is a second of data. */
export function rate(loadedAtStart: number, loaded: number, startedAt: number, now: number): number | null {
  const seconds = (now - startedAt) / 1000;
  const bytes = loaded - loadedAtStart;
  return seconds >= 1 && bytes > 0 ? bytes / seconds : null;
}

/** "1.2 MB left · about 4 s", "300 KB left", or "" when nothing is known. */
export function remaining(loaded: number, total: number, bytesPerSecond: number | null): string {
  if (total <= 0) return "";
  const left = Math.max(0, total - loaded);
  const size = left >= MB ? `${(left / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(left / 1024))} KB`;
  if (!bytesPerSecond) return `${size} left`;
  const s = Math.ceil(left / bytesPerSecond);
  const time = s < 60 ? `${Math.max(1, s)} s` : `${Math.ceil(s / 60)} min`;
  return `${size} left · about ${time}`;
}
