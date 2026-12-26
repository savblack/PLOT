/* Background watch-history imports: the client side of import_jobs.
 *
 * Onboarding (and later the import page) uploads the export to the private
 * import-uploads bucket and enqueues a row; the import-worker edge function
 * does the parse / match / write in slices and checkpoints the row. The apps
 * only watch the row. Shared by web and mobile; rendering stays per app.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { supabase } from './supabase.js';
import { callAuthenticatedFunction } from './functions.js';
import { emit, HISTORY_CHANGED_EVENT, LISTS_CHANGED_EVENT } from './events.js';
export { splitImportForBackground } from './importBackground.js';
import { IMPORT_JOBS } from './copy/importJobs.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';
import { IMPORT_ENTRY_POINTS, IMPORT_FAILURE_REASONS, createImportReporter } from './importPipeline.js';
import { isImdbListExport, isLetterboxdFilmList, namesWatched, namesWatchlist } from './importParsing.js';

export const IMPORT_UPLOADS_BUCKET = 'import-uploads';
export const IMPORT_JOB_ACTIVE = Object.freeze(['queued', 'running', 'retry_wait']);
export const IMPORT_JOB_FINISHED = Object.freeze(['succeeded', 'partial', 'failed', 'cancelled']);
/** Home polls an active job this often. Each poll also nudges the worker. */
const POLL_MS = 4000;

/** Display names for the sources a job can carry. */
export const IMPORT_SOURCE_NAMES = Object.freeze({
  letterboxd: 'Letterboxd', netflix: 'Netflix', prime: 'Amazon Prime', disney: 'Disney+', max: 'Max', apple: 'Apple TV+',
  imdb: 'IMDb', 'trakt-export': 'Trakt', tvtime: 'TV Time', trakt: 'Trakt', plex: 'Plex', simkl: 'Simkl', tmdb: 'TMDB',
  goodreads: 'Goodreads', storygraph: 'StoryGraph',
});

/**
 * Sources whose export is a library of books, saved to media_library rather
 * than to watch history (bookImport.js). The worker runs these on their own
 * path. They can be queued only while MEDIA_CATALOG_ENABLED is on.
 */
export const BOOK_IMPORT_SOURCES = Object.freeze(['goodreads', 'storygraph']);

/** @param {string} source */
export const importSourceName = (source) => IMPORT_SOURCE_NAMES[source] || source;

/** @param {{ status?: string } | null | undefined} job */
export const importJobActive = (job) => !!job && IMPORT_JOB_ACTIVE.includes(job.status);
/** @param {{ status?: string } | null | undefined} job */
export const importJobFinished = (job) => !!job && IMPORT_JOB_FINISHED.includes(job.status);

/**
 * The one line Home's card shows under the title.
 * @param {any} job
 */
export function importJobStatusLine(job) {
  const C = IMPORT_JOBS.card;
  const name = importSourceName(job.source);
  switch (job.status) {
    case 'queued': return job.phase === 'parse' && !job.progress_total ? C.queued : C.matching(job.progress_done, job.progress_total);
    case 'retry_wait': return C.retrying;
    case 'running':
      if (job.kind === 'connection') return C.connecting(name);
      if (job.phase === 'parse') return C.parsing;
      if (job.phase === 'write') return C.writing;
      return C.matching(job.progress_done, job.progress_total);
    case 'succeeded':
    case 'partial': {
      const parts = [C.summary(job.imported, job.duplicates)];
      if (job.review_count) parts.push(C.review(job.review_count));
      if (job.failed) parts.push(C.failedRows(job.failed));
      return parts.join(' ');
    }
    case 'failed': return job.last_error || IMPORT_JOBS.errors.gaveUp;
    case 'cancelled': return '';
    default: return '';
  }
}

/**
 * The one-line progress pill shown through the rest of onboarding (and the
 * line the Home card's queue mention is built from).
 * @param {any} job the job the worker is on
 * @param {any[]} [queued] what waits behind it
 * @returns {{ source: string, name: string, title: string, line: string, pct: number | null } | null}
 */
export function importPillFor(job, queued = []) {
  if (!job || !importJobActive(job)) return null;
  const name = importSourceName(job.source);
  const pct = job.progress_total ? Math.min(100, Math.round((job.progress_done / job.progress_total) * 100)) : null;
  const line = [importJobStatusLine(job), queued.length ? IMPORT_JOBS.card.thenNext(importSourceName(queued[0].source)) : null].filter(Boolean).join(' · ');
  return { source: job.source, name, title: IMPORT_JOBS.card.title(name), line, pct };
}

/** @param {any} job */
export function importJobTitle(job) {
  const C = IMPORT_JOBS.card;
  const name = importSourceName(job.source);
  if (job.status === 'failed') return C.failedTitle(name);
  if (job.status === 'cancelled') return C.cancelledTitle(name);
  if (importJobFinished(job)) return C.doneTitle(name);
  return C.title(name);
}

function randomId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  // Only an upload folder name; not a secret.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = Math.floor(Math.random() * 16);
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Storage object names keep the original file name: the parsers read it. */
function safeFileName(name) {
  const base = String(name || 'export').split(/[\\/]/).pop() || 'export';
  const cleaned = base.replace(/[^\w.\- ()]/g, '_').replace(/^_+/, '');
  return (cleaned || 'export').slice(0, 120);
}

async function kickWorker(jobId) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    await callAuthenticatedFunction('import-worker', session, { job: jobId });
  } catch { /* the scheduler picks it up within five minutes */ }
}

/** @param {any} body @returns {Promise<Uint8Array | null>} */
async function fileBytes(body) {
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  if (body && typeof body.arrayBuffer === 'function') return new Uint8Array(await body.arrayBuffer());
  return null;
}

/**
 * One fingerprint for a selection of export files, so the same upload is not
 * queued twice (enqueue_file_import_job refuses it while the first is open).
 * Each file is its stored name plus a SHA-256 of its bytes: the parsers read
 * the name (Letterboxd's watched.csv vs watchlist.csv), so the same bytes
 * renamed are a different import. Sorted, so pick order does not matter.
 *
 * @param {{ name: string, body: Blob | ArrayBuffer | ArrayBufferView }[]} files
 * @returns {Promise<string | null>} 64 hex characters, or null when a body
 *   cannot be read here (the server then skips the check).
 */
export async function importFileFingerprint(files) {
  const parts = [];
  for (const file of files || []) {
    const bytes = await fileBytes(file?.body);
    if (!bytes) return null;
    parts.push(`${safeFileName(file.name)}\0${bytesToHex(sha256(bytes))}`);
  }
  if (!parts.length) return null;
  return bytesToHex(sha256(utf8ToBytes(parts.sort().join('\n'))));
}

/** The same file for the same source is already queued or running. */
async function importAlreadyOpen({ userId, source, contentHash }) {
  const { data, error } = await supabase.from('import_jobs').select('id')
    .eq('user_id', userId).eq('source', source).eq('content_hash', contentHash)
    .in('status', IMPORT_JOB_ACTIVE).limit(1);
  return !error && !!data?.length;
}

/** @param {any} error */
export function enqueueError(error) {
  if (!error) return null;
  const message = String(error.message || '');
  if (message.includes('import_duplicate')) return new Error(IMPORT_JOBS.onboarding.alreadyImporting);
  if (message.includes('import_in_progress')) return new Error(IMPORT_JOBS.onboarding.alreadyRunning);
  if (message.includes('import_queue_full')) return new Error(IMPORT_JOBS.onboarding.queueFull);
  return error instanceof Error ? error : new Error(String(error.message || error));
}

/** @typedef {'watchlist' | 'list' | 'watched'} ImportListChoice */

/**
 * Some exports cannot say what they are, so the pickers ask the person
 * before uploading.
 *
 * IMDb's watchlist and its other lists are one file layout, and IMDb names
 * every export with a random ID. Letterboxd's watched.csv and watchlist.csv
 * are one layout too, so a renamed one ("export.csv") could be either.
 * A name that already says which it is (an older export, or one the person
 * named) is its own answer.
 * @param {string} source
 * @param {string} text the file's text, or at least its first line
 * @param {string} [fileName]
 */
export function importListChoiceNeeded(source, text, fileName = '') {
  if (typeof text !== 'string') return false;
  // A ZIP names the files inside it, so there is nothing to ask, and its
  // first bytes are not CSV: a quote byte in its timestamp or data used to
  // make the header check throw, and the upload then showed nothing.
  if (/\.zip$/i.test(fileName)) return false;
  try {
    if (source === 'imdb') return isImdbListExport(text) && !namesWatchlist(fileName);
    if (source === 'letterboxd') return isLetterboxdFilmList(text) && !namesWatchlist(fileName) && !namesWatched(fileName);
  } catch {
    // A first line that is not valid CSV is not either list's header. The
    // full read that follows reports what is wrong with the file.
    return false;
  }
  return false;
}

/**
 * The question and its two answers for a source, in the order shown. One
 * definition, so the web sheet, the /import page and the iPhone sheet ask
 * the same thing.
 * @param {string | null | undefined} source
 * @returns {{ question: string, options: { id: ImportListChoice, label: string, note: string }[] }}
 */
export function importListChoiceOptions(source) {
  const I = IMPORT_JOBS.onboarding;
  if (source === 'letterboxd') {
    return { question: I.letterboxdListQuestion, options: [
      { id: 'watchlist', label: I.imdbListWatchlist, note: I.imdbListWatchlistNote },
      { id: 'watched', label: I.letterboxdListWatched, note: I.letterboxdListWatchedNote },
    ] };
  }
  return { question: I.imdbListQuestion, options: [
    { id: 'watchlist', label: I.imdbListWatchlist, note: I.imdbListWatchlistNote },
    { id: 'list', label: I.imdbListOther, note: I.imdbListOtherNote },
  ] };
}

/**
 * The stored name carries the person's answer to the worker, which reads
 * names (see parsePlatform). Only the name changes; the file's bytes do not.
 * @param {string} source
 * @param {ImportListChoice | null | undefined} listChoice
 * @param {{ name: string }[]} files
 */
function namedForListChoice(source, listChoice, files) {
  if (!listChoice || files.length !== 1) return files;
  const name = importFileNameForListChoice(listChoice, source);
  return name ? [{ ...files[0], name }] : files;
}

/** The name an answered list file is read under, by the worker and by the
 * in-browser /import page alike (parsePlatform reads the name). Null when the
 * answer does not belong to the source.
 * @param {ImportListChoice} listChoice
 * @param {string} [source]
 * @returns {string | null}
 */
export function importFileNameForListChoice(listChoice, source = 'imdb') {
  if (source === 'imdb') return listChoice === 'watchlist' ? 'imdb-watchlist.csv' : listChoice === 'list' ? 'imdb-list.csv' : null;
  if (source === 'letterboxd') return listChoice === 'watchlist' ? 'watchlist.csv' : listChoice === 'watched' ? 'watched.csv' : null;
  return null;
}

/**
 * Upload an export and queue its import. Resolves once the row exists; the
 * worker takes it from there.
 *
 * @param {{ userId: string, source: string, entry?: string, listChoice?: ImportListChoice | null,
 *   files: { name: string, body: Blob | ArrayBuffer | Uint8Array, contentType?: string }[] }} args
 * @returns {Promise<{ job: any, error: Error | null }>}
 */
export async function startFileImport({ userId, source, entry = IMPORT_ENTRY_POINTS.IMPORT_PAGE, listChoice = null, files }) {
  if (!userId || !source || !files?.length) return { job: null, error: new Error(IMPORT_JOBS.onboarding.uploadFailed) };
  // Books are off: upload nothing. (The worker refuses such a job too.)
  if (BOOK_IMPORT_SOURCES.includes(source) && !MEDIA_CATALOG_ENABLED) return { job: null, error: new Error(IMPORT_JOBS.onboarding.uploadFailed) };
  files = namedForListChoice(source, listChoice, files);
  // Checked before the upload so a repeat pick costs nothing; the enqueue
  // checks again, and a unique index settles two clicks racing.
  const contentHash = await importFileFingerprint(files).catch(() => null);
  if (contentHash && await importAlreadyOpen({ userId, source, contentHash })) {
    return { job: null, error: new Error(IMPORT_JOBS.onboarding.alreadyImporting) };
  }
  const jobId = randomId();
  const paths = [];
  const seen = new Set();
  for (const file of files) {
    let name = safeFileName(file.name);
    // Two picks with one name: keep both, the parsers key on the original.
    if (seen.has(name)) name = `${paths.length}-${name}`;
    seen.add(name);
    const path = `${userId}/${jobId}/${name}`;
    const { error } = await supabase.storage.from(IMPORT_UPLOADS_BUCKET)
      .upload(path, file.body, { contentType: file.contentType || 'application/octet-stream', upsert: false });
    if (error) {
      // Leave nothing behind for a job that never got queued.
      if (paths.length) await supabase.storage.from(IMPORT_UPLOADS_BUCKET).remove(paths).catch(() => {});
      return { job: null, error: new Error(IMPORT_JOBS.onboarding.uploadFailed) };
    }
    paths.push(path);
  }
  const args = { p_job: jobId, p_source: source, p_files: paths, p_entry: entry };
  let { data, error } = await supabase.rpc('enqueue_file_import_job', contentHash ? { ...args, p_content_hash: contentHash } : args);
  // A database without 20261111090000 has no p_content_hash: queue as before.
  if (error?.code === 'PGRST202' && contentHash) ({ data, error } = await supabase.rpc('enqueue_file_import_job', args));
  if (error) {
    await supabase.storage.from(IMPORT_UPLOADS_BUCKET).remove(paths).catch(() => {});
    return { job: null, error: enqueueError(error) };
  }
  void kickWorker(jobId);
  return { job: data, error: null };
}

/**
 * Queue an account import for a connected source (Trakt, Plex, Simkl).
 * @param {{ source: string, entry?: string }} args
 * @returns {Promise<{ job: any, error: Error | null }>}
 */
export async function startConnectionImport({ source, entry = IMPORT_ENTRY_POINTS.IMPORT_PAGE }) {
  const { data, error } = await supabase.rpc('enqueue_connection_import_job', { p_source: source, p_entry: entry });
  if (error) return { job: null, error: enqueueError(error) };
  void kickWorker(data?.id);
  return { job: data, error: null };
}

/**
 * Why a failed background job stopped, as an IMPORT_FAILURE_REASONS slug.
 *
 * The worker keeps only the sentence it shows the person (last_error) and the
 * phase the job was in. The sentences it writes itself are IMPORT_JOBS.errors;
 * a parser's own message (a file it would not read) is anything else. So: a
 * known sentence names its reason, and otherwise the phase does. Before this
 * every failed job was reported as write_failed, including the six on
 * 2026-11-09 that never got past reading the file.
 *
 * @param {{ kind?: string, phase?: string, last_error?: string | null } | null | undefined} job
 * @returns {string}
 */
export function importJobFailureReason(job) {
  const E = IMPORT_JOBS.errors;
  const message = String(job?.last_error || '');
  if ([E.screenNotTracked, E.booksNotTracked, E.booksUnavailable].includes(message)) return IMPORT_FAILURE_REASONS.NOT_ALLOWED;
  if (message.startsWith(E.noEntries) || message === E.noBooks) return IMPORT_FAILURE_REASONS.EMPTY_FILE;
  if (message === E.historyRead) return IMPORT_FAILURE_REASONS.HISTORY_READ_FAILED;
  // An account import that stopped: the service was not reachable or not set
  // up (connectionMissing, plexSelection), or its pull kept failing.
  if (job?.kind === 'connection') return IMPORT_FAILURE_REASONS.CONNECTION_FAILED;
  if (job?.phase === 'parse') return IMPORT_FAILURE_REASONS.UNREADABLE_FILE;
  if (job?.phase === 'resolve') return IMPORT_FAILURE_REASONS.MATCH_FAILED;
  return IMPORT_FAILURE_REASONS.WRITE_FAILED;
}

/** Where a device remembers which finished jobs it has already reported. @param {string} userId */
export const importJobsReportedKey = (userId) => `plot:import-jobs-reported:${userId}`;
/** A finished job's card can stay on Home for weeks; nobody has this many. */
const REPORTED_KEPT = 50;

/**
 * Note that a finished job is being reported from this device. Home's card
 * mounts on every visit until the person dismisses it, and each mount used to
 * send import_completed / import_failed again: one failed job seen three times
 * was three failures in PostHog.
 *
 * @param {string | null | undefined} raw  the stored value under importJobsReportedKey
 * @param {string} jobId
 * @returns {{ fresh: boolean, value: string }}  `fresh` when this device has not reported the job; `value` is what to store
 */
export function noteImportJobReported(raw, jobId) {
  /** @type {string[]} */ let ids = [];
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) ids = parsed.filter(id => typeof id === 'string');
  } catch { /* an unreadable value starts again */ }
  if (ids.includes(jobId)) return { fresh: false, value: JSON.stringify(ids) };
  return { fresh: true, value: JSON.stringify([...ids, jobId].slice(-REPORTED_KEPT)) };
}

/**
 * Report a finished background job: the same import_completed / import_failed
 * a page import reports. A cancelled job reports nothing. Call it once per job
 * per device (noteImportJobReported). Never throws.
 *
 * The event carries `job_id`, the import_jobs row. Someone who looks at the
 * same finished job on the web and on their iPhone reports it from each, and
 * nothing short of a database column can stop that; counting unique job_id
 * gives one per job anyway.
 *
 * @param {{ id?: string, source: string, entry?: string, status?: string, kind?: string, phase?: string, last_error?: string | null, imported?: number, failed?: number }} job
 */
export function reportImportJob(job) {
  const reporter = createImportReporter({ entry: job.entry });
  const which = job.id ? { job_id: job.id } : {};
  if (job.status === 'failed') reporter.report('failed', { source: job.source, reason: importJobFailureReason(job), ...which });
  else if (job.status !== 'cancelled') reporter.report('completed', { source: job.source, count: job.imported, failed_count: job.failed, ...which });
}

/** @param {string} jobId */
export async function cancelImportJob(jobId) {
  const { error } = await supabase.rpc('cancel_import_job', { p_job: jobId });
  return !error;
}

/** @param {string} jobId */
export async function dismissImportJob(jobId) {
  const { error } = await supabase.rpc('dismiss_import_job', { p_job: jobId });
  return !error;
}

/**
 * The user finished (or gave up on) a job's review: the leftovers file has
 * served its purpose, so it goes, and the card stops offering "Finish
 * matching". Files nobody comes back for are swept by the worker after 30 days.
 * @param {{ id: string, user_id: string }} job
 */
export async function finishImportJobReview(job) {
  if (!job?.id || !job.user_id) return false;
  await supabase.storage.from(IMPORT_UPLOADS_BUCKET).remove([`${job.user_id}/${job.id}/_review.json`]).catch(() => {});
  const { error } = await supabase.rpc('finish_import_job_review', { p_job: job.id });
  return !error;
}

/**
 * The account's imports that still matter: every active job (running or
 * queued, oldest first, which is the order the worker takes them) and any
 * finished job the user hasn't dismissed.
 * @param {string} userId
 * @param {{ limit?: number }} [opts]
 */
export async function readImportJobs(userId, { limit = 20, history = false } = {}) {
  if (!userId) return { jobs: [], error: null };
  const query = supabase.from('import_jobs').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(limit);
  if (history) query.gte('created_at', new Date(Date.now() - HISTORY_DAYS * 86400000).toISOString());
  const { data, error } = await query;
  const rows = data || [];
  const active = rows.filter(importJobActive).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  // With history, dismissed jobs stay (Settings lists them); without, only
  // the ones the user hasn't seen off (Home's card).
  const finished = rows.filter(row => importJobFinished(row) && (history || !row.seen_at));
  return { jobs: [...active, ...finished], error };
}
/** How far back Settings lists finished imports. */
export const HISTORY_DAYS = 90;

/**
 * A source tile's state from the account's jobs: held while its job is still
 * to run ('importing' or 'queued'), free again (null) once it finishes.
 * @param {any[]} jobs
 * @param {any} current the job the worker is on
 * @param {string} id
 */
export function importTileState(jobs, current, id) {
  const job = (jobs || []).find(j => j.source === id && importJobActive(j));
  if (!job) return null;
  return job.id === current?.id ? 'importing' : 'queued';
}

/** The job the worker is on (or about to start), and what waits behind it. */
export function splitImportQueue(jobs) {
  const active = (jobs || []).filter(importJobActive);
  return { current: active[0] || null, queued: active.slice(1) };
}

/** @param {string} jobId */
export async function readImportJob(jobId) {
  const { data, error } = await supabase.from('import_jobs').select('*').eq('id', jobId).maybeSingle();
  return { job: data || null, error };
}

/**
 * The entries a finished job left for the user: unmatched titles with
 * candidates, and possible duplicates. Written by the worker as _review.json
 * beside the upload. Empty when there was nothing to review.
 * @param {{ id: string, user_id: string }} job
 * @returns {Promise<any[]>}
 */
export async function readImportJobReview(job) {
  if (!job?.id || !job.user_id) return [];
  const { data, error } = await supabase.storage.from(IMPORT_UPLOADS_BUCKET).download(`${job.user_id}/${job.id}/_review.json`);
  if (error || !data) return [];
  try {
    const parsed = JSON.parse(await data.text());
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/**
 * The jobs Home shows a card for: the running one (with what waits behind
 * it), then each finished job the user hasn't seen off. Queued jobs don't get
 * a card of their own. Home also uses this to decide whether an import holds
 * the slot above the feed.
 *
 * @param {{ jobs: any[], current: any }} imports  from useImportJobs
 * @returns {any[]}
 */
export function importCardsShown({ jobs, current }) {
  return [current, ...(jobs || []).filter(job => importJobFinished(job) && !job.seen_at)].filter(Boolean);
}

/**
 * Follow every import that still matters for this account (see
 * readImportJobs): poll while any runs and nudge the worker along.
 *
 * @param {string | null | undefined} userId
 * @returns {{ jobs: any[], current: any, queued: any[], loading: boolean, active: boolean, refresh: () => Promise<void>, cancel: (jobId: string) => Promise<void>, dismiss: (jobId: string) => Promise<void> }}
 */
export function useImportJobs(userId, { history = false } = {}) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(!!userId);
  const scope = useRef(userId);
  const hadActive = useRef(false);
  useEffect(() => { scope.current = userId; return () => { scope.current = null; }; }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) { setJobs([]); setLoading(false); return; }
    const { jobs: next } = await readImportJobs(userId, { history, limit: history ? 60 : 20 });
    if (scope.current !== userId) return;
    setJobs(next);
    setLoading(false);
    const anyActive = next.some(importJobActive);
    if (hadActive.current && !anyActive && next.some(job => importJobFinished(job) && job.imported > 0)) emit(HISTORY_CHANGED_EVENT);
    // A finished Simkl import can have added plan-to-watch titles to the
    // watchlist, and removed titles an older import wrongly saved as watched,
    // while adding nothing to history. The job carries no count for either,
    // so both are read again whenever one finishes.
    if (hadActive.current && !anyActive && next.some(job => importJobFinished(job) && job.source === 'simkl')) {
      emit(LISTS_CHANGED_EVENT);
      if (!next.some(job => importJobFinished(job) && job.imported > 0)) emit(HISTORY_CHANGED_EVENT);
    }
    hadActive.current = anyActive;
  }, [userId, history]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read lands when the account is known
  useEffect(() => { refresh(); }, [refresh]);

  const { current, queued } = splitImportQueue(jobs);
  const active = !!current;
  const currentId = current?.id || null;
  const currentStatus = current?.status || null;
  useEffect(() => {
    if (!currentId) return undefined;
    const id = setInterval(() => {
      refresh();
      if (currentStatus !== 'running') void kickWorker(currentId);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [currentId, currentStatus, refresh]);

  const cancel = useCallback(async (jobId) => { if (jobId) { await cancelImportJob(jobId); await refresh(); } }, [refresh]);
  const dismiss = useCallback(async (jobId) => {
    if (!jobId) return;
    await dismissImportJob(jobId);
    setJobs(list => (history
      ? list.map(job => (job.id === jobId ? { ...job, seen_at: new Date().toISOString() } : job))
      : list.filter(job => job.id !== jobId)));
  }, [history]);

  return { jobs, current, queued, loading, active, refresh, cancel, dismiss };
}
