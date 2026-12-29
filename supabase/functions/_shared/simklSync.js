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

// Simkl keeps anime in a bucket of its own (`anime`, with the title under
// `show`), one entry per AniDB title: a film, each broadcast season of a
// series, each OVA and special. Checked against a real account on 27 Dec 2026:
// an entry carries a TMDB id only where TMDB has that very title, so a film
// has its TMDB movie id, the first season of a series has the series' TMDB id,
// and later seasons, OVAs and specials have none (they are left out, as any
// entry without a TMDB id is). `anime_type` says which TMDB catalogue the id
// belongs to:
//   movie     -> a TMDB movie
//   tv, ona   -> a TMDB series (an ONA is a series released online)
//   anything else (ova, special, music video, a type added later) -> skipped,
//     because nothing says whether its id would be a film or a series.
export function simklAnimeMediaType(entry) {
  const type = typeof entry?.anime_type === 'string' ? entry.anime_type.toLowerCase() : '';
  if (type === 'movie') return 'movie';
  if (type === 'tv' || type === 'ona') return 'tv';
  return null;
}

/**
 * Every entry of a Simkl all-items answer with the Plot media type it maps to
 * and the object that holds its title and ids.
 * @returns {Array<{ entry: any, mediaType: 'movie' | 'tv', source: any, anime: boolean }>}
 */
function simklEntries(movieResponse, showResponse, animeResponse) {
  const list = (response, key) => (Array.isArray(response?.[key]) ? response[key] : []);
  return [
    ...list(movieResponse, 'movies').map(entry => ({ entry, mediaType: 'movie', source: entry?.movie, anime: false })),
    ...list(showResponse, 'shows').map(entry => ({ entry, mediaType: 'tv', source: entry?.show, anime: false })),
    ...list(animeResponse, 'anime').flatMap(entry => {
      const mediaType = simklAnimeMediaType(entry);
      return mediaType ? [{ entry, mediaType, source: entry?.show, anime: true }] : [];
    }),
  ];
}

/**
 * One per title: Simkl can list a title twice, and two anime seasons can share a series. The first wins.
 * @template {{ tmdb_id: number, media_type: string }} T
 * @param {Array<T | null>} items
 * @returns {T[]}
 */
function onePerTitle(items) {
  const seen = new Set();
  return /** @type {T[]} */ (items).filter(item => {
    if (!item) return false;
    const key = `${item.media_type}:${item.tmdb_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * @typedef {{ tmdb_id: number, media_type: 'movie' | 'tv', title: string, anime?: boolean, watched_at: string | null, rating: number | null }} SimklWatched
 * @typedef {{ tmdb_id: number, media_type: 'movie' | 'tv', title: string, anime?: boolean }} SimklPlanned
 * @typedef {{ tmdb_id: number, media_type: 'movie' | 'tv' }} SimklTitleRef
 */

/** @returns {SimklWatched | null} */
function itemFromEntry({ entry, mediaType, source, anime }) {
  if (!simklEntryWasWatched(entry)) return null;
  const ids = source?.ids || {};
  const tmdbId = Number(ids.tmdb || 0);
  const title = typeof source?.title === 'string' ? source.title.trim() : '';
  if (!title || !tmdbId) return null;

  return {
    tmdb_id: tmdbId,
    media_type: mediaType,
    title,
    // Simkl names anime in romanised Japanese ("Sen to Chihiro no Kamikakushi").
    // The sync swaps in TMDB's title when it can reach it.
    ...(anime ? { anime: true } : {}),
    watched_at: cleanDate(entry.last_watched_at || entry.watched_at),
    rating: Number.isFinite(Number(entry.user_rating)) && Number(entry.user_rating) > 0
      ? Number(entry.user_rating)
      : null,
  };
}

// A title the person told Simkl they plan to watch, for Plot's watchlist. Only
// plantowatch: a dropped title belongs on neither list.
/** @returns {SimklPlanned | null} */
function watchlistItemFromEntry({ entry, mediaType, source, anime }) {
  if (typeof entry?.status !== 'string' || entry.status.toLowerCase() !== 'plantowatch') return null;
  const tmdbId = Number(source?.ids?.tmdb || 0);
  const title = typeof source?.title === 'string' ? source.title.trim() : '';
  if (!title || !tmdbId) return null;
  return { tmdb_id: tmdbId, media_type: mediaType, title, ...(anime ? { anime: true } : {}) };
}

// Titles Simkl says the person has not watched at all: planned or dropped, with
// no watch date and no watched episode. Before 26 Dec 2026 the import saved
// these to history as watched (see simklHistoryRowWasMisimported).
/** @returns {SimklTitleRef | null} */
function neverWatchedFromEntry({ entry, mediaType, source }) {
  const status = typeof entry?.status === 'string' ? entry.status.toLowerCase() : '';
  if (status !== 'plantowatch' && status !== 'dropped') return null;
  if (cleanDate(entry?.last_watched_at || entry?.watched_at)) return null;
  if (Number(entry?.watched_episodes_count) > 0) return null;
  const tmdbId = Number(source?.ids?.tmdb || 0);
  return tmdbId ? { tmdb_id: tmdbId, media_type: mediaType } : null;
}

/** @returns {SimklTitleRef[]} */
export function parseSimklNeverWatched(movieResponse, showResponse, animeResponse) {
  return /** @type {SimklTitleRef[]} */ (simklEntries(movieResponse, showResponse, animeResponse).map(neverWatchedFromEntry).filter(Boolean));
}

/**
 * A watched Simkl title Plot could not place, in the shape the import matcher
 * reads (packages/core/importPipeline.js resolveImportEntries): a title, a
 * film-or-series hint, and whatever outside ids Simkl sent.
 * @typedef {{ title: string, hint: 'movie' | 'tv', year: string | null, date: string | null, externalIds: { imdb?: string, tvdb?: string }, simkl?: number }} SimklUnmatched
 * `simkl` is Simkl's own id, set only for a season of an anime series (type tv or ona): Simkl's page for it names the
 * TMDB series it belongs to, which the list does not (checked 28 Dec 2026: a later season comes with no outside id at all).
 */

// Watched titles the sync leaves out: Simkl sent no TMDB id for them, or (for
// anime) a kind that does not say whether the id is a film or a series. Mostly
// later anime seasons, OVAs and specials. The full import hands these to the
// same "finish matching" step a file import uses, so the person can choose the
// right title. Planned and dropped titles are not here: this list is for
// history only.
/** @returns {SimklUnmatched[]} */
export function parseSimklUnmatched(movieResponse, showResponse, animeResponse) {
  return unplacedSimklTitles(movieResponse, showResponse, animeResponse, simklEntryWasWatched);
}

// The same for titles the person plans to watch. These never go to "finish
// matching" (that step is for history): the import adds one to the watchlist
// only when an outside id names exactly one TMDB title.
/** @returns {SimklUnmatched[]} */
export function parseSimklUnmatchedPlanned(movieResponse, showResponse, animeResponse) {
  return unplacedSimklTitles(movieResponse, showResponse, animeResponse,
    entry => typeof entry?.status === 'string' && entry.status.toLowerCase() === 'plantowatch');
}

/**
 * @param {(entry: any) => boolean} wanted
 * @returns {SimklUnmatched[]}
 */
function unplacedSimklTitles(movieResponse, showResponse, animeResponse, wanted) {
  const list = (response, key) => (Array.isArray(response?.[key]) ? response[key] : []);
  const rows = [
    ...list(movieResponse, 'movies').map(entry => ({ entry, source: entry?.movie, hint: 'movie', placed: true })),
    ...list(showResponse, 'shows').map(entry => ({ entry, source: entry?.show, hint: 'tv', placed: true })),
    ...list(animeResponse, 'anime').map(entry => ({
      entry, source: entry?.show,
      hint: String(entry?.anime_type || '').toLowerCase() === 'movie' ? 'movie' : 'tv',
      placed: !!simklAnimeMediaType(entry),
      season: simklAnimeMediaType(entry) === 'tv',
    })),
  ];
  const seen = new Set();
  /** @type {SimklUnmatched[]} */
  const out = [];
  for (const { entry, source, hint, placed, season } of rows) {
    if (!wanted(entry)) continue;
    const title = typeof source?.title === 'string' ? source.title.trim().slice(0, 200) : '';
    if (!title) continue;
    const ids = source?.ids || {};
    if (placed && Number(ids.tmdb || 0)) continue;
    const year = /^\d{4}$/.test(String(source?.year ?? '')) ? String(source.year) : null;
    const key = `${hint}:${title.toLowerCase()}:${year}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const imdb = typeof ids.imdb === 'string' && /^tt\d{5,12}$/.test(ids.imdb) ? ids.imdb : null;
    const tvdb = /^[1-9]\d{0,9}$/.test(String(ids.tvdb ?? '')) ? String(ids.tvdb) : null;
    out.push({
      title, hint: /** @type {'movie' | 'tv'} */ (hint), year,
      date: cleanDate(entry.last_watched_at || entry.watched_at),
      externalIds: { ...(imdb ? { imdb } : {}), ...(tvdb ? { tvdb } : {}) },
      ...(season && Number.isSafeInteger(Number(ids.simkl)) && Number(ids.simkl) > 0 ? { simkl: Number(ids.simkl) } : {}),
    });
  }
  return out;
}

// When Plot started reading Simkl's anime bucket: the production deploy of
// #2174. A connection whose last sync is older than this has never had its
// anime read, and an ordinary sync only asks Simkl for what changed since the
// last one, so anime the person already had would never arrive.
export const SIMKL_ANIME_AT = '2026-12-27T02:46:00Z';

/**
 * Does this connection still owe one whole read of the anime bucket?
 * A connection that has never synced does not: its first sync reads everything.
 * @param {string | null | undefined} lastSyncAt the connection's last_sync_at
 * @returns {boolean}
 */
export function simklAnimeCatchUpDue(lastSyncAt) {
  const last = typeof lastSyncAt === 'string' ? Date.parse(lastSyncAt) : NaN;
  return Number.isFinite(last) && last < Date.parse(SIMKL_ANIME_AT);
}

// When the import stopped saving unwatched Simkl titles as watched: the
// production deploy of #2163. No row made after this can be one of them, so
// the repair below can never reach anything newer.
export const SIMKL_STATUS_FIX_AT = '2026-12-26T05:26:00Z';

/**
 * Is this history row one the old Simkl import made for a title the person had
 * not watched? Only asked for a title Simkl now lists as never watched
 * (parseSimklNeverWatched). Every condition has to hold, so a watch the person
 * logged in Plot themselves is kept if anything marks it as theirs:
 *   - made before the fix;
 *   - dated the day it was made (the old import stamped that day on a title
 *     with no Simkl date; a watch logged for an earlier day is not one);
 *   - no rating, note or mood, and not marked as given up.
 *   - made while this Simkl connection existed, by a connection that itself
 *     predates the fix. A quick "watched today" log in Plot carries the same
 *     marks as the old import, so an account that connected Simkl after the
 *     fix, or a row older than the connection, is never touched.
 * What it cannot tell apart: a title the person logged in Plot by hand, after
 * connecting Simkl and before the fix, for the same day, with nothing added,
 * while Simkl still listed it as planned. That row is removed and the title
 * goes to their watchlist.
 * @param {{ created_at?: string | null, watched_at?: string | null, rating?: number | null, note?: string | null, mood?: string | null, dnf?: boolean | null }} row
 * @param {string | null | undefined} connectedAt media_integrations.created_at of the Simkl connection
 * @returns {boolean}
 */
export function simklHistoryRowWasMisimported(row, connectedAt) {
  const fixedAt = Date.parse(SIMKL_STATUS_FIX_AT);
  const connected = typeof connectedAt === 'string' ? Date.parse(connectedAt) : NaN;
  if (!Number.isFinite(connected) || connected >= fixedAt) return false;
  const made = typeof row?.created_at === 'string' ? Date.parse(row.created_at) : NaN;
  if (!Number.isFinite(made) || made < connected || made >= fixedAt) return false;
  if (cleanDate(row.watched_at) !== new Date(made).toISOString().slice(0, 10)) return false;
  if (row.rating != null || row.dnf === true) return false;
  if ((typeof row.note === 'string' && row.note.trim()) || (typeof row.mood === 'string' && row.mood.trim())) return false;
  return true;
}

/** The plan-to-watch titles in a Simkl all-items answer, one per title. @returns {SimklPlanned[]} */
export function parseSimklWatchlist(movieResponse, showResponse, animeResponse) {
  return onePerTitle(simklEntries(movieResponse, showResponse, animeResponse).map(watchlistItemFromEntry));
}

/** The watched titles in a Simkl all-items answer, one per title. @returns {SimklWatched[]} */
export function parseSimklHistory(movieResponse, showResponse, animeResponse) {
  // When Simkl lists a title twice, or two anime seasons share one series, the
  // latest watch is the one kept, as the history insert has always chosen.
  /** @type {Map<string, SimklWatched>} */
  const byTitle = new Map();
  for (const item of simklEntries(movieResponse, showResponse, animeResponse).map(itemFromEntry)) {
    if (!item) continue;
    const key = `${item.media_type}:${item.tmdb_id}`;
    const kept = byTitle.get(key);
    if (!kept) byTitle.set(key, item);
    else if ((item.watched_at || '') > (kept.watched_at || '')) byTitle.set(key, { ...item, rating: item.rating ?? kept.rating });
    else if (kept.rating == null && item.rating != null) byTitle.set(key, { ...kept, rating: item.rating });
  }
  return [...byTitle.values()];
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
