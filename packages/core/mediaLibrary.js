/**
 * Books, audiobooks, games, anime and manga in a person's library (stage D/E). Searching the
 * catalog, saving an item with a status, and reading the library back.
 *
 * Movies and TV do not go through here: they keep their own tables keyed on
 * tmdb_id. Shapes and status words are in mediaCatalog.js.
 *
 * A save sends only the fields it is allowed to change: never the row's id or
 * owner. The row is created if missing; if it already exists, the allowed
 * fields are updated instead (a duplicate is "already saved", not a failure).
 */
import { supabase } from './supabase.js';
import { getConfig } from './config.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';
import { MEDIA_STATUSES, PROGRESS_UNITS } from './mediaCatalog.js';
import { reportActionFailure, reportLoadFailure, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';

/** The search function refuses shorter terms. */
export const MIN_CATALOG_TERM = 2;

/**
 * @typedef {import('./mediaCatalog.js').MediaItem & { id: string|null }} CatalogResult
 * @typedef {Object} LibraryRow
 * @property {string} id
 * @property {string} media_item_id
 * @property {string} status
 * @property {number|null} progress_value
 * @property {string|null} progress_unit
 * @property {number|null} rating
 * @property {string|null} note
 * @property {any} media_items The joined catalog row.
 */

/**
 * Search books, audiobooks, games, anime and manga. Never throws: a failed search is an empty list plus
 * the names of the sources that failed, so the screen can say so and still
 * show whatever else came back.
 * @param {string} term
 * @param {{ kinds?: Array<'book'|'audiobook'|'game'|'anime'|'manga'> }} [options]
 *   Left out, the function searches every kind it is set up for.
 * @returns {Promise<{ results: CatalogResult[], failed: string[], rateLimited?: boolean }>}
 *   `rateLimited` is set only when the search was refused for being over the
 *   allowance; `failed` is empty then, because no source was asked.
 */
export async function searchCatalog(term, { kinds } = {}) {
  const q = String(term ?? '').trim();
  if (!MEDIA_CATALOG_ENABLED || q.length < MIN_CATALOG_TERM) return { results: [], failed: [] };
  return invokeCatalogSearch({ q, ...(kinds ? { kinds } : {}) }, kinds ?? ['book', 'audiobook', 'game', 'anime', 'manga']);
}

/**
 * For You's books, games and anime: catalog-search's `picks` mode, asked at
 * most once a day per device (useCatalogPicks.js keeps the answer). Never
 * throws: a failed call is an empty list, and `failed` names the kinds whose
 * provider did not answer.
 * @param {import('./catalogPicks.js').CatalogPicksRequest} request
 * @returns {Promise<{ picks: Array<{ item: CatalogResult, from: 'similar'|'author'|'adapted'|'popular', seed: any }>, failed: string[], rateLimited?: boolean, error?: boolean }>}
 */
export async function loadCatalogPicks(request) {
  if (!MEDIA_CATALOG_ENABLED || !request) return { picks: [], failed: [] };
  try {
    const { data, error } = await supabase.functions.invoke('catalog-search', { body: { picks: request } });
    if (error || !data) return { picks: [], failed: [], error: true };
    return {
      picks: Array.isArray(data.picks) ? data.picks : [],
      failed: Array.isArray(data.failed) ? data.failed : [],
      ...(data.rateLimited ? { rateLimited: true } : {}),
    };
  } catch {
    return { picks: [], failed: [], error: true };
  }
}

/** The most ISBNs one lookup accepts (the function refuses more). */
export const ISBN_LOOKUP_MAX = 20;

/**
 * Find the catalog items for up to ISBN_LOOKUP_MAX ISBNs in one request. Used
 * by the Goodreads and StoryGraph import (bookImport.js). Never throws.
 * @param {string[]} isbns
 * @returns {Promise<{ results: CatalogResult[], matches: Record<string, string>, failed: string[], rateLimited?: boolean }>}
 *   `matches` maps each ISBN that was found to its catalog id.
 */
export async function lookupCatalogIsbns(isbns) {
  const wanted = [...new Set(isbns || [])].slice(0, ISBN_LOOKUP_MAX);
  if (!MEDIA_CATALOG_ENABLED || !wanted.length) return { results: [], matches: {}, failed: [] };
  const answer = await invokeCatalogSearch({ isbns: wanted }, ['book']);
  return { ...answer, matches: answer.matches || {} };
}

/** How long a fetched description or time to beat is trusted (the function's own rule). */
const DETAIL_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ITEM_SELECT = '*, media_book(*), media_audiobook(*), media_game(*), media_anime(*), media_manga(*)';

/**
 * One catalog item for its own page: the stored row with its per-kind row
 * (`media_book`, `media_audiobook`, `media_game`, `media_anime` or `media_manga`).
 *
 * The catalog is public to read, so the row comes straight from the table.
 * What search does not carry (a book's description, a game's time to beat) is
 * fetched once by the catalog-search function, the first time somebody opens
 * the item, and again after 30 days. If that fetch fails or is refused, the
 * stored row is still returned: `detailsPending` tells the page the extra
 * details may yet arrive, so it can leave the space rather than say "none".
 *
 * Never throws.
 * @param {string} id The catalog item's id.
 * @returns {Promise<{ item: any|null, detailsPending: boolean, error: any }>}
 */
export async function loadCatalogItem(id) {
  if (!MEDIA_CATALOG_ENABLED || !id) return { item: null, detailsPending: false, error: null };
  const { data: stored, error } = await supabase.from('media_items').select(ITEM_SELECT).eq('id', id).maybeSingle();
  if (error) {
    reportLoadFailure(FAILED_LOADS.MEDIA_ITEM, error);
    return { item: null, detailsPending: false, error };
  }
  if (!stored) return { item: null, detailsPending: false, error: null };
  const fetchedAt = stored.details_fetched_at ? new Date(stored.details_fetched_at).getTime() : 0;
  if (Date.now() - fetchedAt < DETAIL_TTL_MS) return { item: stored, detailsPending: false, error: null };
  try {
    const { data, error: detailError } = await supabase.functions.invoke('catalog-search', { body: { detail: id } });
    if (detailError || !data?.item) return { item: stored, detailsPending: true, error: null };
    const pending = Boolean(data.rateLimited) || (Array.isArray(data.failed) && data.failed.length > 0);
    return { item: data.item, detailsPending: pending, error: null };
  } catch {
    return { item: stored, detailsPending: true, error: null };
  }
}

/**
 * "Also as" for one title: the movies and shows made from a book, the books
 * behind a movie or show, and a book's audiobook (or an audiobook's book) when
 * the catalog holds both. An audiobook also gets its book's movies and shows,
 * and a movie or show the audiobooks of its books. Games are linked both
 * ways: a game to what it is based on and what was made from it, and a book,
 * movie or show to its games. A movie or show also links to the other movies
 * and shows made from the same book (a remake, a miniseries). Worked out by the catalog-search function
 * (Wikidata's "based on" links, each confirmed with TMDB, IGDB or Open
 * Library; the other format by title and author) and stored there, so asking
 * again is cheap. A manga links to its anime and an anime to its manga, by
 * AniList's own relations; the anime opens as the TMDB title when Wikidata
 * and TMDB agree which one it is. A movie or show that is an anime links to
 * its manga.
 *
 * Never throws and never reports a failure: the links are an extra, and a
 * page without them is still whole. `pending` means the answer could not be
 * worked out this time, so "no links" is not yet known.
 *
 * @param {{ kind: 'book'|'audiobook'|'game'|'anime'|'manga', id: string } | { kind: 'movie'|'tv', tmdbId: number }} subject
 *   A book, audiobook, game, anime or manga by its catalog id; a movie or show by the id TMDB gave for it.
 * @returns {Promise<{ links: AlsoAsLink[], pending: boolean }>}
 *
 * @typedef {import('./mediaCatalog.js').ScreenLink
 *   | { kind: 'book'|'audiobook'|'game'|'anime'|'manga', id: string, title: string, year: number|null, coverUrl: string|null,
 *       creators: Array<{ name: string, role: string }> }} AlsoAsLink
 */
const CATALOG_KINDS = new Set(['book', 'audiobook', 'game', 'anime', 'manga']);

export async function loadAlsoAs(subject) {
  const none = { links: [], pending: false };
  if (!MEDIA_CATALOG_ENABLED || !subject) return none;
  // The function is asked by catalog id either way ("book" is its name for
  // that). `formats` asks for the other format too, and `kinds` for game,
  // anime and manga links: an app that does not send them (one released
  // before audiobooks, or before those were linked) never gets a link it
  // cannot draw.
  const draws = { formats: true, kinds: ['game', 'anime', 'manga'] };
  const alsoAs = CATALOG_KINDS.has(subject.kind)
    ? (subject.id ? { kind: 'book', id: subject.id, ...draws } : null)
    : ((subject.kind === 'movie' || subject.kind === 'tv') && Number.isInteger(subject.tmdbId) && subject.tmdbId > 0
      ? { kind: subject.kind, tmdbId: subject.tmdbId, ...draws } : null);
  if (!alsoAs) return none;
  try {
    const { data, error } = await supabase.functions.invoke('catalog-search', { body: { alsoAs } });
    if (error || !data) return { links: [], pending: true };
    const pending = Boolean(data.rateLimited) || (Array.isArray(data.failed) && data.failed.length > 0);
    return { links: Array.isArray(data.links) ? data.links : [], pending };
  } catch {
    return { links: [], pending: true };
  }
}

/**
 * Count one press of an "Also as" link (`also_as_opened`), from the page of
 * one format to another. Both apps call this as the link opens, so the two
 * count the same action once. Analytics is best-effort: it never throws.
 * @param {string|null|undefined} fromKind The page's own format: 'movie', 'tv', 'book', 'audiobook', 'game', 'anime' or 'manga'.
 * @param {{ kind?: string }|null|undefined} link The link that was pressed.
 */
export function reportAlsoAsOpen(fromKind, link) {
  if (!fromKind || !link?.kind) return;
  try { getConfig().onAlsoAsOpen?.({ from_kind: fromKind, to_kind: link.kind }); } catch { /* never block a link over analytics */ }
}

/**
 * @param {Object} body
 * @param {string[]} asked What to list as failed when the call itself fails.
 * @returns {Promise<{ results: CatalogResult[], failed: string[], rateLimited?: boolean, matches?: Record<string, string> }>}
 */
async function invokeCatalogSearch(body, asked) {
  try {
    const { data, error } = await supabase.functions.invoke('catalog-search', { body });
    if (error || !data) return { results: [], failed: asked };
    return {
      results: Array.isArray(data.results) ? data.results : [],
      failed: Array.isArray(data.failed) ? data.failed : [],
      ...(data.rateLimited ? { rateLimited: true } : {}),
      ...(data.matches && typeof data.matches === 'object' ? { matches: data.matches } : {}),
    };
  } catch {
    return { results: [], failed: asked };
  }
}

/**
 * Save an item to the library, or change its status if it is already there.
 * Reports `onMediaItemSave` only for a genuinely new save, `onMediaItemUpdate`
 * when it changed the status of one already there, and an `action_failed`
 * event when the write fails.
 *
 * @param {CatalogResult} item A search result that has a catalog `id`.
 * @param {string} [status] One of MEDIA_STATUSES. Defaults to 'planned'.
 * @param {{ source?: string }} [options]
 * @returns {Promise<{ ok: boolean, created: boolean, error: any }>}
 */
export async function saveMediaItem(item, status = 'planned', { source = 'search' } = {}) {
  if (!item?.id || !MEDIA_STATUSES.includes(status)) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, null, { kind: 'client_state', source });
    return { ok: false, created: false, error: new Error('invalid_item') };
  }
  const now = new Date().toISOString();
  const fields = {
    status,
    progress_unit: PROGRESS_UNITS[item.kind] ?? null,
    ...(status === 'in_progress' ? { started_at: now } : {}),
    ...(status === 'finished' ? { finished_at: now } : {}),
  };

  // Already in the library: update only the allowed fields. Asked first, so a
  // status change is one quiet write instead of a refused insert (a 409 in the
  // console every time) followed by this update.
  const update = () => supabase
    .from('media_library')
    .update({ ...fields, updated_at: now })
    .eq('media_item_id', item.id)
    .select('id')
    .maybeSingle();
  const updated = () => {
    forgetMediaLibrary();
    reportUpdate({ change: 'status', kind: item.kind, status, source });
    return { ok: true, created: false, error: null };
  };

  const first = await update();
  if (first.error) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, first.error, { source });
    return { ok: false, created: false, error: first.error };
  }
  if (first.data) return updated();

  // Not there yet: create it.
  const { error: insertError } = await supabase
    .from('media_library')
    .insert({ media_item_id: item.id, ...fields });

  if (!insertError) {
    forgetMediaLibrary();
    try { getConfig().onMediaItemSave?.({ kind: item.kind, status, source }); } catch { /* analytics is best-effort */ }
    return { ok: true, created: true, error: null };
  }
  if (insertError.code !== '23505') {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, insertError, { source });
    return { ok: false, created: false, error: insertError };
  }

  // Two saves raced and the other created it: the safe update again.
  const { data, error: updateError } = await update();
  if (updateError || !data) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, updateError, { source });
    return { ok: false, created: false, error: updateError };
  }
  return updated();
}

/** One `media_item_updated` per successful change. Analytics is best-effort. */
function reportUpdate(payload) {
  try { getConfig().onMediaItemUpdate?.(payload); } catch { /* never fail a save over analytics */ }
}

/**
 * Change an item's progress, rating or note. Only the fields named in
 * `changes` are sent, plus updated_at; a status change goes through
 * saveMediaItem, which also keeps the start and finish dates.
 *
 * `null` clears a field. Progress is in the row's own unit (percent for a
 * book, minutes for an audiobook, hours for a game, episodes for an anime,
 * chapters for a manga); a percent above 100, a
 * negative number, or a rating that is not a half step from 0.5 to 5 is
 * refused before anything is sent.
 *
 * @param {Pick<LibraryRow, 'id'|'progress_unit'>} row
 * @param {{ progressValue?: number|null, rating?: number|null, note?: string|null }} changes
 * @param {{ source?: string }} [options]
 * @returns {Promise<{ ok: boolean, error: any }>}
 */
export async function updateMediaItem(row, changes = {}, { source = 'library' } = {}) {
  /** @type {Record<string, any>} */
  const fields = {};
  let valid = Boolean(row?.id);
  if ('progressValue' in changes) {
    const v = changes.progressValue;
    if (v !== null && !(Number.isFinite(v) && v >= 0 && (row?.progress_unit !== 'percent' || v <= 100))) valid = false;
    fields.progress_value = v;
  }
  if ('rating' in changes) {
    const r = changes.rating;
    if (r !== null && !(Number.isFinite(r) && r >= 0.5 && r <= 5 && Number.isInteger(r * 2))) valid = false;
    fields.rating = r;
  }
  if ('note' in changes) {
    const n = changes.note;
    if (n !== null && typeof n !== 'string') valid = false;
    fields.note = typeof n === 'string' && n.trim() ? n : null;
  }
  if (!valid || !Object.keys(fields).length) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_UPDATE, null, { kind: 'client_state', source });
    return { ok: false, error: new Error('invalid_change') };
  }
  const { data, error } = await supabase
    .from('media_library')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', row.id)
    .select('id')
    .maybeSingle();
  if (error || !data) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_UPDATE, error, { source, fields: Object.keys(fields) });
    return { ok: false, error: error || new Error('not_found') };
  }
  forgetMediaLibrary();
  if ('progressValue' in changes) reportUpdate({ change: 'progress', source });
  if ('rating' in changes) reportUpdate({ change: 'rating', source });
  if ('note' in changes) reportUpdate({ change: 'note', source });
  return { ok: true, error: null };
}

/**
 * Write the private note on an item from its own page, whether or not it is
 * in the library yet. The note lives on the library row (media_library.note,
 * readable only by its owner), so a note on an item that is not saved creates
 * the row as 'planned' ("Want to read", "Want to play", ...) with the note in
 * the same insert. Savannah, 30 Dec 2026: a private note can go on any title
 * at any time.
 *
 * Sends only note (and, for a new row, the same status and unit saveMediaItem
 * would): never the row's id or owner. If the row exists it is updated; if
 * not it is created; if two creates race, the safe update runs again.
 *
 * Reports `media_item_updated` (`change: note`) when it changed a saved row,
 * `media_item_saved` (`via: note`) when the note put the item in the library,
 * and `action_failed` when the write fails. A blank note on an item that is
 * not saved is nothing to write: it succeeds without a request.
 *
 * @param {CatalogResult} item The catalog item (needs its `id` and `kind`).
 * @param {string|null} note Null or blank clears it.
 * @param {{ source?: string }} [options]
 * @returns {Promise<{ ok: boolean, created: boolean, error: any }>}
 */
export async function saveMediaItemNote(item, note, { source = 'item_page' } = {}) {
  if (!item?.id || (note !== null && typeof note !== 'string')) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_UPDATE, null, { kind: 'client_state', source });
    return { ok: false, created: false, error: new Error('invalid_change') };
  }
  const text = typeof note === 'string' && note.trim() ? note : null;
  const now = new Date().toISOString();
  const update = () => supabase
    .from('media_library')
    .update({ note: text, updated_at: now })
    .eq('media_item_id', item.id)
    .select('id')
    .maybeSingle();
  const updated = () => {
    forgetMediaLibrary();
    reportUpdate({ change: 'note', source });
    return { ok: true, created: false, error: null };
  };

  const first = await update();
  if (first.error) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_UPDATE, first.error, { source, fields: ['note'] });
    return { ok: false, created: false, error: first.error };
  }
  if (first.data) return updated();
  if (!text) return { ok: true, created: false, error: null };

  const { error: insertError } = await supabase
    .from('media_library')
    .insert({ media_item_id: item.id, status: 'planned', progress_unit: PROGRESS_UNITS[item.kind] ?? null, note: text });
  if (!insertError) {
    forgetMediaLibrary();
    try { getConfig().onMediaItemSave?.({ kind: item.kind, status: 'planned', source, via: 'note' }); } catch { /* analytics is best-effort */ }
    return { ok: true, created: true, error: null };
  }
  if (insertError.code !== '23505') {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, insertError, { source, via: 'note' });
    return { ok: false, created: false, error: insertError };
  }

  // Two saves raced and the other created it: the safe update again.
  const again = await update();
  if (again.error || !again.data) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_UPDATE, again.error, { source, fields: ['note'] });
    return { ok: false, created: false, error: again.error || new Error('not_found') };
  }
  return updated();
}

/**
 * Take an item out of the library. Removing one that is already gone is a
 * success: the person wanted it gone and it is.
 * @param {string} libraryId The library row's id, not the catalog item's.
 * @param {{ source?: string }} [options]
 * @returns {Promise<{ ok: boolean, error: any }>}
 */
export async function removeMediaItem(libraryId, { source = 'library' } = {}) {
  if (!libraryId) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_REMOVE, null, { kind: 'client_state', source });
    return { ok: false, error: new Error('invalid_item') };
  }
  const { error } = await supabase.from('media_library').delete().eq('id', libraryId);
  if (error) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_REMOVE, error, { source });
    return { ok: false, error };
  }
  forgetMediaLibrary();
  reportUpdate({ change: 'removed', source });
  return { ok: true, error: null };
}

/**
 * What a library row is read with. The audiobook's length, the game's time
 * to finish and the anime's episode count come along because progressPercent
 * (mediaShelves.js) needs them to turn minutes listened, hours played or
 * episodes watched into a poster's progress bar. Without
 * them only a book, tracked in percent, could ever show one. `updated_at` is
 * what the Library's "Recently added" sorts a book or a game by
 * (libraryMediaItem in libraryStageB.js).
 */
export const LIBRARY_SELECT = 'id, media_item_id, status, progress_value, progress_unit, rating, note, updated_at, '
  + 'media_items(*, media_audiobook(length_min), media_game(time_to_beat_main_min), '
  + 'media_anime(episodes, duration_min))';

// One read of the library shared by every screen that asks within a short
// while (Home, then the Library), so opening both costs one request, not two.
// Forgotten on every save, change or removal made through this module, after
// SHARED_READ_MS, and when somebody else signs in (a different key).
const SHARED_READ_MS = 2 * 60 * 1000;
/** @type {{ key: string, at: number, promise: Promise<{ rows: LibraryRow[], error: any }> } | null} */
let sharedRead = null;

/** Forget the shared library read, so the next screen asks again. */
export function forgetMediaLibrary() {
  sharedRead = null;
}

/**
 * loadMediaLibrary(), shared between screens for one signed-in person. A
 * failed read is not kept, so the next screen asks again.
 * @param {string} key Whose library is being read (their user id).
 * @param {{ now?: number }} [options] `now` is for tests.
 * @returns {Promise<{ rows: LibraryRow[], error: any }>}
 */
export function loadMediaLibraryShared(key, { now = Date.now() } = {}) {
  if (!key) return loadMediaLibrary();
  if (sharedRead?.key === key && now - sharedRead.at < SHARED_READ_MS) return sharedRead.promise;
  const promise = loadMediaLibrary().then((answer) => {
    if (answer.error && sharedRead?.promise === promise) sharedRead = null;
    return answer;
  });
  sharedRead = { key, at: now, promise };
  return promise;
}

/**
 * The signed-in person's library, newest first, each row with its catalog item.
 * @returns {Promise<{ rows: LibraryRow[], error: any }>}
 */
export async function loadMediaLibrary() {
  const { data, error } = await supabase
    .from('media_library')
    .select(LIBRARY_SELECT)
    .order('updated_at', { ascending: false });
  if (error) {
    reportLoadFailure(FAILED_LOADS.MEDIA_LIBRARY, error);
    return { rows: [], error };
  }
  return { rows: data || [], error: null };
}

/**
 * The signed-in person's library row for one catalog item, or null when they
 * have not saved it. For the item's own page. Never throws.
 * @param {string} itemId The catalog item's id.
 * @returns {Promise<{ row: LibraryRow|null, error: any }>}
 */
export async function loadLibraryRow(itemId) {
  if (!MEDIA_CATALOG_ENABLED || !itemId) return { row: null, error: null };
  const { data, error } = await supabase
    .from('media_library')
    .select('id, media_item_id, status, progress_value, progress_unit, rating, note')
    .eq('media_item_id', itemId)
    .maybeSingle();
  if (error) {
    reportLoadFailure(FAILED_LOADS.MEDIA_LIBRARY, error);
    return { row: null, error };
  }
  return { row: data || null, error: null };
}

/**
 * The library as stats need it: each row's status, progress and finish date,
 * with only the facts time is worked out from (a book's page count, an
 * audiobook's length, a game's main-story time, an anime's episodes and minutes per episode). Planned rows add no time and
 * are left out. Feed `rows` to libraryMinutes in mediaStats.js.
 * @returns {Promise<{ rows: import('./mediaStats.js').StatsRow[], error: any }>}
 */
export async function loadMediaLibraryStats() {
  if (!MEDIA_CATALOG_ENABLED) return { rows: [], error: null };
  const { data, error } = await supabase
    .from('media_library')
    .select('status, progress_value, progress_unit, finished_at, '
      + 'media_items(kind, media_book(page_count), media_audiobook(length_min), media_game(time_to_beat_main_min), '
      + 'media_anime(episodes, duration_min))')
    .neq('status', 'planned');
  if (error) {
    reportLoadFailure(FAILED_LOADS.MEDIA_LIBRARY, error);
    return { rows: [], error };
  }
  return { rows: data || [], error: null };
}
