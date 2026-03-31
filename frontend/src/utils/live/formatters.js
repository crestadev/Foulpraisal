/**
 * Shared formatting helpers for Live Mode pages and components.
 */

/** Seconds → "Xm Ys" display string. */
export function formatDuration(seconds) {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}m ${s}s`;
}

/** ISO string → readable date with time (includes year). */
export function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

/** ISO string → short date without year. */
export function formatDateShort(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

/** ISO string → full locale string. */
export function formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}
