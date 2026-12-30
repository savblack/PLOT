// Import your history (Stage B; Figma "ImportSourceRow"): one row per app,
// and what each row says. DOM-free. The sources are the ones the live picker
// offers (IMPORT_SOURCES) and the jobs are the account's import_jobs rows as
// useImportJobs reads them, newest first.
import { SETTINGS_STAGE_B } from './copy/settingsStageB.js';
import { IMPORT_JOBS } from './copy/importJobs.js';
import { importJobActive, importJobFinished, importJobStatusLine, importSourceName } from './importJobs.js';

const C = SETTINGS_STAGE_B.imports;

/** Sources that stay connected after the first import, with Sync now in
 * Settings (SettingsSources' accountSync), so their row does not say "once". */
const SYNCING_SOURCES = new Set(['trakt', 'simkl']);

/** A Trakt export file is the same source as a connected Trakt account. */
const sourceOf = (job) => (job.source === 'trakt-export' ? 'trakt' : job.source);

/**
 * @typedef {'idle' | 'importing' | 'queued' | 'done' | 'review' | 'failed'} ImportRowState
 *
 * @typedef {object} ImportRow
 * @property {string} id       the source id
 * @property {string} name
 * @property {'connect' | 'upload'} lane
 * @property {ImportRowState} state
 * @property {string} line     the sentence under the name
 * @property {'import' | 'finish' | 'retry' | null} action  the button at the end
 *   of the row. None while an import runs, or once one is in with nothing left to do.
 * @property {string | null} jobId  the job "finish" opens
 */

// The live status line ("Matching 212 of 640 titles") has no full stop of its
// own, so one is added before the sentence that follows it.
function runningLine(status) {
  if (!status) return C.keepsGoing;
  return `${/[.!?]$/.test(status) ? status : `${status}.`} ${C.keepsGoing}`;
}

/**
 * @param {object} args
 * @param {ReadonlyArray<{ id: string, name: string, lane: 'connect' | 'upload' }>} args.sources
 * @param {ReadonlyArray<any>} [args.jobs]   import_jobs rows, newest first
 * @param {any} [args.current]               the job the worker is on
 * @returns {ImportRow[]}
 */
export function importsStageBRows({ sources, jobs = [], current = null }) {
  return sources.map(src => {
    const mine = jobs.filter(job => sourceOf(job) === src.id);
    const base = { id: src.id, name: src.name, lane: src.lane, jobId: null };
    const active = mine.find(importJobActive);
    if (active) {
      if (active.id === current?.id) {
        return { ...base, state: 'importing', line: runningLine(importJobStatusLine(active)), action: null };
      }
      return { ...base, state: 'queued', line: current ? C.waiting(importSourceName(current.source)) : C.keepsGoing, action: null };
    }
    // The newest import that was not cancelled is the one the row reports.
    const last = mine.find(job => importJobFinished(job) && job.status !== 'cancelled');
    if (!last) return { ...base, state: 'idle', line: SYNCING_SOURCES.has(src.id) ? C.idle.sync : C.idle[src.lane], action: 'import' };
    if (last.status === 'failed') {
      return { ...base, state: 'failed', line: last.last_error || IMPORT_JOBS.errors.gaveUp, action: 'retry' };
    }
    if (last.review_count > 0) {
      return { ...base, state: 'review', line: `${C.added(last.imported || 0)}. ${C.toMatch(last.review_count)}`, action: 'finish', jobId: last.id };
    }
    return { ...base, state: 'done', line: C.added(last.imported || 0), action: null };
  });
}

/**
 * The note for an import that finished while the page was open: a job that
 * was running on the last read and has now ended with something saved.
 * @param {ReadonlyArray<any>} before
 * @param {ReadonlyArray<any>} after
 * @returns {string | null}
 */
export function importFinishedNotice(before, after) {
  const wasActive = new Set((before || []).filter(importJobActive).map(job => job.id));
  const done = (after || []).find(job => wasActive.has(job.id) && (job.status === 'succeeded' || job.status === 'partial'));
  return done ? C.finished(done.imported || 0) : null;
}
