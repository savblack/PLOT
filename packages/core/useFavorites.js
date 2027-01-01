import { useState, useEffect, useCallback, useRef } from 'react';
import { readSnapshot, writeSnapshot } from './deviceSnapshot.js';
import { supabase } from './supabase.js';
import { mediaIdentityRow, tmdbIdFromItem } from './media.js';
import { findHistoryEntry, logWatchedItem, saveFavorite, findTitle, hasTitle, matchesTitle, statedMediaType } from './userMedia.js';
import { readAllPages } from './pagedRead.js';
import { markMediaAsWatched } from './mediaStatus.js';
import { on, emit, HISTORY_CHANGED_EVENT, FAVOURITES_CHANGED_EVENT } from './events.js';
import { getConfig } from './config.js';
import { reportActionFailure, reportLoadFailure, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';
import { registerUndo, removalConfirmed, restoreRow, UNDO_ACTIONS } from './undo.js';

/**
 * Favourited titles for a user.
 *
 * `isFavorite` takes the title it is asking about (the item itself, or just a
 * media type) because a TMDB number names a movie and an unrelated show; see
 * userMedia.js. Left off, it matches on the number alone, as before.
 * @param {string|null|undefined} userId
 * @param {{ watching?: any, watchlist?: any }} [deps] - sibling hooks consulted
 *   (and updated) when favouriting defaults a title's watch status to watched.
 * @returns {{
 *   favorites: any[];
 *   loading: boolean;
 *   isFavorite: (tmdbId: number, ref?: import('./userMedia.js').TitleRef) => boolean;
 *   toggleFavorite: (item: any, opts?: { undo?: import('./undo.js').UndoOption }) => Promise<any>;
 * }}
 */
const SNAPSHOT = 'favorites';

export function useFavorites(userId, { watching, watchlist } = {}) {
  // The first render draws from the copy kept on the device, when there is
  // one (deviceSnapshot.js). The load below still runs at once and replaces
  // it; `loading` is only true when there is no copy.
  const [favorites, setFavorites] = useState(() => readSnapshot(userId, SNAPSHOT) ?? []);
  const [loading,   setLoading]   = useState(() => !readSnapshot(userId, SNAPSHOT));
  // The account whose rows came from the server, and the one whose device
  // copy the state above started from.
  const loadedFor = useRef(null);
  const shownFor = useRef(readSnapshot(userId, SNAPSHOT) ? userId : null);

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    if (loadedFor.current !== userId && shownFor.current !== userId) {
      // The account arrived after the first render: show its device copy now.
      const copy = readSnapshot(userId, SNAPSHOT);
      if (copy) { setFavorites(copy); setLoading(false); }
      shownFor.current = userId;
    }
    try {
      // Paged: one request stops at 1,000 rows with no error. `id` breaks ties
      // (created_at can repeat after an import) so pages never overlap.
      const rows = await readAllPages((from, to) => supabase
        .from('user_favourites')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to));
      setFavorites(rows);
      loadedFor.current = userId;
    } catch (error) {
      // As before, a failed load shows no favourites rather than a stale or
      // partial set (a partial one would read as "these are all of them").
      reportLoadFailure(FAILED_LOADS.FAVOURITES, error);
      // Not loaded any more: the empty set below must not replace the device copy.
      loadedFor.current = null;
      setFavorites([]);
    }
    setLoading(false);
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading is delegated to the stable loader callback
  useEffect(() => { load(); }, [load]);
  useEffect(() => on(FAVOURITES_CHANGED_EVENT, load), [load]);

  // Keep the device copy in step with the server's rows and every change since.
  useEffect(() => {
    if (userId && loadedFor.current === userId) writeSnapshot(userId, SNAPSHOT, favorites);
  }, [userId, favorites]);

  const isFavorite = useCallback(
    (tmdbId, ref) => hasTitle(favorites, tmdbId, ref),
    [favorites]
  );

  /* Liking a title is a strong signal you've already seen it, so favouriting
     defaults the watch status to watched — same transition the manual "Mark
     as Watched" action makes (clears an in-progress "watching"/"want to
     watch" state to match). Only runs on not-favourite → favourite, and only
     when nothing has logged a watch for this title yet, so it never
     overwrites an existing history entry (e.g. a past watch, or dnf) and
     unfavouriting never touches watch status — the user can always change it
     manually afterwards. */
  const defaultToWatched = useCallback(async (item, tmdbId, mediaType) => {
    try {
      const existing = await findHistoryEntry({ userId, tmdbId, mediaType });
      if (existing) return;

      let insertedId = null;
      const result = await markMediaAsWatched({
        logWatched: async () => {
          const { data, error } = await logWatchedItem({ userId, item });
          if (error || !data) return false;
          insertedId = data.id;
          return true;
        },
        clearWatching:   () => watching.stopWatching(tmdbId),
        removeFromSaved: () => watchlist.removeFromList(tmdbId, { mediaType, title: item?.title || item?.name }),
        rollbackHistory: async () => {
          if (!insertedId) return;
          await supabase.from('history').delete().eq('id', insertedId);
          emit(HISTORY_CHANGED_EVENT);
        },
        mediaType,
        isWatching: !!watching?.isWatching?.(tmdbId, mediaType),
        inList:     !!watchlist?.isInList?.(tmdbId, { media_type: mediaType, title: item?.title || item?.name }),
      });

      if (!result.ok) console.error('[useFavorites] could not default watch status to watched:', result.error);
    } catch (e) {
      console.error('[useFavorites] default-to-watched failed', e);
    }
  }, [userId, watching, watchlist]);

  // An unfavourite offers undo (see undo.js) unless the caller passes
  // undo: false. Like the bookmark, the heart is always one direct tap.
  const toggleFavorite = useCallback(async (item, opts) => {
    if (!userId) return;
    const tmdbId = tmdbIdFromItem(item);
    if (!tmdbId) return;

    // Only the type the item states. With none, the match is on the number
    // alone, as before.
    const statedType = statedMediaType(item);

    if (isFavorite(tmdbId, item)) {
      const previous = favorites;
      // The one row being removed. Its stored type scopes the delete, so
      // unfavouriting the movie can never take the show with the same number.
      // (user_favourites.media_type is not null, so the filter cannot miss an
      // old row for want of a value.)
      const removed = findTitle(previous, tmdbId, item);
      // Held only under the other type and the item brought no name to prove
      // it is the same title: leave that row alone.
      if (!removed) return;
      if (!(await removalConfirmed(opts?.undo ?? true))) return;
      const removedType = removed?.media_type ?? statedType;
      setFavorites(prev => prev.filter(f => f !== removed));

      let removal = supabase.from('user_favourites')
        .delete()
        .eq('user_id', userId)
        .eq('tmdb_id', tmdbId);
      if (removedType) removal = removal.eq('media_type', removedType);
      const { error } = await removal;

      if (error) {
        console.error('Failed to remove favourite', error);
        setFavorites(previous);
        reportActionFailure(FAILED_ACTIONS.FAVOURITE_REMOVE, error, {
          tmdb_id: tmdbId, media_type: removedType,
        });
      } else {
        // Analytics seam (platform-injected; see config.js) — fired from the one
        // canonical spot so every surface that toggles a favourite is covered.
        getConfig().onFavourite?.({
          tmdb_id: tmdbId,
          media_type: removed?.media_type,
          favourited: false,
        });
        if (removed) {
          registerUndo(opts?.undo ?? true, {
            action: UNDO_ACTIONS.FAVOURITE_REMOVE,
            title: removed.title,
            revert: async () => {
              await restoreRow('user_favourites', removed);
              emit(FAVOURITES_CHANGED_EVENT);
            },
          });
        }
      }
    } else {
      const row = mediaIdentityRow(item);
      if (!row) return;

      const optimistic = {
        id: `optimistic-${row.media_type}-${tmdbId}`,
        user_id: userId,
        ...row,
      };
      setFavorites(prev => (
        prev.some(f => matchesTitle(f, tmdbId, item)) ? prev : [optimistic, ...prev]
      ));

      // Refused (as an error) when the number is already a favourite under
      // the other media type: see saveFavorite. Only the optimistic row comes
      // back out, so that other favourite stays on screen.
      const { data, error } = await saveFavorite({ userId, item });

      if (error) {
        console.error('Failed to save favourite', error);
        setFavorites(prev => prev.filter(f => f.id !== optimistic.id));
        reportActionFailure(FAILED_ACTIONS.FAVOURITE_ADD, error, { tmdb_id: tmdbId, media_type: row.media_type });
        return;
      }

      if (data) {
        setFavorites(prev => [data, ...prev.filter(f => f.id !== optimistic.id && f.id !== data.id)]);
        getConfig().onFavourite?.({ tmdb_id: tmdbId, media_type: row.media_type, favourited: true });
        await defaultToWatched(item, tmdbId, row.media_type);
      }
    }
  }, [userId, favorites, isFavorite, defaultToWatched]);

  return { favorites, loading, isFavorite, toggleFavorite };
}
