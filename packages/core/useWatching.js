import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from './supabase.js';
import { tmdb } from './tmdb.js';
import { baseMediaRow, tmdbIdFromItem, normalizeMediaType } from './media.js';
import { getNextEpisodeProgress, isRewind } from './watchingProgress.js';
import { getConfig } from './config.js';
import { reportActionFailure, reportLoadFailure, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';
import { registerUndo, removalConfirmed, restoreRow, UNDO_ACTIONS } from './undo.js';
import { on, emit, WATCHING_CHANGED_EVENT, HISTORY_CHANGED_EVENT, EPISODES_CHANGED_EVENT } from './events.js';
import { episodeAlertsPromptForTick, noteEpisodeAlertsCandidate } from './episodeAlertsPrompt.js';
import { sortWatching, withLastActivity } from './watchingOrder.js';
import { readWatchingActivity } from './watchingActivity.js';
import { readAllPages } from './pagedRead.js';
import { readSnapshot, writeSnapshot } from './deviceSnapshot.js';

/** Put a show's episode pointer back where it was (undo toast). The old
 * updated_at goes back too, so undoing a tick does not move the show to the
 * front: the table's trigger keeps a timestamp the caller supplies
 * (20261110140000) and only stamps now() when the caller leaves it alone.
 * This is the only write that supplies one; every other write leaves it to
 * the database so a device's clock never lands in the table. */
export async function restorePointer(userId, before) {
  const { error } = await supabase
    .from('watching_progress')
    .update({
      current_season:  before.current_season,
      current_episode: before.current_episode,
      updated_at:      before.updated_at,
    })
    .eq('user_id', userId)
    .eq('tmdb_id', Number(before.tmdb_id));
  if (error) throw error;
  emit(WATCHING_CHANGED_EVENT);
}

/**
 * Swap one show's row for the server's fresh copy, keeping the activity read
 * from the other sources, and put the list back in last-watched order.
 * @template {{ tmdb_id: number, last_activity_at?: string | null }} T
 * @param {T[]} rows @param {number} tmdbId @param {T} data
 * @returns {T[]}
 */
export function replaceWatchingRow(rows, tmdbId, data) {
  return sortWatching(rows.map(i => i.tmdb_id === Number(tmdbId)
    ? { ...data, last_activity_at: i.last_activity_at ?? null }
    : i));
}

/**
 * Run tasks that share a key one after another, in the order they were asked
 * for; tasks under different keys do not wait for each other. A task that
 * throws does not block the ones queued behind it.
 * @returns {<T>(key: any, task: () => Promise<T> | T) => Promise<T>}
 */
export function createKeyedQueue() {
  const tails = new Map();
  return (key, task) => {
    const run = (tails.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    tails.set(key, tail);
    tail.then(() => { if (tails.get(key) === tail) tails.delete(key); });
    return run;
  };
}

/** How many shows one session looks up a first air date and genres for (see fillShowFacts). */
export const SHOW_FACTS_FILL_LIMIT = 24;

/**
 * The shows still missing a first air date or their genres that this session
 * has not tried yet, in the order they are shown, up to what is left of the
 * session's limit.
 * @template {{ tmdb_id: number, release_date?: string | null, genre_ids?: number[] | null }} T
 * @param {T[]} rows
 * @param {Set<number>} tried
 * @param {number} [limit]
 * @returns {T[]}
 */
export function rowsMissingShowFacts(rows, tried, limit = SHOW_FACTS_FILL_LIMIT) {
  const room = Math.max(0, limit - tried.size);
  return rows.filter(row => (!row.release_date || row.genre_ids == null) && !tried.has(row.tmdb_id)).slice(0, room);
}

/**
 * What to write for one row: only what the row lacks and TMDB has.
 * @param {{ release_date?: string | null, genre_ids?: number[] | null }} row
 * @param {{ release_date?: string | null, genre_ids?: number[] | null } | null} facts
 * @returns {{ release_date?: string, genre_ids?: number[] } | null} null when there is nothing to write
 */
export function showFactsPatch(row, facts) {
  /** @type {{ release_date?: string, genre_ids?: number[] }} */
  const patch = {};
  if (!row.release_date && typeof facts?.release_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(facts.release_date)) {
    patch.release_date = facts.release_date;
  }
  if (row.genre_ids == null && Array.isArray(facts?.genre_ids)) {
    patch.genre_ids = facts.genre_ids.map(Number).filter(id => Number.isInteger(id));
  }
  return Object.keys(patch).length ? patch : null;
}

/**
 * Fill in watching_progress.release_date and genre_ids (20261218120000) for
 * rows that lack them, one show at a time, from the show's TMDB details. Rows
 * saved before the columns existed have neither, and startWatching sends
 * neither, so that a build older than the columns keeps working. The write
 * names only those two columns; the table's trigger keeps updated_at for such
 * a write, so a show does not move in Watching.
 *
 * A failed write stops the rest: the columns may not be there yet, or the
 * account is read-only. Nothing is reported, because nobody asked for this.
 * @param {string} userId
 * @param {Array<{ tmdb_id: number, release_date?: string | null, genre_ids?: number[] | null }>} rows
 * @param {{
 *   fetchFacts?: (tmdbId: number) => Promise<{ release_date?: string | null, genre_ids?: number[] | null } | null>,
 *   onFilled?: (tmdbId: number, patch: { release_date?: string, genre_ids?: number[] }) => void,
 *   stillWanted?: () => boolean,
 * }} [opts]
 * @returns {Promise<{ filled: number, stopped: boolean }>}
 */
export async function fillShowFacts(userId, rows, { fetchFacts = tvShowFacts, onFilled, stillWanted } = {}) {
  let filled = 0;
  for (const row of rows) {
    if (stillWanted && !stillWanted()) return { filled, stopped: true };
    const patch = showFactsPatch(row, await fetchFacts(row.tmdb_id).catch(() => null));
    if (!patch) continue;
    if (stillWanted && !stillWanted()) return { filled, stopped: true };
    const { data, error } = await supabase
      .from('watching_progress')
      .update(patch)
      .eq('user_id', userId)
      .eq('tmdb_id', Number(row.tmdb_id))
      .select('tmdb_id');
    if (error) return { filled, stopped: true };
    // No row written: the show was stopped meanwhile.
    if (!data?.length) continue;
    filled += 1;
    onFilled?.(Number(row.tmdb_id), patch);
  }
  return { filled, stopped: false };
}

async function tvShowFacts(tmdbId) {
  const result = await tmdb.getDetails('tv', tmdbId);
  if (!result?.ok || !result.data) return null;
  return {
    release_date: result.data.first_air_date || null,
    genre_ids: Array.isArray(result.data.genres) ? result.data.genres.map(g => g.id) : null,
  };
}

/**
 * Every watching_progress row for a user. Paged, because one request stops at
 * 1,000 rows with no error and someone who imported more shows than that lost
 * the oldest from view. Ordered by `id`: unique and never rewritten, so pages
 * cannot overlap, where `updated_at` moves whenever an episode is ticked. The
 * caller sorts for display (sortWatching).
 * @param {string} userId
 * @returns {Promise<any[]>} throws if any page fails
 */
export function readWatchingRows(userId) {
  return readAllPages((from, to) => supabase
    .from('watching_progress')
    .select('*')
    .eq('user_id', userId)
    .order('id')
    .range(from, to));
}

/**
 * Currently-watching shows + episode progress for a user, last watched first
 * (see watchingOrder.js).
 *
 * watching_progress has no media_type column: it only ever holds shows. So
 * its writes need no type, but a movie can share a show's number, and
 * `isWatching` / `getProgress` take an optional media type so a movie's page
 * is never told it is "being watched".
 * @param {string|null|undefined} userId
 * @returns {{
 *   items: any[];
 *   loading: boolean;
 *   error: boolean;
 *   startWatching: (item: any, opts?: { source?: string }) => Promise<any>;
 *   markEpisodeWatched: (tmdbId: number, opts?: { undo?: import('./undo.js').UndoOption }) => Promise<any>;
 *   stopWatching: (tmdbId: number, opts?: { undo?: import('./undo.js').UndoOption }) => Promise<any>;
 *   setProgress: (tmdbId: number, season: number, episode: number, opts?: { reason?: 'episode' | 'season', undo?: import('./undo.js').UndoOption }) => Promise<{ ok: boolean; code?: string; error?: string|null; data?: any }>;
 *   fetchSeason: (tmdbId: number, seasonNum: number) => Promise<any>;
 *   isWatching: (tmdbId: number, mediaType?: string | null) => boolean;
 *   getProgress: (tmdbId: number, mediaType?: string | null) => any;
 *   reload: () => Promise<void>;
 * }}
 */
const SNAPSHOT = 'watching';

export function useWatching(userId) {
  // The first render draws from the copy kept on the device, when there is
  // one (deviceSnapshot.js). The load below still runs at once and replaces
  // it; `loading` is only true when there is no copy.
  const [items,   setItems]   = useState(() => readSnapshot(userId, SNAPSHOT) ?? []);
  const [loading, setLoading] = useState(() => !readSnapshot(userId, SNAPSHOT));
  const [error,   setError]   = useState(false);
  const seasonCache = useRef({}); // keyed by "tmdbId-sN" — useRef avoids re-creating fetchSeason on every write
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);
  // The account whose rows are on screen. `loading` is for the first load of
  // an account only: a reload (undo, every import tick) keeps the rows up, so
  // nothing gated on `loading` flashes. Switching account is a first load.
  const loadedFor = useRef(null);
  // The account whose device copy the state above started from.
  const shownFor = useRef(readSnapshot(userId, SNAPSHOT) ? userId : null);
  // One episode tick per show at a time (see markEpisodeWatched).
  const [queueTick] = useState(createKeyedQueue);

  /* ── Load all watching_progress rows ── */
  const loadWatching = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    setError(false);
    if (loadedFor.current !== userId) {
      // A first load for this account: its device copy goes on screen if it
      // is not there already, and only an account with no copy waits.
      const copy = readSnapshot(userId, SNAPSHOT);
      if (copy && shownFor.current !== userId) { itemsRef.current = copy; setItems(copy); }
      setLoading(!copy);
      shownFor.current = userId;
    }
    try {
      const data = await readWatchingRows(userId);
      // select('*') includes last_activity_at, the outside activity.
      const sorted = sortWatching(data);
      itemsRef.current = sorted;
      setItems(sorted);
      loadedFor.current = userId;
    } catch (e) {
      console.error('[useWatching] load failed', e);
      setError(true);
      reportLoadFailure(FAILED_LOADS.WATCHING, e);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading is delegated to the stable loader callback
  useEffect(() => { loadWatching(); }, [loadWatching]);
  useEffect(() => on(WATCHING_CHANGED_EVENT, loadWatching), [loadWatching]);

  // Keep the device copy in step with the server's rows and every change
  // since. Not before the first load: until then `items` may be the copy
  // itself, or for one render the previous account's rows.
  useEffect(() => {
    if (userId && loadedFor.current === userId) writeSnapshot(userId, SNAPSHOT, items);
  }, [userId, items]);

  /* ── Re-read activity when an episode or show is logged elsewhere ── */
  // History, the title page's episode grid and imports never write the
  // pointer; their triggers move last_activity_at instead. Without this a
  // show logged there would not move up until the next full load. Only the
  // order changes; no loading state.
  // First air dates and genres for rows that lack them (see fillShowFacts). One
  // run at a time; a show is tried once a session, whatever TMDB had for it.
  const fillTried = useRef(/** @type {Set<number>} */ (new Set()));
  const fillState = useRef({ running: false, off: false, userId: /** @type {string|null|undefined} */ (null) });
  useEffect(() => {
    const state = fillState.current;
    if (state.userId !== userId) { fillTried.current = new Set(); state.off = false; state.userId = userId; }
    // loadedFor: on an account switch `items` is still the last account's for one render.
    if (!userId || loading || loadedFor.current !== userId || state.running || state.off) return;
    const missing = rowsMissingShowFacts(items, fillTried.current);
    if (!missing.length) return;
    missing.forEach(row => fillTried.current.add(row.tmdb_id));
    state.running = true;
    fillShowFacts(userId, missing, {
      stillWanted: () => fillState.current.userId === userId,
      onFilled: (tmdbId, patch) => {
        if (fillState.current.userId !== userId) return;
        setItems(prev => prev.map(i => i.tmdb_id === tmdbId ? { ...i, ...patch } : i));
      },
    }).then(result => {
      if (result.stopped && fillState.current.userId === userId) state.off = true;
    }).finally(() => { state.running = false; });
  }, [userId, loading, items]);

  const refreshActivity = useCallback(async () => {
    const ids = itemsRef.current.map(r => r.tmdb_id);
    if (!userId || !ids.length) return;
    const activity = await readWatchingActivity(userId, ids);
    if (!activity) return; // failed read: keep the current order
    setItems(prev => sortWatching(withLastActivity(
      prev.map(({ last_activity_at: _stale, ...row }) => row),
      activity,
    )));
  }, [userId]);
  useEffect(() => {
    const offHistory = on(HISTORY_CHANGED_EVENT, refreshActivity);
    const offEpisodes = on(EPISODES_CHANGED_EVENT, refreshActivity);
    return () => { offHistory(); offEpisodes(); };
  }, [refreshActivity]);

  /* ── Fetch season data (ref-cached — stable identity, no re-render on write) ── */
  const fetchSeason = useCallback(async (tmdbId, seasonNum) => {
    const key = `${tmdbId}-s${seasonNum}`;
    if (seasonCache.current[key]) return seasonCache.current[key];
    const data = await tmdb.getSeason(tmdbId, seasonNum);
    if (data) seasonCache.current[key] = data;
    return data;
  }, []); // stable — seasonCache is a ref, never triggers recreation

  /* ── Start watching a show ── */
  const startWatching = useCallback(async (item, opts) => {
    if (!userId) return null;
    const tmdb_id = tmdbIdFromItem(item);
    const mediaRow = baseMediaRow(item, { fallbackType: 'tv' });
    if (!tmdb_id || !mediaRow) return null;

    const { data, error } = await supabase
      .from('watching_progress')
      .upsert({
        user_id:         userId,
        tmdb_id,
        title:           mediaRow.title,
        poster_path:     mediaRow.poster_path,
        current_season:  1,
        current_episode: 1,
        // No updated_at: the database stamps its own now() (see restorePointer).
      }, { onConflict: 'user_id,tmdb_id' })
      .select()
      .single();

    if (!error && data) {
      setItems(prev => sortWatching([data, ...prev.filter(i => i.tmdb_id !== tmdb_id)]));
      // Analytics seam (platform-injected; see config.js). Series progress is
      // reported from these canonical spots so both apps get it for free.
      getConfig().onWatchProgress?.({ tmdb_id, action: 'started', ...(opts?.source ? { source: opts.source } : {}) });
    } else {
      reportActionFailure(FAILED_ACTIONS.WATCH_PROGRESS, error, {
        tmdb_id, media_type: 'tv', progress_action: 'started', ...(opts?.source ? { source: opts.source } : {}),
      });
    }
    return data;
  }, [userId]);

  /* ── Mark current episode watched (advance) ── */
  // opts.undo offers the tick to the undo toast. Reverting moves the pointer
  // back.
  //
  // Ticks for one show run one after another, and each reads the pointer from
  // itemsRef, which the tick before it has already moved. Reading `items` from
  // the closure meant a fast double tap worked out the same "next episode"
  // twice and wrote it twice, so one tick was lost. Queued, the second tap
  // waits for the first to land and advances from there: two taps, two
  // episodes, each written once.
  const markEpisodeWatched = useCallback((tmdbId, opts) => queueTick(Number(tmdbId), async () => {
    const progress = itemsRef.current.find(i => i.tmdb_id === Number(tmdbId));
    if (!progress) {
      // Never reached the server: the panel offered a tick for a show this
      // hook has no progress row for.
      reportActionFailure(FAILED_ACTIONS.WATCH_PROGRESS, null, {
        tmdb_id: Number(tmdbId), media_type: 'tv', progress_action: 'episode', kind: 'client_state',
      });
      return {
        ok: false,
        code: 'missing-progress',
        error: 'Could not find your current episode progress.',
      };
    }

    // Fetch current season to know episode count
    const season = await fetchSeason(tmdbId, progress.current_season);
    const nextProgress = getNextEpisodeProgress(progress, season);
    if (!nextProgress.ok) {
      return nextProgress;
    }

    const { data, error } = await supabase
      .from('watching_progress')
      .update({
        current_season:  nextProgress.nextSeason,
        current_episode: nextProgress.nextEpisode,
        // No updated_at: the database stamps its own now(), not the device's
        // clock. Only undo supplies one (restorePointer).
      })
      .eq('user_id', userId)
      .eq('tmdb_id', Number(tmdbId))
      .select()
      .single();

    if (error || !data) {
      reportActionFailure(FAILED_ACTIONS.WATCH_PROGRESS, error, {
        tmdb_id: Number(tmdbId), media_type: 'tv', progress_action: 'episode',
      });
      return {
        ok: false,
        code: 'save-failed',
        error: 'Could not update this episode right now. Please try again.',
      };
    }

    // The ref moves now, not at the next render, so a tick queued behind this
    // one starts from the new pointer.
    const rowsBefore = itemsRef.current;
    itemsRef.current = replaceWatchingRow(rowsBefore, tmdbId, data);
    setItems(prev => replaceWatchingRow(prev, tmdbId, data));
    getConfig().onWatchProgress?.({
      tmdb_id: Number(tmdbId),
      action: 'episode',
      season: progress.current_season,
      episode: progress.current_episode,
    });
    const episodePrompt = episodeAlertsPromptForTick({
      rows: rowsBefore,
      userId,
      tmdbId,
      title: data.title || progress.title || '',
      forward: true,
    });
    if (episodePrompt) noteEpisodeAlertsCandidate(episodePrompt);

    // No history write here. History is one row per title and means "watched",
    // so logging it on the first tick would mark a half-watched show watched
    // and short-circuit handleSeriesFinished on both apps. Finishing the series
    // logs it. (This used to call logWatchedItem with the progress row as the
    // item, whose uuid `id` resolved no title, so it never wrote anything.)

    registerUndo(opts?.undo, {
      action: UNDO_ACTIONS.WATCH_PROGRESS,
      title: progress.title,
      meta: { season: nextProgress.nextSeason, episode: nextProgress.nextEpisode },
      // Only the pointer: the tick writes nothing else, so there is nothing
      // else to put back. Reverting history here used to delete or rewind a
      // row made after the tick (finishing the series, rating it meanwhile).
      revert: () => restorePointer(userId, progress),
    });

    return { ok: true, data };
  }), [userId, fetchSeason, queueTick]);

  /* ── Set progress manually (jump to episode) ── */
  // `reason` names the action for analytics: the same pointer write backs both
  // a single episode tick and the season-level bulk action, and the two are not
  // the same engagement signal. Defaults to the common case.
  //
  // Direction is worked out here rather than trusted from the caller. Progress
  // is a single pointer, so "un-tick this episode" and "un-mark this season"
  // are also just pointer writes — they arrive with the same `reason` as the
  // forward action, from the same call sites. Reporting those as watched let
  // undo count as engagement, which quietly inflated every activation and
  // retention number built on it. A backwards move now reports its own event.
  const setProgress = useCallback(async (tmdbId, season, episode, { reason = 'episode', undo } = {}) => {
    const before = items.find(i => i.tmdb_id === Number(tmdbId));
    const rewinding = isRewind(before, season, episode);
    const { data, error } = await supabase
      .from('watching_progress')
      .update({ current_season: season, current_episode: episode })
      .eq('user_id', userId)
      .eq('tmdb_id', Number(tmdbId))
      .select()
      .single();
    if (data) {
      setItems(prev => replaceWatchingRow(prev, tmdbId, data));
      const action = rewinding
        ? (reason === 'season' ? 'season_undone' : 'episode_undone')
        : reason;
      getConfig().onWatchProgress?.({ tmdb_id: Number(tmdbId), action, season, episode });
      if (action === 'episode') {
        const episodePrompt = episodeAlertsPromptForTick({
          rows: items,
          userId,
          tmdbId,
          title: data.title || before?.title || '',
          forward: true,
        });
        if (episodePrompt) noteEpisodeAlertsCandidate(episodePrompt);
      }
      if (before) {
        registerUndo(undo, {
          action: UNDO_ACTIONS.WATCH_PROGRESS,
          title: before.title,
          meta: { season, episode },
          revert: () => restorePointer(userId, before),
        });
      }
    }
    // Callers that only nudge the pointer ignore this; the season-level bulk
    // action needs to know whether the write actually landed.
    if (error || !data) {
      reportActionFailure(FAILED_ACTIONS.WATCH_PROGRESS, error, {
        tmdb_id: Number(tmdbId), media_type: 'tv', progress_action: reason,
      });
      return { ok: false, code: 'save-failed', error: error?.message || null };
    }
    return { ok: true, data };
  }, [userId, items]);

  /* ── Stop watching ── */
  // opts.undo: see useWatchlist.removeFromList. Never set it when stopping is
  // one step of Mark as watched.
  const stopWatching = useCallback(async (tmdbId, opts) => {
    if (!(await removalConfirmed(opts?.undo))) return false;
    const { error } = await supabase
      .from('watching_progress')
      .delete()
      .eq('user_id', userId)
      .eq('tmdb_id', Number(tmdbId));
    if (error) {
      reportActionFailure(FAILED_ACTIONS.WATCH_PROGRESS, error, {
        tmdb_id: Number(tmdbId), media_type: 'tv', progress_action: 'stopped',
      });
      return false;
    }
    const stopped = items.find(i => i.tmdb_id === Number(tmdbId));
    setItems(prev => prev.filter(i => i.tmdb_id !== Number(tmdbId)));
    getConfig().onWatchProgress?.({ tmdb_id: Number(tmdbId), action: 'stopped' });
    if (stopped) {
      registerUndo(opts?.undo, {
        action: UNDO_ACTIONS.WATCHING_STOP,
        title: stopped.title,
        revert: async () => {
          await restoreRow('watching_progress', stopped);
          emit(WATCHING_CHANGED_EVENT);
        },
      });
    }
    return true;
  }, [userId, items]);

  /* ── Check if watching ── */
  // Every row here is a show. A caller that says it is asking about a movie
  // gets "no", whatever show happens to share the number.
  const isWatching = useCallback(
    (tmdbId, mediaType) => normalizeMediaType(mediaType) !== 'movie' && items.some(i => i.tmdb_id === Number(tmdbId)),
    [items]
  );

  const getProgress = useCallback(
    (tmdbId, mediaType) => (normalizeMediaType(mediaType) !== 'movie' && items.find(i => i.tmdb_id === Number(tmdbId))) || null,
    [items]
  );

  return {
    items,

    loading,
    error,
    startWatching,
    markEpisodeWatched,
    stopWatching,
    setProgress,
    fetchSeason,
    isWatching,
    getProgress,
    reload: loadWatching,
  };
}
