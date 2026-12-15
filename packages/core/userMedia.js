import { supabase } from './supabase.js';
import { baseMediaRow, mediaIdentityRow, genreIdsFromItem } from './media.js';
import { localDateStr } from './date.js';
import { normalizeRating } from './ratings.js';
import { emit, HISTORY_CHANGED_EVENT } from './events.js';
import { reportActionFailure, FAILED_ACTIONS } from './actionFailures.js';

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
  if (error && (error.code === '23505' || Number(error.status) === 409)) {
    const { data: existing } = await supabase
      .from('list_items')
      .select()
      .eq('list_id', listId)
      .eq('tmdb_id', row.tmdb_id)
      .maybeSingle();
    if (existing) return { data: existing, error: null, row };
    // Re-read failed — fall through and surface the original error so the
    // caller can still report a genuine problem.
  }

  return { data, error, row };
}

// Shared by useFavorites' toggleFavorite (the "add" branch) and onboarding's
// bulk favourite-save, so both paths write the identical row shape.
export async function saveFavorite({ userId, item }) {
  const row = mediaIdentityRow(item);
  if (!userId || !row) return { data: null, error: null, row: null };

  const { data, error } = await supabase
    .from('user_favourites')
    .upsert({ user_id: userId, ...row, genre_ids: genreIdsFromItem(item) }, { onConflict: 'user_id,tmdb_id' })
    .select()
    .single();

  return { data, error, row };
}

export async function deleteListItem({ listId, tmdbId, userId }) {
  if (!listId || !tmdbId) return { error: null };

  const query = supabase
    .from('list_items')
    .delete()
    .eq('list_id', listId)
    .eq('tmdb_id', Number(tmdbId));

  // Defence-in-depth: also filter by user_id when provided (RLS should enforce this too)
  return userId ? query.eq('user_id', userId) : query;
}

/* The default watchlist every account gets. useWatchlist's bootstrap resolves
   it as part of loading items; this is the standalone path for callers that
   need the id without the hook — currently the home screen's lazy create, for
   accounts onboarded before My List was guaranteed at signup.

   Reads before inserting rather than upserting: an upsert has to supply
   is_public, so losing the race would quietly reset a list the user had made
   public. lists carries a unique (user_id, name), so a genuine race surfaces
   as 23505 and is recovered by re-reading the winner. */
const DEFAULT_LIST_NAME = 'My List';

export async function getOrCreateMyListId({ userId, logger = console }) {
  if (!userId) return null;

  const readList = async () => {
    const { data, error } = await supabase
      .from('lists')
      .select('id')
      .eq('user_id', userId)
      .eq('name', DEFAULT_LIST_NAME)
      .maybeSingle();
    return { listId: data?.id ?? null, error };
  };

  const existing = await readList();
  if (existing.error) {
    logger.warn('[userMedia] read My List failed:', existing.error);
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
      logger.warn('[userMedia] retry read My List failed:', retry.error);
      return null;
    }
    return retry.listId;
  }

  logger.warn('[userMedia] create My List failed:', error);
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
      .select('id').eq('user_id', userId).eq('name', 'My List').maybeSingle();
    if (error) return fail(error);
    myListId = data?.id ?? null;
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

