import { readMyList } from './listReads.js';
import { readSnapshot, writeSnapshot } from './deviceSnapshot.js';
import { on, emit, LISTS_CHANGED_EVENT } from './events.js';
import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from './supabase.js';
import { tmdb, getTmdbRegion } from './tmdb.js';
import { providerIdsForRegion, tmdbIdFromItem } from './media.js';
import { deleteListItem, saveListItem, findTitle, hasTitle, withoutTitle, heldOnlyAsOtherType, statedMediaType } from './userMedia.js';
import { getConfig } from './config.js';
import { localDateStr } from './date.js';
import { reportActionFailure, reportLoadFailure, isReadOnlyRefusal, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';
import { registerUndo, removalConfirmed, restoreRow, UNDO_ACTIONS } from './undo.js';

/** A movie that first opened longer ago than this is out everywhere that matters. */
export const REGIONAL_DATE_LOOKBACK_DAYS = 120;

/**
 * Whether a movie being saved should have its release date looked up for the
 * user's region. A title from a details page already has it (it carries
 * `release_dates`, and tmdb.js swapped the regional date in). One from a
 * trending grid, a search row or a recommendation has TMDB's primary date only, the first
 * release anywhere, which can be days or weeks before the user's country.
 * Only recent and coming movies are worth the request.
 * @param {{ media_type?: string, release_date?: string | null, release_dates?: unknown }} item
 * @param {string} sinceStr local YYYY-MM-DD; a primary date before it is left alone
 * @returns {boolean}
 */
export function needsRegionalMovieDates(item, sinceStr) {
  if (!item || item.media_type !== 'movie' || item.release_dates) return false;
  // A title from a theaters or now-streaming rail (it carries `_cinema`) was
  // found by a region-filtered search, so its date is already this region's:
  // the cinema date on one rail, the digital date on the other. Looking it up
  // again would swap a digital date for the cinema run months earlier.
  if (item._cinema != null) return false;
  return !item.release_date || item.release_date >= sinceStr;
}

/** Fire-and-forget: enqueue a watchlist change to the Trakt outbox. */
function enqueueTraktAction(userId, integrationId, action, payload) {
  supabase
    .from('integration_outbox')
    .insert({
      user_id:        userId,
      integration_id: integrationId,
      action,
      payload,
      status: 'pending',
    })
    .then(() => {})
    .catch(e => console.warn('[useWatchlist] trakt outbox insert failed:', e));
}

/**
 * The watchlist for a user.
 *
 * A TMDB number names a movie and an unrelated show, so `isInList` takes the
 * title it is asking about: the item itself ({ media_type, title | name }),
 * or just a media type. `removeFromList` takes `mediaType` and `title`. Pass
 * both whenever the caller has them: the name is how an old row saved with
 * the wrong type is still recognised (see userMedia.js). Left off, both match
 * on the number alone (the old behaviour, kept for callers that only hold a
 * number).
 * @param {string|null|undefined} userId
 * @returns {{
 *   items: any[];
 *   loading: boolean;
 *   error: string|null;
 *   isInList: (tmdbId: number, ref?: import('./userMedia.js').TitleRef) => boolean;
 *   addToList: (item: any, opts?: { source?: string }) => Promise<any>;
 *   removeFromList: (tmdbId: number, opts?: { undo?: import('./undo.js').UndoOption, mediaType?: string | null, title?: string | null }) => Promise<any>;
 *   toggle: (item: any, opts?: { source?: string, undo?: import('./undo.js').UndoOption }) => Promise<any>;
 *   reload: () => Promise<void>;
 * }}
 */
const SNAPSHOT = 'watchlist';

export function useWatchlist(userId) {
  // The first render draws from the copy of this account's list kept on the
  // device, when there is one (deviceSnapshot.js). The load below still runs
  // at once and replaces it; `loading` is only true when there is no copy.
  const [listId,    setListId]    = useState(() => readSnapshot(userId, SNAPSHOT)?.listId ?? null);
  const [items,     setItems]     = useState(() => readSnapshot(userId, SNAPSHOT)?.items ?? []);
  const [loading,   setLoading]   = useState(() => !readSnapshot(userId, SNAPSHOT));
  const [listError, setListError] = useState(null);

  // Cache the active Trakt integration ID so add/remove can enqueue outbox rows.
  const traktIntegrationId = useRef(null);
  useEffect(() => {
    if (!userId) return;
    supabase
      .from('media_integrations')
      .select('id')
      .eq('user_id', userId)
      .eq('provider', 'trakt')
      .eq('status', 'active')
      .maybeSingle()
      .then(({ data }) => { traktIntegrationId.current = data?.id ?? null; });
  }, [userId]);

  // The account whose list is on screen. `loading` is for the first load of
  // an account only: a reload (undo, every import tick) keeps the rows up, so
  // nothing gated on `loading` flashes. Switching account is a first load.
  const loadedFor = useRef(null);
  // The account whose device copy the state above started from, and the list
  // id last known for the account on screen.
  const shownFor = useRef(readSnapshot(userId, SNAPSHOT) ? userId : null);
  const knownListId = useRef(listId);

  /* ── Bootstrap: get or create the list ── */
  const bootstrap = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    setListError(null);
    if (loadedFor.current !== userId) {
      // A first load for this account. With a copy on the device the rows are
      // (or now go) on screen and nothing waits; without one this is the wait.
      const copy = readSnapshot(userId, SNAPSHOT);
      if (copy && shownFor.current !== userId) {
        setListId(copy.listId ?? null);
        setItems(copy.items ?? []);
      }
      setLoading(!copy);
      shownFor.current = userId;
      knownListId.current = copy?.listId ?? null;
    }

    try {
      // The list's id goes into state as soon as it is known, before its titles
      // are in, so a save made meanwhile has a list to go to (as before).
      const { listId: resolvedListId, items: listItems } = await readMyList({
        userId,
        knownListId: knownListId.current,
        onListId: (id) => { if (id) { setListId(id); knownListId.current = id; } },
      });

      if (!resolvedListId) {
        const msg = 'Could not get or create list';
        console.error('[useWatchlist]', msg);
        reportLoadFailure(FAILED_LOADS.WATCHLIST, null);
        setListError(msg);
        return;
      }

      listItems.sort((a,b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

      setItems(listItems || []);
      loadedFor.current = userId;
    } catch (e) {
      console.error('[useWatchlist] bootstrap failed:', e);
      reportLoadFailure(FAILED_LOADS.WATCHLIST, e);
      setListError(e?.message || 'Unknown error loading your list.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- bootstrap encapsulates the staged local state updates
  useEffect(() => { bootstrap(); }, [bootstrap]);
  useEffect(() => on(LISTS_CHANGED_EVENT, bootstrap), [bootstrap]);

  // Keep the device copy in step with what the server returned and with every
  // add and remove since. Not before the first load: until then `items` may
  // be the copy itself, or for one render the previous account's rows.
  useEffect(() => {
    if (userId && listId && loadedFor.current === userId) writeSnapshot(userId, SNAPSHOT, { listId, items });
  }, [userId, listId, items]);

  /* ── Check membership ── */
  const isInList = useCallback(
    (tmdbId, ref) => hasTitle(items, tmdbId, ref),
    [items]
  );

  /* ── Add item ── */
  // opts.source labels where the save came from ('in_app' default, 'deep_link'
  // for the /save processor) and is forwarded to the analytics seam below.
  const addToList = useCallback(async (item, opts) => {
    if (!listId || !userId) {
      if (getConfig().isDev) console.warn('[useWatchlist] addToList: not ready', { listId, userId });
      if (opts?.source === 'onboarding') {
        reportActionFailure(FAILED_ACTIONS.WATCHLIST_SAVE, null, { source: 'onboarding', kind: 'client_state' });
      }
      return null;
    }

    const tmdb_id = tmdbIdFromItem(item);
    if (!tmdb_id) {
      if (opts?.source === 'onboarding') {
        reportActionFailure(FAILED_ACTIONS.WATCHLIST_SAVE, null, { source: 'onboarding', kind: 'client_state' });
      }
      return null;
    }
    // Only the type the caller stated: an item with none is matched on its
    // number alone, as before. If the number is on the list as a different
    // title of the other type, the insert below is refused by the database
    // and reported.
    if (isInList(tmdb_id, item)) return null;

    // Extract provider IDs for the user's current region
    const region = getTmdbRegion();
    const providerIds = providerIdsForRegion(item, region);

    // A cinema movie needs its digital date, and a movie that did not come
    // from a details page needs its release date for this region (see
    // needsRegionalMovieDates). One request answers both.
    let streaming_date = null;
    let saved = item;
    if (item.media_type === 'movie' && (item._cinema || needsRegionalMovieDates(item, localDateStr(-REGIONAL_DATE_LOOKBACK_DAYS)))) {
      const dates = await tmdb.getRegionalMovieDates(tmdb_id).catch(() => null);
      if (item._cinema) streaming_date = dates?.digital || null;
      if (dates?.release && !item.release_dates) saved = { ...item, release_date: dates.release };
    }

    const { data, error, row } = await saveListItem({
      listId,
      userId,
      item: saved,
      providerIds,
      streamingDate: streaming_date || null,
    });

    if (error) {
      // A read-only refusal (the free plan, after the trial) is the database
      // doing its job, and the person is told so by reportActionFailure's
      // notice. Logging it as an error raised the red developer bar in test
      // builds for something that is not a fault.
      if (!isReadOnlyRefusal(error)) console.error('[useWatchlist] INSERT list_items failed:', error);
      reportActionFailure(FAILED_ACTIONS.WATCHLIST_SAVE, error, {
        tmdb_id, media_type: row?.media_type ?? item.media_type,
        ...(opts?.source ? { source: opts.source } : {}),
      });
      return null;
    }
    if (!data && opts?.source === 'onboarding') {
      reportActionFailure(FAILED_ACTIONS.WATCHLIST_SAVE, null, {
        tmdb_id, media_type: row?.media_type ?? item.media_type, source: 'onboarding',
      });
    }
    if (data) {
      // saveListItem can hand back a row that was already there (a lost race).
      setItems(prev => (prev.some(i => i.id === data.id) ? prev : [data, ...prev]));
      // Report the save through the platform-injected analytics seam. This is the
      // single place every genuinely-new add is emitted from (in-app tap and the
      // /save deep link both land here), so callers never double-count.
      getConfig().onWatchlistSave?.({
        tmdb_id,
        media_type: row?.media_type ?? item.media_type,
        source: opts?.source || 'in_app',
      });
      // Queue add to Trakt if connected
      if (traktIntegrationId.current) {
        enqueueTraktAction(userId, traktIntegrationId.current, 'trakt_watchlist_add', {
          tmdb_id:    row.tmdb_id,
          media_type: row.media_type,
          title:      row.title,
        });
      }
    }
    return data;
  }, [listId, userId, isInList]);

  /* ── Remove item ──
     opts.undo offers the removal to the undo toast (see undo.js). Leave it off
     when this is one step of a bigger action such as Mark as watched. */
  const removeFromList = useCallback(async (tmdbId, opts) => {
    if (!listId) return false;
    // Asked for the movie, and only the show with that number is saved (or the
    // other way round): there is nothing of that title to remove. An old row
    // stored with the wrong type is not this case when the caller's title
    // matches it; without a title to compare, the other type's row is kept.
    const ref = { media_type: opts?.mediaType, title: opts?.title };
    if (heldOnlyAsOtherType(items, tmdbId, ref)) return false;
    if (!(await removalConfirmed(opts?.undo))) return false;

    // The row this removal is about. Its own stored type scopes the delete, so
    // even a caller that passed only a number cannot take a second title with
    // the same number along. With no row loaded and no type given, the delete
    // is by number alone, as it always was.
    const removed = findTitle(items, tmdbId, ref);
    const mediaType = removed?.media_type ?? statedMediaType({ media_type: opts?.mediaType });

    const { error } = await deleteListItem({ listId, tmdbId, userId, mediaType });

    if (error) {
      console.error('[useWatchlist] DELETE list_items failed:', error);
      reportActionFailure(FAILED_ACTIONS.WATCHLIST_REMOVE, error, {
        tmdb_id: Number(tmdbId),
        media_type: mediaType ?? undefined,
      });
      return false;
    }
    setItems(prev => withoutTitle(prev, tmdbId, mediaType));

    // Report the removal through the platform-injected analytics seam (mirror of
    // onWatchlistSave in addToList) so every surface is covered from one place.
    getConfig().onWatchlistRemove?.({
      tmdb_id: Number(tmdbId),
      media_type: mediaType ?? 'movie',
      source: 'in_app',
    });

    // Queue remove from Trakt if connected
    if (traktIntegrationId.current) {
      enqueueTraktAction(userId, traktIntegrationId.current, 'trakt_watchlist_remove', {
        tmdb_id:    Number(tmdbId),
        media_type: mediaType ?? 'movie',
        title:      removed?.title ?? null,
      });
    }

    if (removed) {
      const integrationId = traktIntegrationId.current;
      registerUndo(opts?.undo, {
        action: UNDO_ACTIONS.WATCHLIST_REMOVE,
        title: removed.title,
        revert: async () => {
          await restoreRow('list_items', removed);
          emit(LISTS_CHANGED_EVENT);
          if (integrationId) {
            enqueueTraktAction(userId, integrationId, 'trakt_watchlist_add', {
              tmdb_id: removed.tmdb_id, media_type: removed.media_type, title: removed.title,
            });
          }
        },
      });
    }
    return true;
  }, [listId, userId, items]);

  /* ── Toggle ──
     A toggle is always one direct tap on a bookmark, never a step of a bigger
     action, so a toggle-off offers undo unless the caller passes undo: false.
     opts.source is forwarded to addToList, so a surface can label its saves
     (the Tonight picker's cards pass 'tonight'). */
  const toggle = useCallback(async (item, opts) => {
    const id = tmdbIdFromItem(item);
    if (!id) return;
    if (isInList(id, item)) await removeFromList(id, { undo: opts?.undo ?? true, mediaType: statedMediaType(item), title: item?.title || item?.name });
    else await addToList(item, opts);
  }, [isInList, addToList, removeFromList]);

  return { items, loading, error: listError, isInList, addToList, removeFromList, toggle, reload: bootstrap };
}
