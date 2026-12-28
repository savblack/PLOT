/* Simkl in Plot: the parts web and iPhone share, the same shape as
 * traktSync.js.
 *
 * Plot follows Simkl. Both syncs below only bring Simkl's watches into Plot;
 * nothing is sent to Simkl (owner decision, 26 Dec 2026).
 *
 * "Sync now" is the simkl-sync edge function's `sync` action: free, and only
 * when the person presses it.
 *
 * Automatic sync is its `auto-sync` action: Premium, asked for when Plot opens
 * or comes back on screen (useSimklAutoSync). Simkl's own guidance is to sync
 * on those moments and never on a timer. There is no switch: a Premium
 * account with Simkl connected has it (owner decision, 26 Dec 2026).
 *
 * Both answer { importedCount, alreadyCount, watchlistCount }: titles added to
 * the history, titles already in it, and Simkl "plan to watch" titles added
 * to the Plot watchlist.
 */
import { useEffect, useRef } from 'react';
import { IMPORT_VIEW } from './copy/importView.js';
import { EVENTS } from './analyticsEvents.js';
import { FAILED_ACTIONS, reportActionFailure } from './actionFailures.js';
import { isAppVisible, onAppVisibilityChange } from './appVisibility.js';
import { emit, HISTORY_CHANGED_EVENT, LISTS_CHANGED_EVENT } from './events.js';
import { callAuthenticatedFunction } from './functions.js';
import { supabase } from './supabase.js';
import { integrationSyncFailed } from './traktSync.js';

/**
 * @typedef {object} SimklSyncResult
 * @property {number} [importedCount]
 * @property {number} [alreadyCount]
 * @property {number} [watchlistCount]
 * @property {number} [unplacedCount] watched titles Simkl has that Plot could not place (ordinary sync only)
 * @property {string} [skipped] an automatic sync the server did not run
 */

/**
 * The counts a sync reported, with anything missing as 0.
 * @param {SimklSyncResult | null | undefined} result
 * @returns {{ imported: number, already: number, watchlist: number, unplaced: number }}
 */
export function simklSyncCounts(result) {
  return {
    imported: Number(result?.importedCount) || 0,
    already: Number(result?.alreadyCount) || 0,
    watchlist: Number(result?.watchlistCount) || 0,
    unplaced: Number(result?.unplacedCount) || 0,
  };
}

/**
 * The sentence shown after a sync finished.
 * @param {SimklSyncResult | null | undefined} result
 * @returns {string}
 */
export function simklSyncSummary(result) {
  const { imported, already, watchlist, unplaced } = simklSyncCounts(result);
  return IMPORT_VIEW.simklSyncedSummary(imported, already, watchlist, unplaced);
}

/**
 * A Simkl sync that failed: reported once as action_failed (action
 * integration_sync, source simkl). Returns the sentence to show.
 * @param {any} error what callAuthenticatedFunction threw
 * @returns {string}
 */
export function simklSyncFailed(error) {
  return integrationSyncFailed('simkl', error);
}

/* Automatic sync asks at most once in this window per account. Coming back to
 * a tab can happen many times an hour, a watch reaches Simkl first, and nobody
 * is waiting on this. The edge function holds the same window as its floor
 * (SIMKL_AUTO_SYNC_MIN_MS in supabase/functions/_shared/simklSync.js): keep
 * the two equal. */
export const SIMKL_AUTO_SYNC_MIN_MS = 15 * 60 * 1000;

/**
 * Should an automatic sync run now? Not while one is recent, whether this
 * device asked (`lastAskedAt`) or any device synced (`lastSyncAt`, the
 * connection's last_sync_at, which Sync now moves too).
 * @param {{ lastAskedAt?: number | null, lastSyncAt?: string | null, now: number }} when
 * @returns {boolean}
 */
export function simklAutoSyncDue({ lastAskedAt = null, lastSyncAt = null, now }) {
  if (lastAskedAt != null && now - lastAskedAt < SIMKL_AUTO_SYNC_MIN_MS) return false;
  const last = lastSyncAt ? Date.parse(lastSyncAt) : NaN;
  return !Number.isFinite(last) || now - last >= SIMKL_AUTO_SYNC_MIN_MS;
}

/** When this device last looked, per account, for the life of the page or app process. */
/** @type {Map<string, number>} */
const lastAsked = new Map();
/** @type {Set<string>} */
const running = new Set();

/** Forget what this device remembers (tests). */
export function resetSimklAutoSync() {
  lastAsked.clear();
  running.clear();
}

/**
 * One automatic sync for a Premium account, if one is due. Quiet by design:
 * it shows nothing, and a failure is reported (action_failed, action
 * integration_sync, source simkl) without a notice. The first step is a read
 * of the connection row, so an account with no Simkl connection never reaches
 * the edge function or Simkl.
 *
 * Sends `simkl_synced` with `trigger: 'automatic'` when a sync ran.
 *
 * @param {{ userId: string, track?: (event: string, props: Record<string, string | number>) => void, now?: number }} options
 * @returns {Promise<SimklSyncResult | null>} the sync's answer, or null when none ran
 */
export async function runSimklAutoSync({ userId, track, now = Date.now() }) {
  if (!userId || running.has(userId)) return null;
  if (!simklAutoSyncDue({ lastAskedAt: lastAsked.get(userId) ?? null, now })) return null;
  lastAsked.set(userId, now);
  running.add(userId);
  try {
    const { data: integration, error } = await supabase.from('media_integrations')
      .select('status, last_sync_at').eq('user_id', userId).eq('provider', 'simkl').maybeSingle();
    if (error || integration?.status !== 'active') return null;
    if (!simklAutoSyncDue({ lastSyncAt: integration.last_sync_at, now })) return null;
    const { data: { session } } = await supabase.auth.getSession();
    /** @type {SimklSyncResult | null} */
    const result = await callAuthenticatedFunction('simkl-sync', session, { action: 'auto-sync' });
    if (!result || result.skipped) return null;
    const { imported, watchlist } = simklSyncCounts(result);
    if (imported) emit(HISTORY_CHANGED_EVENT);
    if (watchlist) emit(LISTS_CHANGED_EVENT);
    try { track?.(EVENTS.SIMKL_SYNCED, { imported, watchlist, trigger: 'automatic' }); } catch { /* Analytics must not break a sync. */ }
    return result;
  } catch (error) {
    // A 403 is the server refusing (the account is not Premium after all, or
    // movies and TV are read-only on its free plan). Nothing failed.
    if (/** @type {any} */ (error)?.status !== 403) {
      reportActionFailure(FAILED_ACTIONS.INTEGRATION_SYNC, error, { source: 'simkl', notice: false });
    }
    return null;
  } finally {
    running.delete(userId);
  }
}

/**
 * Automatic Simkl sync for the signed-in account: once when the app opens and
 * again each time it comes back on screen, never on a timer. Does nothing for
 * a Free account (the edge function refuses one as well).
 *
 * Mount it once per app, where the account is known.
 *
 * @param {{ userId: string | null | undefined, isPremium: boolean, track?: (event: string, props: Record<string, string | number>) => void }} options
 */
export function useSimklAutoSync({ userId, isPremium, track }) {
  const trackRef = useRef(track);
  useEffect(() => { trackRef.current = track; }, [track]);
  useEffect(() => {
    if (!userId || !isPremium) return undefined;
    const run = () => {
      if (isAppVisible()) void runSimklAutoSync({ userId, track: (event, props) => trackRef.current?.(event, props) });
    };
    run();
    return onAppVisibilityChange(run);
  }, [userId, isPremium]);
}
