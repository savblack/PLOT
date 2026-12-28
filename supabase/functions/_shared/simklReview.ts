// What simkl-sync hands the import-worker for the "finish matching" step:
// watched titles it could not place (see parseSimklUnmatched in simklSync.js).

/** Only well-formed entries, rebuilt field by field: this came over HTTP from another function. */
export function simklReviewEntries(unmatched: unknown, limit = 100) {
  if (!Array.isArray(unmatched)) return [];
  return unmatched.slice(0, limit).flatMap(raw => {
    const item = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 200) : '';
    if (!title) return [];
    const ids = item.externalIds && typeof item.externalIds === 'object' ? item.externalIds as Record<string, unknown> : {};
    const imdb = typeof ids.imdb === 'string' && /^tt\d{5,12}$/.test(ids.imdb) ? ids.imdb : null;
    const tvdb = typeof ids.tvdb === 'string' && /^[1-9]\d{0,9}$/.test(ids.tvdb) ? ids.tvdb : null;
    return [{
      title,
      hint: item.hint === 'movie' ? 'movie' : 'tv',
      year: typeof item.year === 'string' && /^\d{4}$/.test(item.year) ? item.year : null,
      date: typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : null,
      externalIds: { ...(imdb ? { imdb } : {}), ...(tvdb ? { tvdb } : {}) },
    }];
  });
}

/**
 * Of the matcher's results, the titles an outside id (IMDb, TVDB) named
 * exactly: one TMDB title of the right kind, chosen without a title search.
 * These are safe to add to the watchlist without asking.
 */
// deno-lint-ignore no-explicit-any
export function simklExactMatches(resolved: any[]): Array<{ tmdb_id: number; media_type: 'movie' | 'tv'; title: string }> {
  const seen = new Set<string>();
  return resolved.flatMap(entry => {
    if (entry?.status !== 'matched' || entry.reason !== 'external_id') return [];
    if (!Number.isSafeInteger(entry.tmdbId) || entry.tmdbId <= 0 || !['movie', 'tv'].includes(entry.mediaType)) return [];
    const title = typeof entry.tmdbTitle === 'string' ? entry.tmdbTitle.trim() : '';
    const key = `${entry.mediaType}:${entry.tmdbId}`;
    if (!title || seen.has(key)) return [];
    seen.add(key);
    return [{ tmdb_id: entry.tmdbId, media_type: entry.mediaType, title }];
  });
}
