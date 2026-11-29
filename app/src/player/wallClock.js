/** Format a Date into a 24-hour zero-padded HH:MM wall-clock string. */
export function formatWallTime(date) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** Return milliseconds remaining until the next minute boundary (with a small 50ms cushion). */
export function msUntilNextMinute(nowMs = Date.now()) {
  if (!Number.isFinite(nowMs)) return 60050;
  const remainder = ((nowMs % 60000) + 60000) % 60000;
  const delay = 60000 - remainder + 50;
  return Math.max(50, Math.min(60050, delay));
}

/**
 * Compute estimated wall-clock finish time (HH:MM) for the current media item.
 * Returns null when duration is unknown or less than 30 seconds remain.
 */
export function computeEstimatedEndTime(nowMs, currentTime, duration, speed = 1) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(currentTime)) {
    return null;
  }
  const rate = Math.max(0.25, Number.isFinite(Number(speed)) && Number(speed) > 0 ? Number(speed) : 1);
  const remainingSeconds = (duration - Math.max(0, currentTime)) / rate;
  if (!Number.isFinite(remainingSeconds) || remainingSeconds < 30) return null;
  return formatWallTime(new Date(nowMs + remainingSeconds * 1000));
}
