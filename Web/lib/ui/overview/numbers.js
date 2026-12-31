// Small number helpers the newer Overview widgets share. Pure.

const Z_95 = 1.96;

/** "1 climb", "3 climbs"; `many` for a plural that is not noun + s. @param {number} count @param {string} noun @param {string} [many] */
export function plural(count, noun, many) {
  return `${count} ${count === 1 ? noun : many || `${noun}s`}`;
}

/**
 * Wilson score interval at 95%: how low and how high the true rate may be,
 * so two lucky climbs never outrank fifty steady ones.
 * @param {number} hits @param {number} tries
 * @returns {{ lo: number, hi: number }}
 */
export function wilson(hits, tries) {
  if (tries <= 0) return { lo: 0, hi: 1 };
  const p = hits / tries;
  const z2 = Z_95 * Z_95;
  const denom = 1 + z2 / tries;
  const center = p + z2 / (2 * tries);
  const margin = Z_95 * Math.sqrt((p * (1 - p) + z2 / (4 * tries)) / tries);
  return { lo: Math.max(0, (center - margin) / denom), hi: Math.min(1, (center + margin) / denom) };
}

/** @param {ReadonlyArray<number>} values @returns {number} NaN when empty */
export function median(values) {
  if (values.length === 0) return Number.NaN;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** @param {ReadonlyArray<number>} values @returns {number} NaN when empty */
export function mean(values) {
  return values.length === 0 ? Number.NaN : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** "23:41", "1:02:11"; "" when there is no time. @param {number} seconds */
export function clock(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const s = Math.round(seconds);
  const pad = (n) => String(n).padStart(2, "0");
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(s % 60)}` : `${minutes}:${pad(s % 60)}`;
}

/** "the_kin" -> "The Kin", for a name no table holds. @param {string} slug */
export function titleFromSlug(slug) {
  return String(slug)
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
