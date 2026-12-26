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

export function parseSimklHistory(movieResponse, showResponse) {
  const movies = Array.isArray(movieResponse?.movies) ? movieResponse.movies : [];
  const shows = Array.isArray(showResponse?.shows) ? showResponse.shows : [];
  return [
    ...movies.map(entry => itemFromEntry(entry, 'movie')),
    ...shows.map(entry => itemFromEntry(entry, 'tv')),
  ].filter(Boolean);
}

export function buildSimklHistoryBody(rows) {
  const movies = [];
  const shows = [];
  for (const row of rows || []) {
    const tmdbId = Number(row?.tmdb_id || 0);
    if (!tmdbId) continue;
    const item = {
      ids: { tmdb: tmdbId },
      ...(row.watched_at ? { watched_at: new Date(row.watched_at).toISOString() } : {}),
    };
    if (row.media_type === 'movie') movies.push(item);
    if (row.media_type === 'tv') shows.push(item);
  }
  return { movies, shows };
}
