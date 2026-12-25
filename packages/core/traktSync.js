/* Trakt's "Sync now": the parts web and iPhone share.
 *
 * The sync itself is the trakt-sync edge function's `sync` action, free for
 * every account since 24 Dec 2026 (PR #2138). It only runs when the person
 * presses Sync now: nothing here schedules or repeats it.
 *
 * The function answers { watchedCount, watchlistCount, outboxProcessed }:
 * history rows it added, titles on the Trakt watchlist it mirrored, and Plot
 * changes it sent back to Trakt (zero unless sending is turned on).
 */
import { reportActionFailure, FAILED_ACTIONS, readOnlyRefusalMessage } from './actionFailures.js';
import { IMPORT_VIEW } from './copy/importView.js';
import { SETTINGS_VIEW } from './copy/settingsView.js';

/**
 * @typedef {object} TraktSyncResult
 * @property {number} [watchedCount]
 * @property {number} [watchlistCount]
 * @property {number} [outboxProcessed]
 * @property {boolean} [queued] the request went to the tracking jobs instead
 */

/**
 * The counts a sync reported, with anything missing as 0.
 * @param {TraktSyncResult | null | undefined} result
 * @returns {{ imported: number, watchlist: number, pushed: number }}
 */
export function traktSyncCounts(result) {
  return {
    imported: Number(result?.watchedCount) || 0,
    watchlist: Number(result?.watchlistCount) || 0,
    pushed: Number(result?.outboxProcessed) || 0,
  };
}

/**
 * The sentence shown after a sync finished.
 * @param {TraktSyncResult | null | undefined} result
 * @returns {string}
 */
export function traktSyncSummary(result) {
  const { imported, watchlist, pushed } = traktSyncCounts(result);
  return IMPORT_VIEW.traktSyncedSummary(imported, watchlist, pushed);
}

/**
 * "Last synced Dec 24", or "Last synced never". The Connected badge sits
 * beside it, so the line doesn't repeat it.
 * @param {string | null | undefined} lastSyncAt the integration's last_sync_at
 * @returns {string}
 */
export function traktLastSyncedLine(lastSyncAt) {
  const date = lastSyncAt ? new Date(lastSyncAt) : null;
  const label = date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : SETTINGS_VIEW.integrations.never;
  return SETTINGS_VIEW.integrations.lastSynced(label);
}

/**
 * A connected account's Sync now that failed: report it once (action_failed,
 * action integration_sync, `source` the account) and return the sentence to
 * show beside the button. A sync refused because movies and TV are read-only
 * on the free plan shows that plan's sentence there, and only there: the
 * shared read-only toast is skipped, or the same sentence showed twice.
 * @param {'trakt' | 'simkl'} source
 * @param {any} error what callAuthenticatedFunction threw
 * @returns {string}
 */
export function integrationSyncFailed(source, error) {
  reportActionFailure(FAILED_ACTIONS.INTEGRATION_SYNC, error, { source, notice: false });
  return readOnlyRefusalMessage(error) || String(error?.message || '');
}

/**
 * A Trakt sync that failed (see integrationSyncFailed).
 * @param {any} error what callAuthenticatedFunction threw
 * @returns {string}
 */
export function traktSyncFailed(error) {
  return integrationSyncFailed('trakt', error);
}
