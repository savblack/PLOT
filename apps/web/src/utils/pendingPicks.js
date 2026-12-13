import { readStorage, writeStorage, removeStorage } from './storage.js';
import { normalizeMediaType } from '@plot/core/media.js';

/**
 * "Pending picks" are the titles a visitor added on the theplot.tv homepage
 * before they had an account (try before sign-up, apps/website/js/try-list.js).
 *
 * The homepage keeps them in its own browser storage, which this host cannot
 * read, so "Save my list" carries them here in the link:
 * /save?picks=movie-603,tv-1399&src=homepage_try. Only the kind and the TMDB id
 * travel; every title is looked up again before it is saved. They wait in
 * localStorage across the signup or sign-in trip, the same way a single pending
 * save does (pendingSave.js), and the app shell saves them once there is an
 * account (usePendingPicks).
 */
const KEY = 'plot_pending_picks';

// A list picked long ago should not quietly save itself days later.
const TTL_MS = 24 * 60 * 60 * 1000; // 24h

/** The most a visitor can hold without an account. */
export const MAX_PENDING_PICKS = 5;

/** The watchlist_saved source for these titles, and the ?src= on the link. */
export const PENDING_PICKS_SOURCE = 'homepage_try';

/**
 * Validate a list of raw picks. One row per TMDB id whatever the kind, because
 * that is how the watchlist is keyed. Returns [] when nothing valid is left.
 * @param {Array<{ tmdb_id: unknown, media_type: unknown }>} raw
 * @returns {Array<{ tmdb_id: number, media_type: 'movie'|'tv' }>}
 */
export function normalizePendingPicks(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const picks = [];
  for (const entry of raw) {
    const id = Number(entry?.tmdb_id);
    const type = normalizeMediaType(entry?.media_type);
    if (!Number.isInteger(id) || id <= 0 || !type || seen.has(id)) continue;
    seen.add(id);
    picks.push({ tmdb_id: id, media_type: type });
    if (picks.length === MAX_PENDING_PICKS) break;
  }
  return picks;
}

/** Read the ?picks= value ("movie-603,tv-1399"). Anything malformed is dropped. */
export function parsePicksParam(value) {
  if (typeof value !== 'string' || !value) return [];
  return normalizePendingPicks(value.split(',').slice(0, 50).map((part) => {
    const match = /^(movie|tv)-(\d{1,10})$/.exec(part.trim());
    return match ? { media_type: match[1], tmdb_id: match[2] } : null;
  }));
}

const emptyTally = () => ({ saved: 0, already_saved: 0, failed: 0 });

function normalizeTally(tally) {
  const count = (n) => (Number.isInteger(n) && n > 0 ? n : 0);
  return { saved: count(tally?.saved), already_saved: count(tally?.already_saved), failed: count(tally?.failed) };
}

/** Store a new list of picks. Returns the normalised list, or null if empty. */
export function writePendingPicks(raw) {
  const picks = normalizePendingPicks(raw);
  if (!picks.length) return null;
  writeStorage(KEY, JSON.stringify({ picks, tally: emptyTally(), ts: Date.now() }));
  return picks;
}

/**
 * Read fresh, valid pending picks (or null). Expired or corrupt entries are
 * cleared. `tally` counts the titles an earlier, interrupted run already
 * settled, so the summary event still adds up.
 * @returns {{ picks: Array<{ tmdb_id: number, media_type: 'movie'|'tv' }>, tally: { saved: number, already_saved: number, failed: number } } | null}
 */
export function readPendingPicks() {
  const raw = readStorage(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const picks = normalizePendingPicks(parsed?.picks);
    if (!picks.length || !parsed.ts || (Date.now() - parsed.ts) > TTL_MS) { clearPendingPicks(); return null; }
    return { picks, tally: normalizeTally(parsed.tally) };
  } catch {
    clearPendingPicks();
    return null;
  }
}

/**
 * Keep the picks a run could not settle (TMDB was rate limiting or offline)
 * for the next load, with the running tally. The 24h clock is not restarted.
 */
export function keepPendingPicks(remaining, tally) {
  const picks = normalizePendingPicks(remaining);
  if (!picks.length) { clearPendingPicks(); return; }
  let ts = Date.now();
  try {
    const prior = JSON.parse(readStorage(KEY) || 'null');
    if (prior?.ts) ts = prior.ts;
  } catch { /* corrupt entry: start the clock now */ }
  writeStorage(KEY, JSON.stringify({ picks, tally: normalizeTally(tally), ts }));
}

export function clearPendingPicks() {
  removeStorage(KEY);
}
