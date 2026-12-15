/* Retrying a failed import batch, and remembering why a batch failed.
 *
 * Every import writer saves in batches of 50. A batch that failed used to be
 * counted and dropped: one blip on the connection lost 50 rows, and the error
 * was thrown away, so nothing said whether it was the network, a timeout or a
 * refusal. The person could run the import again, but only if they noticed.
 *
 * All four writers are safe to repeat, which is what makes a retry safe:
 *
 * - import_watch_events:      `on conflict (user_id, source_key) do nothing`
 *   on watch_events, `on conflict (user_id, tmdb_id, media_type) do nothing`
 *   on history (migration 20260916150000).
 * - import_saved_list:        `on conflict (user_id, source_key) do nothing`
 *   on imported_list_entries, and the list itself is found again by its key in
 *   imported_lists (migration 20260917020000).
 * - import_saved_annotations: `on conflict (user_id, source_key) do nothing`
 *   (migration 20260917130000).
 * - the legacy history upsert: HISTORY_CONFLICT_TARGET with ignoreDuplicates.
 *
 * Each call is one transaction, so a batch lands whole or not at all. A batch
 * whose response was lost after it committed comes back as duplicates on the
 * next try: nothing is written twice, but those rows are then counted as
 * "already there" rather than "added". The person's own retry has always
 * counted them that way.
 *
 * Only a failure that is positively a passing one is retried: no response at
 * all, a timeout, a 5xx, a 408 or a 429. A refusal (permission, validation, a
 * constraint, a schema mismatch) cannot succeed on a second try, and an error
 * this cannot place is left alone rather than guessed at. A batch that still
 * fails is counted as failed exactly as before, so the import page's "try
 * again" and the worker's job-level retry carry on from there.
 */
import { classifyFailure, errorIdentity } from './actionFailures.js';

/** Waits before the second and third attempt at one batch, in ms. */
const RETRY_DELAYS = [400, 1200];
/**
 * The most one import may spend waiting between attempts, in ms. During an
 * outage every batch fails: without a cap a 5,000 row import would wait on
 * all 100 of them, past the worker's lease. Once it is spent, the remaining
 * batches get one attempt each, as they always did.
 */
const RETRY_BUDGET_MS = 8000;

const sleep = (ms) => new Promise(res => setTimeout(res, ms));
/** ±25 % so many clients do not retry at the same instant (as tmdb.js). */
const jitter = (ms) => Math.round(ms * (0.75 + Math.random() * 0.5));

/**
 * @typedef {import('./actionFailures.js').FailureKind} FailureKind
 * @typedef {{ error_kind: FailureKind, error_code?: string, http_status?: number, transient: boolean }} ImportWriteFailure
 * @typedef {ImportWriteFailure & { count: number }} ImportFailureCount
 *   `count` is the rows that went unsaved for this reason.
 * @typedef {{ delays: number[], budgetMs: number, waited: number, sleep: (ms: number) => Promise<unknown>, jitter: (ms: number) => number }} ImportRetry
 */

/**
 * The retry allowance for one import. Writers share it, so the budget covers
 * the whole import rather than each list or file in it.
 *
 * @param {Partial<Omit<ImportRetry, 'waited'>>} [overrides] tests inject `sleep` and `jitter`
 * @returns {ImportRetry}
 */
export function createImportRetry(overrides = {}) {
  return { delays: RETRY_DELAYS, budgetMs: RETRY_BUDGET_MS, sleep, jitter, ...overrides, waited: 0 };
}

/**
 * Place a failed write. Same PII rule as actionFailures.js: the kind, the
 * SQLSTATE / PostgREST code and the HTTP status, never the message.
 *
 * @param {any} error the Supabase error, a thrown error, or null when the call
 *   returned neither an error nor data
 * @param {number} [status] the response's HTTP status. supabase-js puts it on
 *   the response, not the error, and reports a request that got no response
 *   at all as status 0.
 * @returns {ImportWriteFailure}
 */
export function describeImportFailure(error, status) {
  const http = Number(error?.status) || Number(status) || 0;
  const code = typeof error?.code === 'string' ? error.code : '';
  let kind = classifyFailure(error ? { code, status: http, message: error.message } : null);
  // No response at all. classifyFailure knows the browsers' wording for this;
  // Deno's ("error sending request") is not on its list.
  if (kind === 'unknown' && status === 0) kind = 'network';
  const transient = kind === 'network' || kind === 'timeout' || http === 408 || http === 429
    // P0001 is `raise exception` in the import functions: a refusal of the
    // batch itself, which classifyFailure files under `server`.
    || (kind === 'server' && !code.startsWith('P0'));
  return { error_kind: kind, ...errorIdentity({ code, status: http }), transient };
}

/** A write that was never sent: a switched-off importer, or a record that failed its own checks. */
export const IMPORT_NOT_SENT = Object.freeze({ error_kind: /** @type {FailureKind} */ ('client_state'), transient: false });

/**
 * Run one batch's write, trying again after a passing failure.
 *
 * @template T
 * @param {() => PromiseLike<{ data?: T | null, error?: any, status?: number }>} call
 * @param {ImportRetry} retry
 * @returns {Promise<{ data: T, failure: null } | { data: null, failure: ImportWriteFailure }>}
 */
export async function runImportWrite(call, retry) {
  for (let attempt = 0; ; attempt++) {
    /** @type {ImportWriteFailure} */
    let failure;
    try {
      const result = await call();
      if (!result?.error && result?.data != null) return { data: result.data, failure: null };
      failure = describeImportFailure(result?.error ?? null, result?.status);
    } catch (error) {
      failure = describeImportFailure(error || {});
    }
    const delay = retry.delays[attempt];
    if (!failure.transient || delay === undefined) return { data: null, failure };
    const wait = retry.jitter(delay);
    if (retry.waited + wait > retry.budgetMs) return { data: null, failure };
    retry.waited += wait;
    await retry.sleep(wait);
  }
}

/**
 * Add `count` unsaved rows to the tally, one line per distinct reason.
 * @param {ImportFailureCount[]} failures changed in place
 * @param {ImportWriteFailure} failure
 * @param {number} count
 */
export function noteImportFailure(failures, failure, count) {
  if (!(count > 0)) return;
  const known = failures.find(f => f.error_kind === failure.error_kind && f.error_code === failure.error_code
    && f.http_status === failure.http_status);
  if (known) { known.count += count; known.transient = known.transient && failure.transient; }
  else failures.push({ ...failure, count });
}

/**
 * Put an outcome's reasons on it. A write with nothing unsaved keeps the
 * shape it always had.
 *
 * @template {{ failed: number }} T
 * @param {T} outcome
 * @param {ImportFailureCount[]} failures
 * @returns {T & { failures?: ImportFailureCount[] }}
 */
export function withImportFailures(outcome, failures) {
  return failures.length ? { ...outcome, failures } : outcome;
}

/**
 * The reasons from several writers as one tally.
 * @param {...(ImportFailureCount[] | undefined)} lists
 * @returns {ImportFailureCount[]}
 */
export function mergeImportFailures(...lists) {
  /** @type {ImportFailureCount[]} */
  const merged = [];
  for (const list of lists) for (const failure of list || []) {
    const { count, ...reason } = failure;
    noteImportFailure(merged, reason, count);
  }
  return merged;
}

/**
 * The reason behind the most unsaved rows, as the props `action_failed`
 * already uses. Empty when nothing failed or no reason was recorded.
 *
 * @param {ImportFailureCount[] | undefined} failures
 * @returns {{ error_kind?: FailureKind, error_code?: string, http_status?: number }}
 */
export function mainImportFailure(failures) {
  const main = (failures || []).reduce((top, f) => (!top || f.count > top.count ? f : top), /** @type {ImportFailureCount | null} */ (null));
  if (!main) return {};
  /** @type {{ error_kind: FailureKind, error_code?: string, http_status?: number }} */
  const out = { error_kind: main.error_kind };
  if (main.error_code) out.error_code = main.error_code;
  if (main.http_status) out.http_status = main.http_status;
  return out;
}

/**
 * Could running the same write again save any of what was left? True when a
 * batch gave out on a passing failure. The saves are keyed, so running it
 * again adds nothing twice.
 *
 * @param {{ failed?: number, failures?: ImportFailureCount[] } | null | undefined} outcome
 */
export function importFailuresRetryable(outcome) {
  return (outcome?.failed || 0) > 0 && (outcome?.failures || []).some(f => f.transient);
}
