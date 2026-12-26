// Pure Simkl response/request transforms. Kept outside the edge function so
// the format contract is covered by the repository's Node unit suite.

function cleanDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
    ? value.slice(0, 10)
    : null;
}

// /sync/all-items returns every title on the person's Simkl lists, not only
// the ones they watched: `status` is plantowatch, dropped, hold, watching or
// completed (movies have only plantowatch, dropped and completed). Plot's
// history is for titles that were watched, so:
//   completed          -> watched, even with no date (Simkl allows an undated watch)
//   watching, hold     -> watched only when Simkl recorded a watch (a show can
//                         sit in "watching" before its first episode)
//   plantowatch, dropped -> never. A dropped title can carry a watch date, but
//                         the person told Simkl they gave it up.
//   no status          -> watched only with a watch date, so an entry in a
//                         shape this file does not know is not guessed at.
export function simklEntryWasWatched(entry) {
  const status = typeof entry?.status === 'string' ? entry.status.toLowerCase() : '';
  if (status === 'plantowatch' || status === 'dropped') return false;
  if (status === 'completed') return true;
  return Boolean(cleanDate(entry?.last_watched_at || entry?.watched_at));
}

function itemFromEntry(entry, mediaType) {
  if (!simklEntryWasWatched(entry)) return null;
  const source = mediaType === 'movie' ? entry?.movie : entry?.show;
  const ids = source?.ids || {};
  const tmdbId = Number(ids.tmdb || 0);
  const title = typeof source?.title === 'string' ? source.title.trim() : '';
  if (!title || !tmdbId) return null;

  return {
    tmdb_id: tmdbId,
    media_type: mediaType,
    title,
    watched_at: cleanDate(entry.last_watched_at || entry.watched_at),
    rating: Number.isFinite(Number(entry.user_rating)) && Number(entry.user_rating) > 0
      ? Number(entry.user_rating)
      : null,
  };
}

// A title the person told Simkl they plan to watch, for Plot's watchlist. Only
// plantowatch: a dropped title belongs on neither list.
function watchlistItemFromEntry(entry, mediaType) {
  if (typeof entry?.status !== 'string' || entry.status.toLowerCase() !== 'plantowatch') return null;
  const source = mediaType === 'movie' ? entry?.movie : entry?.show;
  const tmdbId = Number(source?.ids?.tmdb || 0);
  const title = typeof source?.title === 'string' ? source.title.trim() : '';
  if (!title || !tmdbId) return null;
  return { tmdb_id: tmdbId, media_type: mediaType, title };
}

/** The plan-to-watch titles in a Simkl all-items answer, one per title. */
export function parseSimklWatchlist(movieResponse, showResponse) {
  const movies = Array.isArray(movieResponse?.movies) ? movieResponse.movies : [];
  const shows = Array.isArray(showResponse?.shows) ? showResponse.shows : [];
  const seen = new Set();
  return [
    ...movies.map(entry => watchlistItemFromEntry(entry, 'movie')),
    ...shows.map(entry => watchlistItemFromEntry(entry, 'tv')),
  ].filter(item => {
    if (!item) return false;
    const key = `${item.media_type}:${item.tmdb_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parseSimklHistory(movieResponse, showResponse) {
  const movies = Array.isArray(movieResponse?.movies) ? movieResponse.movies : [];
  const shows = Array.isArray(showResponse?.shows) ? showResponse.shows : [];
  return [
    ...movies.map(entry => itemFromEntry(entry, 'movie')),
    ...shows.map(entry => itemFromEntry(entry, 'tv')),
  ].filter(Boolean);
}

// Automatic sync runs when Plot opens or comes back on screen, which can be
// many times an hour. One check per connection in this window is plenty: a
// watch reaches Simkl first and nobody is waiting on this. The apps hold the
// same window (SIMKL_AUTO_SYNC_MIN_MS in packages/core/simklSync.js) so they
// rarely ask. Two devices asking at the same moment are settled by the claim
// in simkl-sync's handleAutoSync, not by this check.
export const SIMKL_AUTO_SYNC_MIN_MS = 15 * 60 * 1000;

/**
 * @param {string | null | undefined} lastSyncAt the connection's last_sync_at
 * @param {number} now ms
 * @returns {boolean} true when an automatic sync should run
 */
export function simklAutoSyncDue(lastSyncAt, now) {
  const last = lastSyncAt ? Date.parse(lastSyncAt) : NaN;
  return !Number.isFinite(last) || now - last >= SIMKL_AUTO_SYNC_MIN_MS;
}
