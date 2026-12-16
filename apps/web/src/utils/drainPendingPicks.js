/**
 * Pure core of the "save the homepage picks" processor (try before sign-up).
 *
 * The hook (src/hooks/usePendingPicks.js) owns timing and the re-entrancy
 * guard; the decisions live here so they can be unit-tested without a DOM, the
 * same split as drainPendingSave. Each pick goes through the one watchlist add
 * path the app uses everywhere (addToList), one at a time, so nothing here
 * writes to the database itself.
 *
 * Per pick:
 *  - already on the watchlist: counted, nothing fetched or added.
 *  - TMDB lookup failed for now (429 / network): kept in `remaining` for the
 *    next load, like a single pending save.
 *  - TMDB lookup failed for good (unknown id), or the add failed: counted as
 *    failed. addToList has already sent action_failed for a refused save.
 *  - added: counted. watchlist_saved is emitted by addToList through core's
 *    onWatchlistSave seam, so it is not fired again here.
 *
 * @param {object} args
 * @param {Array<{ tmdb_id: number, media_type: 'movie'|'tv' }>} args.picks
 * @param {string} args.source
 * @param {object} deps
 * @param {(mediaType: string, id: number) => Promise<{ ok: boolean, data: any, retryable: boolean }>} deps.getDetails
 * @param {(id: number, ref?: string | { media_type?: string, title?: string }) => boolean} deps.isInList
 * @param {(item: object, opts?: { source?: string }) => Promise<any>} deps.addToList
 * @param {(event: string, props?: object) => void} deps.track
 * @param {object} deps.EVENTS
 * @returns {Promise<{ remaining: Array<{ tmdb_id: number, media_type: 'movie'|'tv' }>, saved: number, already_saved: number, failed: number }>}
 */
export async function drainPendingPicks({ picks, source }, deps) {
  const { getDetails, isInList, addToList, track, EVENTS } = deps;
  const result = { remaining: [], saved: 0, already_saved: 0, failed: 0 };

  for (const pick of picks) {
    const { tmdb_id, media_type } = pick;

    if (isInList(tmdb_id, media_type)) {
      // No add happens, so this is where the (already_saved) signal is emitted.
      track(EVENTS.WATCHLIST_SAVED, { tmdb_id, media_type, source, already_saved: true });
      result.already_saved += 1;
      continue;
    }

    // The id came from the link; the record is resolved here, never guessed.
    const { ok, data: details, retryable } = await getDetails(media_type, tmdb_id);
    if (!ok || !details?.id) {
      if (!ok && retryable) result.remaining.push(pick);
      else result.failed += 1;
      continue;
    }

    const added = !!(await addToList({
      ...details,
      media_type,
      // Detail responses carry `genres` objects; the add path wants `genre_ids`.
      genre_ids: Array.isArray(details.genres) ? details.genres.map((g) => g.id) : [],
    }, { source }));

    // A concurrent add (or a slow isInList) still counts as saved.
    if (added || isInList(tmdb_id, { media_type, title: details.title || details.name })) result.saved += 1;
    else result.failed += 1;
  }

  return result;
}
