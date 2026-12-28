import { supabase } from './supabase.js';
import { baseMediaRow, mediaIdentityRow, genreIdsFromItem, normalizeMediaType } from './media.js';
import { localDateStr } from './date.js';
import { normalizeRating } from './ratings.js';
import { emit, HISTORY_CHANGED_EVENT } from './events.js';
import { reportActionFailure, FAILED_ACTIONS } from './actionFailures.js';

/* TMDB numbers movies and TV separately: movie 1399 and tv 1399 are unrelated
   titles. Everything below that asks "is this the same saved title?" goes
   through these helpers so the answer is the same in every hook.

   Callers describe the title they mean with a `ref`: a media type string, or
   better the item itself ({ media_type, title | name }), or nothing.

   - No type: the match is on the number alone, exactly as it was before the
     type was added. Plenty of callers hold only a number (a deep link, an old
     call site, an installed app build).
   - Type, and a row of that type: that row.
   - Type, and only a row of the OTHER type: the same title only when the
     names agree. This is for old rows saved with the wrong type. Every save
     path has stored 'movie' for an item that arrived with no media_type
     (`item.media_type || 'movie'` since May 2026, baseMediaRow's fallback
     since), so a show saved from a surface that did not tag its results sits
     in the table as a movie. A movie and a show sharing both a number and a
     name does not happen in practice, so the name is the evidence.

   A row with no readable type always matches, so nothing saved can become
   unreachable. */

/**
 * The media type a caller actually stated ('movie' | 'tv'), or undefined when
 * it did not say. Never falls back to a guess, unlike mediaTypeFromItem.
 * @param {any} item
 * @returns {'movie' | 'tv' | undefined}
 */
export function statedMediaType(item) {
  return normalizeMediaType(item?.media_type ?? item?.type) ?? undefined;
}

/**
 * A name reduced to what two spellings of it share: case, accents,
 * punctuation and spacing are dropped.
 * @param {unknown} title
 */
export function normalizeTitleText(title) {
  return String(title ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @typedef {string | null | undefined | { media_type?: string | null, type?: string | null, title?: string | null, name?: string | null, original_title?: string | null, original_name?: string | null }} TitleRef
 */

/** @param {TitleRef} ref */
function readRef(ref) {
  if (!ref || typeof ref !== 'object') return { type: normalizeMediaType(ref), names: [] };
  const names = [ref.title, ref.name, ref.original_title, ref.original_name].map(normalizeTitleText).filter(Boolean);
  return { type: statedMediaType(ref) ?? null, names };
}

/** Same number, and nothing says it is a different title. */
function exactMatch(row, tmdbId, type) {
  if (!row || row.tmdb_id !== Number(tmdbId)) return false;
  const stored = normalizeMediaType(row.media_type);
  return !type || !stored || type === stored;
}

/** Same number under the other type, with a name that agrees (see above). */
function mistypedMatch(row, tmdbId, names) {
  if (!row || row.tmdb_id !== Number(tmdbId) || !names.length) return false;
  const stored = normalizeTitleText(row.title);
  return !!stored && names.includes(stored);
}

/**
 * Is `row` the title `ref` describes?
 * @param {{ tmdb_id?: number, media_type?: string | null, title?: string | null } | null | undefined} row
 * @param {number | string} tmdbId
 * @param {TitleRef} [ref] leave off to match on the number alone
 */
export function matchesTitle(row, tmdbId, ref) {
  const { type, names } = readRef(ref);
  return exactMatch(row, tmdbId, type) || mistypedMatch(row, tmdbId, names);
}

/**
 * The row for this title. A row of the stated type wins over a mistyped one.
 * @template {{ tmdb_id?: number, media_type?: string | null, title?: string | null }} T
 * @param {T[]} rows @param {number | string} tmdbId @param {TitleRef} [ref]
 * @returns {T | undefined}
 */
export function findTitle(rows, tmdbId, ref) {
  const { type, names } = readRef(ref);
  const all = rows || [];
  return all.find(row => exactMatch(row, tmdbId, type)) ?? all.find(row => mistypedMatch(row, tmdbId, names));
}

/**
 * The membership answer ("is it saved?"). As findTitle, with one more yes: a
 * caller that stated a type but had no name to compare is told "saved" when
 * the number is held under the other type. That is what every surface said
 * before types were checked, and the safe way to be unsure: a bookmark that
 * reads unsaved invites a save the database then refuses.
 * @param {{ tmdb_id?: number, media_type?: string | null, title?: string | null }[]} rows
 * @param {number | string} tmdbId @param {TitleRef} [ref]
 */
export function hasTitle(rows, tmdbId, ref) {
  if (findTitle(rows, tmdbId, ref)) return true;
  return !readRef(ref).names.length && !!findTitle(rows, tmdbId);
}

/**
 * `rows` without the one title. A row of the other type with a different (or
 * unknown) name stays.
 * @template {{ tmdb_id?: number, media_type?: string | null, title?: string | null }} T
 * @param {T[]} rows @param {number | string} tmdbId @param {TitleRef} [ref]
 * @returns {T[]}
 */
export function withoutTitle(rows, tmdbId, ref) {
  const target = findTitle(rows, tmdbId, ref);
  if (!target) return rows || [];
  const { type } = readRef(ref);
  // Number-only removal clears every row with the number, as it always did.
  return (rows || []).filter(row => (type ? row !== target : !exactMatch(row, tmdbId, null)));
}

/**
 * True when `rows` holds this number, but not as the title `ref` describes:
 * the other type, with no name evidence that it is the same title. A remove
 * must leave that row alone. Never true for a caller that gave no type.
 * @param {{ tmdb_id?: number, media_type?: string | null, title?: string | null }[]} rows
 * @param {number | string} tmdbId @param {TitleRef} [ref]
 */
export function heldOnlyAsOtherType(rows, tmdbId, ref) {
  if (!readRef(ref).type) return false;
  return !findTitle(rows, tmdbId, ref) && !!findTitle(rows, tmdbId);
}

/**
 * After a refused write: which of the rows holding this number is the title
 * that was being saved? The row of that type, else a mistyped one whose name
 * agrees. Not rewritten here: correcting a stored media_type is a data repair.
 */
function alreadySavedRow(rows, row) {
  return findTitle(rows || [], row.tmdb_id, { media_type: row.media_type, title: row.title });
}

export async function saveListItem({ listId, userId, item, providerIds = [], streamingDate = null }) {
  const mediaRow = baseMediaRow(item);
  if (!listId || !userId || !mediaRow) return { data: null, error: null, row: null };

  const row = {
    list_id: listId,
    user_id: userId,
    ...mediaRow,
    genre_ids: genreIdsFromItem(item),
    provider_ids: providerIds,
    streaming_date: streamingDate,
  };

  const { data, error } = await supabase
    .from('list_items')
    .insert(row)
    .select()
    .single();

  // A unique-violation (23505 / HTTP 409) means the title is already on this
  // list — a concurrent add or a stale isInList won the race. That is "already
  // saved", not an error: re-read the winner and return it as success so the
  // caller never fires action_failed or shows an error toast.
  //
  // list_items is unique on (list_id, tmdb_id) today, so the row in the way
  // can be the OTHER type with the same number (saving tv 1399 while movie
  // 1399 is on the list). That is not "already saved": nothing was written and
  // the show is not on the list, so the 23505 is returned and the caller
  // reports a failed save. The exception is an old row stored with the wrong
  // type, recognised by its name (see alreadySavedRow). The read takes every
  // row with the number rather than one, so it also holds if the key later
  // gains media_type and two rows share it.
  if (error && (error.code === '23505' || Number(error.status) === 409)) {
    const { data: holders } = await supabase
      .from('list_items')
      .select()
      .eq('list_id', listId)
      .eq('tmdb_id', row.tmdb_id);
    const existing = alreadySavedRow(holders, row);
    if (existing) return { data: existing, error: null, row };
    // Re-read failed, or the number is held by a different title — fall
    // through and surface the original error so the caller can still report a
    // genuine problem.
  }

  return { data, error, row };
}

// Shared by useFavorites' toggleFavorite (the "add" branch) and onboarding's
// bulk favourite-save, so both paths write the identical row shape.
export async function saveFavorite({ userId, item }) {
  const row = mediaIdentityRow(item);
  if (!userId || !row) return { data: null, error: null, row: null };

  // Insert, or do nothing when the key is taken. This used to update on
  // conflict, and user_favourites is unique on (user_id, tmdb_id): favouriting
  // tv 1399 while movie 1399 was a favourite rewrote the movie's row into the
  // show, so the movie silently stopped being a favourite. Doing nothing on
  // conflict can never overwrite what someone saved. The conflict target is
  // unchanged because it has to name a real constraint.
  const { data: written, error } = await supabase
    .from('user_favourites')
    .upsert({ user_id: userId, ...row, genre_ids: genreIdsFromItem(item) }, { onConflict: 'user_id,tmdb_id', ignoreDuplicates: true })
    .select();
  if (error) return { data: null, error, row };
  if (written?.[0]) return { data: written[0], error: null, row };

  // Nothing written, so the key is taken. By this same title (or an old row of
  // it stored with the wrong type, recognised by its name): already a
  // favourite, which is success. By a different title of the other media
  // type: not saved, and the caller reports it like any other failed save.
  const { data: holders, error: readError } = await supabase
    .from('user_favourites')
    .select()
    .eq('user_id', userId)
    .eq('tmdb_id', row.tmdb_id);
  const existing = alreadySavedRow(holders, row);
  if (existing) return { data: existing, error: null, row };
  return {
    data: null,
    error: readError ?? { code: '23505', message: 'user_favourites: this number is already a favourite as a different title of the other media type' },
    row,
  };
}

/**
 * Remove one title from a list. Pass `mediaType` whenever it is known: the
 * delete is then limited to that type, so removing movie 1399 can never take
 * tv 1399 with it. Without it the delete is by number alone, as before.
 * (list_items.media_type is not null, so a typed delete cannot miss an old
 * row for want of a value.)
 * @param {{ listId: string | null, tmdbId: number | string | null, userId?: string | null, mediaType?: string | null }} args
 */
export async function deleteListItem({ listId, tmdbId, userId, mediaType }) {
  if (!listId || !tmdbId) return { error: null };

  let query = supabase
    .from('list_items')
    .delete()
    .eq('list_id', listId)
    .eq('tmdb_id', Number(tmdbId));

  // Compared as given, not normalised: callers pass the loaded row's own
  // stored value when they have it, so the filter always matches that row.
  if (mediaType) query = query.eq('media_type', mediaType);

  // Defence-in-depth: also filter by user_id when provided (RLS should enforce this too)
  return userId ? query.eq('user_id', userId) : query;
}

/* The default watchlist every account gets. useWatchlist's bootstrap resolves
   it as part of loading items; this is the standalone path for callers that
   need the id without the hook — currently the home screen's lazy create, for
   accounts onboarded before the watchlist was guaranteed at signup.

   Reads before inserting rather than upserting: an upsert has to supply
   is_public, so losing the race would quietly reset a list the user had made
   public. lists carries a unique (user_id, name), so a genuine race surfaces
   as 23505 and is recovered by re-reading the winner.

   The row is named 'Watchlist', the name people see. It was 'My List' until
   migration 20261228100000 renamed the rows, and reads still accept the old
   name: this code can be live a few minutes before that migration runs. Once
   it has run, the database refuses a new 'My List' row, so the old name here
   is dead weight and can go in a later change. */
export const WATCHLIST_NAMES = ['Watchlist', 'My List'];
const DEFAULT_LIST_NAME = 'Watchlist';

/**
 * The watchlist among rows of `lists`: the new name wins if someone has both.
 * @template {{ name?: string | null }} T
 * @param {T[] | null | undefined} rows
 * @returns {T | null}
 */
export function pickWatchlist(rows) {
  for (const name of WATCHLIST_NAMES) {
    const row = (rows || []).find(item => item?.name === name);
    if (row) return row;
  }
  return null;
}

export async function getOrCreateMyListId({ userId, logger = console }) {
  if (!userId) return null;

  const readList = async () => {
    const { data, error } = await supabase
      .from('lists')
      .select('id, name')
      .eq('user_id', userId)
      .in('name', WATCHLIST_NAMES);
    return { listId: pickWatchlist(data)?.id ?? null, error };
  };

  const existing = await readList();
  if (existing.error) {
    logger.warn('[userMedia] read watchlist failed:', existing.error);
    return null;
  }
  if (existing.listId) return existing.listId;

  const { data, error } = await supabase
    .from('lists')
    .insert({ user_id: userId, name: DEFAULT_LIST_NAME, is_public: false })
    .select('id')
    .single();

  if (!error && data?.id) return data.id;

  if (error?.code === '23505') {
    const retry = await readList();
    if (retry.error) {
      logger.warn('[userMedia] retry read watchlist failed:', retry.error);
      return null;
    }
    return retry.listId;
  }

  logger.warn('[userMedia] create watchlist failed:', error);
  return null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/* The unique constraint every history upsert targets. Named once so the app
   cannot drift from the database: it must stay in step with
   history_user_id_tmdb_id_media_type_key (migration 20260806000001).
   Naming a constraint that no longer exists does not fail loudly — PostgREST
   returns 42P10 and the write simply never happens, which is how the import
   spent two weeks silently writing nothing. media_type is part of the key
   because TMDB numbers movies and TV separately: movie 262 and tv 262 are
   unrelated titles. watched_at is not: history holds one row per title, so a
   second watch updates that row rather than adding another. */
export const HISTORY_CONFLICT_TARGET = 'user_id,tmdb_id,media_type';

/** Targeted existence check — does NOT load the full history list. */
export async function findHistoryEntry({ userId, tmdbId, mediaType }) {
  if (!userId || !tmdbId) return null;
  const { data } = await supabase
    .from('history')
    .select('id')
    .eq('user_id', userId)
    .eq('tmdb_id', Number(tmdbId))
    .eq('media_type', mediaType)
    .limit(1)
    .maybeSingle();
  return data || null;
}

export async function logWatchedItem({ userId, item, rating, note, dnf, watchedAt = localDateStr() }) {
  const mediaRow = baseMediaRow(item);
  if (!userId || !mediaRow) return { data: null, error: null, row: null };

  // Validate watchedAt format to prevent bad date strings reaching the DB
  const safeWatchedAt = DATE_RE.test(watchedAt) ? watchedAt : localDateStr();

  const row = {
    user_id: userId,
    ...mediaRow,
    // Mirrors saveListItem. Discover's genre filter reads genre_ids off both
    // list_items and history, so leaving this off made every watched title
    // match no genre. Column is nullable here, unlike list_items', so default
    // to [] rather than null to keep the two arms shaped the same.
    genre_ids: genreIdsFromItem(item),
    watched_at: safeWatchedAt,
  };

  // The upsert updates only the columns it is sent, so a field the caller left
  // undefined must stay off the row entirely. Sending the defaults here meant
  // every date-only watch (the status menu, finishing a series, favouriting) of a
  // title you had already reviewed wiped its rating and note and reset dnf.
  // An explicit null is still how a caller clears one. New rows pick up the
  // column defaults (null, null, false).
  if (rating !== undefined) row.rating = normalizeRating(rating) || null;
  if (note !== undefined) row.note = note;
  if (dnf !== undefined) row.dnf = dnf ?? false;

  // One row per title: watching something again updates the row already there,
  // moving its date, so duplicate taps and re-imports don't pile up either.
  const { data, error } = await supabase
    .from('history')
    .upsert(row, { onConflict: HISTORY_CONFLICT_TARGET })
    .select()
    .single();

  // Signalling belongs to the write, not to whoever called it. Every caller
  // used to emit this itself and one of them (markEpisodeWatched) simply
  // didn't, so ticking an episode left every mounted useHistory stale.
  if (data && !error) emit(HISTORY_CHANGED_EVENT);

  return { data, error, row };
}

/**
 * Delete a user's entire watch history.
 *
 * Both settings screens ran this as a bare `.delete()` and neither signalled
 * it, so after clearing your history a mounted useHistory kept serving the
 * rows that no longer existed — My Lists still listed them and isWatched()
 * still returned true. Mobile also discarded the error entirely.
 *
 * @param {{ userId: string }} args
 * @returns {Promise<{ error: any }>}
 */
export async function clearWatchHistory({ userId }) {
  if (!userId) return { error: null };

  const { error } = await supabase.from('history').delete().eq('user_id', userId);
  if (!error) emit(HISTORY_CHANGED_EVENT);
  else reportActionFailure(FAILED_ACTIONS.HISTORY_CLEAR, error);

  return { error };
}

/**
 * Empty the Saved list and/or all series progress (Settings' bulk clear).
 * Custom lists are deleted through useCustomLists, not here.
 *
 * Both settings screens open-coded this; mobile ignored every error and
 * reported watchlist_cleared regardless, so a failed clear looked like a
 * successful one.
 *
 * @param {{ userId: string, saved?: boolean, watching?: boolean }} args
 * @returns {Promise<{ error: any }>} the first failure, if any
 */
export async function clearSavedAndWatching({ userId, saved = false, watching = false }) {
  if (!userId || (!saved && !watching)) return { error: null };

  const fail = (error) => {
    reportActionFailure(FAILED_ACTIONS.WATCHLIST_CLEAR, error, {
      fields: [saved && 'saved', watching && 'watching'].filter(Boolean),
    });
    return { error };
  };

  let myListId = null;
  if (saved) {
    const { data, error } = await supabase.from('lists')
      .select('id, name').eq('user_id', userId).in('name', WATCHLIST_NAMES);
    if (error) return fail(error);
    myListId = pickWatchlist(data)?.id ?? null;
  }

  const results = await Promise.all([
    myListId ? supabase.from('list_items').delete().eq('list_id', myListId) : { error: null },
    watching ? supabase.from('watching_progress').delete().eq('user_id', userId) : { error: null },
  ]);
  const error = results.find(r => r.error)?.error ?? null;
  return error ? fail(error) : { error: null };
}

// The columns a removed history row is written back with (undo toast). `id`
// is left out: it is an integer sequence, and the row gets a fresh one.
const HISTORY_RESTORE_COLUMNS = ['user_id', 'tmdb_id', 'media_type', 'title', 'poster_path', 'release_date', 'genre_ids', 'rating', 'note', 'dnf', 'mood', 'watched_at', 'created_at'];

/**
 * Put a removed history entry back exactly as it was: rating, review, date.
 * The undo toast's revert for useHistory.removeEntry. A duplicate key means
 * the title was logged again in the meantime, which counts as restored.
 * @param {Record<string, any>} entry the row as it was before removal
 */
export async function restoreHistoryEntry(entry) {
  const row = {};
  for (const column of HISTORY_RESTORE_COLUMNS) if (entry?.[column] !== undefined) row[column] = entry[column];
  const { error } = await supabase.from('history').insert(row);
  if (error && error.code !== '23505') throw error;
  emit(HISTORY_CHANGED_EVENT);
}

