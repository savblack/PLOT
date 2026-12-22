// What a background import may write without asking. Pure, so the worker
// bundle (importEngine.js) and the apps share it without pulling in React.
import { needsDuplicateReview } from './importEvents.js';
import { importFailuresRetryable } from './importRetry.js';

/**
 * Split resolved entries into what the worker can write on its own and what
 * has to wait for the user. Both apps' preview step shows the same groups, so
 * a background import never writes anything the preview would have asked about.
 *
 * - ready: matched, no duplicate question.
 * - review: an unmatched title with candidates to choose from, or a possible
 *   duplicate. Kept for the import page's preview step.
 * - leftOut: nothing to offer (no search results, or the lookup failed).
 *
 * @param {any[]} resolved
 * @returns {{ ready: any[], review: any[], leftOut: any[] }}
 */
export function splitImportForBackground(resolved) {
  const ready = [];
  const review = [];
  const leftOut = [];
  for (const entry of resolved) {
    if (entry.status === 'matched' && !needsDuplicateReview(entry)) ready.push(entry);
    else if (needsDuplicateReview(entry) || (entry.candidates || []).length) review.push(entry);
    else leftOut.push(entry);
  }
  return { ready, review, leftOut };
}

/**
 * A write that refused every entry and saved none. finish_import_slice would
 * file this under "partial" with no message, which is how a worker that could
 * not save anything went unnoticed (2026-11-16). Some saved, or everything
 * already there, is not this: only "tried, and nothing landed".
 *
 * @param {{ inserted?: number, duplicates?: number, failed?: number }} outcome
 */
export function importSavedNothing(outcome) {
  return (outcome?.failed || 0) > 0 && !(outcome?.inserted || 0) && !(outcome?.duplicates || 0);
}

/**
 * How many times the worker runs a job's write again because some rows were
 * left unsaved by a passing failure. With the worker's backoff (30 s, 1 min,
 * 2 min) that is at most three and a half minutes before the card shows the
 * result. Below the job's own limit of five, so this retry can never be the
 * failure that ends a job as "failed".
 */
export const BACKGROUND_WRITE_RETRIES = 3;

/**
 * What the worker does with a write that saved some rows and not others.
 *
 * It used to finish the job as "partial" and delete the upload, so the rows a
 * passing failure left behind could only be recovered by uploading the file
 * again. Now, while a retry could still save them, the job goes back to
 * `retry_wait` and the write runs again. The saves are keyed, so the rows
 * already saved come back as duplicates and nothing is written twice.
 *
 * That is also why the totals need `savedEarlier`: on the second run the
 * first run's rows are counted as duplicates. The worker keeps the running
 * total in the job's checkpoint, and this adds it back to `imported` and
 * takes it out of `duplicates`, so the card reports what the import added.
 *
 * The card says "titles added", so the count is of titles. A write that saved
 * ratings or reviews beside the watches says how many titles that was
 * (`titles`, `titleDuplicates`; see writeImportDocument). A two-film Letterboxd
 * ratings file used to end "4 titles added": two watches and two ratings.
 * Every other write saves one entry per title, and its `inserted` is used.
 * (On the legacy title-summary path the planner drops those rows before the
 * write, so `duplicates` can read low there. It never goes below zero.)
 *
 * When no retry is left, or the failure is one a retry cannot fix, the job
 * finishes as "partial" with the unsaved count, as it always did.
 *
 * @param {{ inserted?: number, duplicates?: number, failed?: number, titles?: number, titleDuplicates?: number, failures?: import('./importRetry.js').ImportFailureCount[] } | null | undefined} outcome
 * @param {{ attempts?: number, savedEarlier?: number }} [job] `attempts` is
 *   import_jobs.attempts (failures in a row); `savedEarlier` is what earlier
 *   runs of this write saved.
 * @returns {{ retry: boolean, imported: number, duplicates: number, failed: number }}
 */
export function settleBackgroundWrite(outcome, { attempts = 0, savedEarlier = 0 } = {}) {
  const earlier = Math.max(0, Number(savedEarlier) || 0);
  const failed = outcome?.failed || 0;
  return {
    retry: failed > 0 && attempts < BACKGROUND_WRITE_RETRIES && importFailuresRetryable(outcome),
    imported: earlier + (outcome?.titles ?? outcome?.inserted ?? 0),
    duplicates: Math.max(0, (outcome?.titleDuplicates ?? outcome?.duplicates ?? 0) - earlier),
    failed,
  };
}
