/* Simkl's "Sync now": the parts web and iPhone share, the same shape as
 * traktSync.js.
 *
 * The sync is the simkl-sync edge function's `sync` action. It only runs when
 * the person presses Sync now: nothing here schedules or repeats it.
 *
 * The function answers { importedCount, alreadyCount, pushedCount }: titles it
 * added to Plot, titles already in the history, and Plot titles sent to Simkl.
 */
import { IMPORT_VIEW } from './copy/importView.js';
import { integrationSyncFailed } from './traktSync.js';

/**
 * @typedef {object} SimklSyncResult
 * @property {number} [importedCount]
 * @property {number} [alreadyCount]
 * @property {number} [pushedCount]
 */

/**
 * The counts a sync reported, with anything missing as 0.
 * @param {SimklSyncResult | null | undefined} result
 * @returns {{ imported: number, already: number, pushed: number }}
 */
export function simklSyncCounts(result) {
  return {
    imported: Number(result?.importedCount) || 0,
    already: Number(result?.alreadyCount) || 0,
    pushed: Number(result?.pushedCount) || 0,
  };
}

/**
 * The sentence shown after a sync finished.
 * @param {SimklSyncResult | null | undefined} result
 * @returns {string}
 */
export function simklSyncSummary(result) {
  const { imported, already, pushed } = simklSyncCounts(result);
  return IMPORT_VIEW.simklSyncedSummary(imported, already, pushed);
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
