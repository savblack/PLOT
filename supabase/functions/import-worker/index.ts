/**
 * import-worker — runs background watch-history imports (public.import_jobs).
 *
 * The apps upload an export to the private import-uploads bucket and enqueue a
 * job (packages/core/importJobs.js). This function claims the job under a
 * lease and works through it in slices that fit an edge function's wall
 * clock, checkpointing after each one:
 *
 *   parse   read the upload with core's readImportSelection → _entries.json
 *   resolve match SLICE titles at a time against TMDB     → _resolved.json
 *   write   plan + write what needs no decision; keep the rest → _review.json
 *
 * The parse / match / plan / write code is the apps' own import pipeline,
 * bundled by scripts/build-import-engine.mjs so a background import finishes
 * exactly as a foreground one would. Core's supabase client is injected as
 * this function's service-role client, so the writers' duplicate protection
 * (never overwrite a rating, review or note) applies unchanged.
 *
 * A books job (Goodreads, StoryGraph) takes the same three steps on its own
 * path, runBookJob: it matches against Open Library instead of TMDB and saves
 * to media_library instead of history. It is refused outright until the
 * CATALOG_SEARCH_ENABLED secret is "true", the switch catalog-search uses.
 *
 * A connection job (Trakt, Plex, Simkl) delegates to that provider's sync
 * function, acting for the user (_shared/workerActingUser.ts).
 *
 * Callers:
 *  - the database (service bearer): a trigger on import_jobs calls this when a
 *    job is queued and each time one leaves "running" with work still waiting
 *    (kick_import_worker, 20261222100000), so an import runs slice after slice
 *    with the app closed. pg_cron also calls it every 30 minutes via
 *    run_import_worker_tick, for retries and expired leases. Both claim any
 *    due job.
 *  - the app, right after enqueueing and while Home watches the job (user
 *    JWT): claims that user's job, unless another account's job has waited
 *    longer (claim_import_job, 20261111090000: at most 3 imports run at once,
 *    and a nudge must not starve someone who closed the app). The response
 *    then reports nothing about that other job.
 *
 * Private: verify_jwt = false in config.toml; both paths verify in code.
 */
import { SCREEN_READ_ONLY_CODE, SCREEN_READ_ONLY_MESSAGE, screenReadOnly } from '../_shared/freeTypeGuard.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { Database } from '../_shared/database.types.ts';
import { serviceKey } from '../_shared/serviceKey.ts';
import { hasServiceKeyBearer } from '../_shared/serviceBearer.ts';
// @ts-ignore: generated JavaScript bundle (scripts/build-import-engine.mjs)
import * as engineModule from '../_shared/importEngine.generated.js';
import { reportError } from '../_shared/posthogLog.ts';
import { simklReviewEntries, simklExactMatches } from '../_shared/simklReview.ts';
import { addToMyList } from '../_shared/myList.ts';
import { type BookAnswer, lookupIsbnMatches, searchBookItems } from '../_shared/catalogBooks.ts';

// The bundle keeps core's JSDoc, which Deno reads as types looser than the
// code (an `[]` default infers never[]). Core's own suite covers the engine;
// here it is called as the apps call it.
// deno-lint-ignore no-explicit-any
const engine: any = engineModule;

type Db = SupabaseClient<Database>;
type Job = Database['public']['Tables']['import_jobs']['Row'];

const BUCKET = 'import-uploads';
/** Titles matched per slice before the row is checkpointed. */
const SLICE = 100;
/** Stop starting new slices after this long; the next tick carries on. */
const BUDGET_MS = 45_000;
/** Only this much of the job's leftovers is kept for review. */
const REVIEW_CAP = 2000;
/** A review file nobody came back for is deleted after this long. */
const REVIEW_TTL_DAYS = 30;
const TMDB = 'https://api.themoviedb.org/3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// User-facing failure messages. Kept in step with packages/core/copy/importJobs.js
// (errors): the card shows last_error verbatim.
const ERRORS = {
  noEntries: 'No watch history was found in this file. Check you exported from the right source.',
  noBooks: 'No books were found in this file. Check you exported your library from the right site.',
  booksUnavailable: 'Importing books isn’t available yet.',
  screenNotTracked: SCREEN_READ_ONLY_MESSAGE,
  booksNotTracked: 'You chose to keep tracking something else for free. Go Premium to track books too.',
  unreadable: 'We couldn’t read this file. Make sure it’s the unmodified export.',
  connectionMissing: (source: string) => `${source} isn’t connected any more. Reconnect it in Settings and try again.`,
  plexSelection: 'Pick a Plex server and profile in Settings, then try again.',
  historyRead: 'We couldn’t check what’s already in your history, so the import stopped. Nothing was changed.',
  gaveUp: 'The import kept failing. Nothing already in Plot was changed. Try the file again from the import page.',
};
const SOURCE_NAMES: Record<string, string> = { trakt: 'Trakt', plex: 'Plex', simkl: 'Simkl' };

class TerminalError extends Error {}

// ── TMDB, server side ────────────────────────────────────────────────────────
// The apps go through the Worker → tmdb-proxy; here the key is in the env.

async function tmdbGet(path: string, params: Record<string, string> = {}) {
  const key = Deno.env.get('TMDB_API_KEY');
  if (!key) throw new Error('TMDB_API_KEY not configured');
  const url = new URL(`${TMDB}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('api_key', key);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (res.status === 429 && attempt < 3) {
      const wait = Number(res.headers.get('Retry-After')) || 1;
      await new Promise(r => setTimeout(r, Math.min(wait, 5) * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`TMDB ${res.status}`);
    return res.json();
  }
}

const tmdbDeps = {
  search: (title: string) => tmdbGet('/search/multi', { query: title }),
  findByImdbId: (id: string) => tmdbGet(`/find/${encodeURIComponent(id)}`, { external_source: 'imdb_id' }),
  findByTvdbId: (id: string | number) => tmdbGet(`/find/${encodeURIComponent(String(id))}`, { external_source: 'tvdb_id' }),
  findExternal: (id: string) => tmdbGet(`/find/${encodeURIComponent(id)}`, { external_source: 'imdb_id' }),
  getSeason: (id: number, season: number) => tmdbGet(`/tv/${id}/season/${season}`),
  // A TMDB account import names its titles by ID (packages/core/tmdbAccountImport.js).
  getTitle: (mediaType: 'movie' | 'tv', id: number) => tmdbGet(`/${mediaType}/${id}`),
};

// ── Storage artifacts ────────────────────────────────────────────────────────

const folder = (job: Job) => `${job.user_id}/${job.id}`;

async function readArtifact<T>(admin: Db, job: Job, name: string): Promise<T | null> {
  const { data, error } = await admin.storage.from(BUCKET).download(`${folder(job)}/${name}`);
  if (error || !data) return null;
  return JSON.parse(await data.text()) as T;
}

async function writeArtifact(admin: Db, job: Job, name: string, value: unknown) {
  const { error } = await admin.storage.from(BUCKET)
    .upload(`${folder(job)}/${name}`, new Blob([JSON.stringify(value)], { type: 'application/json' }), { upsert: true, contentType: 'application/json' });
  if (error) throw new Error(`Could not save ${name}: ${error.message}`);
}

async function removeArtifacts(admin: Db, job: Job, names: string[]) {
  if (!names.length) return;
  await admin.storage.from(BUCKET).remove(names.map(n => (n.includes('/') ? n : `${folder(job)}/${n}`))).catch(() => {});
}

// ── Job RPCs ─────────────────────────────────────────────────────────────────

async function rpc<T>(admin: Db, fn: string, args: Record<string, unknown>): Promise<T> {
  // deno-lint-ignore no-explicit-any
  const { data, error } = await (admin as any).rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

function progress(admin: Db, job: Job, patch: Record<string, unknown>): Promise<Job> {
  return rpc<Job>(admin, 'progress_import_job', { p_job: job.id, p_lease: job.lease_token, p_patch: patch });
}

function finish(admin: Db, job: Job, patch: Record<string, unknown>, done: boolean): Promise<Job> {
  return rpc<Job>(admin, 'finish_import_slice', { p_job: job.id, p_lease: job.lease_token, p_patch: patch, p_done: done });
}

// ── File jobs ────────────────────────────────────────────────────────────────

/** The parser id for a job's source. The Trakt export is the 'trakt' parser. */
const parserFor = (source: string) => (source === 'trakt-export' ? 'trakt' : source);

async function downloadUploads(admin: Db, job: Job) {
  const files = [];
  for (const path of job.files) {
    const { data, error } = await admin.storage.from(BUCKET).download(path);
    if (error || !data) throw new TerminalError(ERRORS.unreadable);
    const name = path.split('/').pop() || 'export';
    files.push({ name, size: data.size, text: () => data.text(), arrayBuffer: () => data.arrayBuffer() });
  }
  return files;
}

async function runFileJob(admin: Db, job: Job, startedAt: number) {
  // Watch-history files are movies and TV. An account that keeps Books or
  // Games cannot bring them in; stop here with a sentence it can read.
  if (await screenReadOnly(admin, job.user_id, 'import-worker')) throw new TerminalError(ERRORS.screenNotTracked);
  const outOfTime = () => Date.now() - startedAt > BUDGET_MS;
  // deno-lint-ignore no-explicit-any
  let checkpoint: any = job.checkpoint || {};

  if (job.phase === 'parse') {
    const files = await downloadUploads(admin, job);
    // deno-lint-ignore no-explicit-any
    let document: any;
    try {
      document = await engine.readImportSelection(parserFor(job.source), files);
    } catch (error) {
      throw new TerminalError(error instanceof Error && error.message ? error.message : ERRORS.unreadable);
    }
    const report: string[] = engine.importReportMessages(document);
    if (!document.entries.length) throw new TerminalError(report.length ? `${ERRORS.noEntries} ${report.join(' ')}` : ERRORS.noEntries);
    await writeArtifact(admin, job, '_entries.json', document.entries);
    checkpoint = { offset: 0, report };
    job = await progress(admin, job, { phase: 'resolve', progress_total: document.entries.length, progress_done: 0, checkpoint });
    if (job.status === 'cancelled') return cleanup(admin, job, true);
  }

  if (job.phase === 'resolve') {
    // deno-lint-ignore no-explicit-any
    const entries = await readArtifact<any[]>(admin, job, '_entries.json');
    if (!entries) throw new TerminalError(ERRORS.unreadable);
    // deno-lint-ignore no-explicit-any
    const resolved: any[] = (checkpoint.offset > 0 && await readArtifact<any[]>(admin, job, '_resolved.json')) || [];
    let offset: number = Math.min(resolved.length, Number(checkpoint.offset) || 0);
    resolved.length = offset;
    while (offset < entries.length) {
      if (outOfTime()) return finish(admin, job, { checkpoint: { ...checkpoint, offset }, progress_done: offset }, false);
      const slice = entries.slice(offset, offset + SLICE);
      resolved.push(...await engine.resolveImportEntries(slice, tmdbDeps));
      offset += slice.length;
      await writeArtifact(admin, job, '_resolved.json', resolved);
      checkpoint = { ...checkpoint, offset };
      job = await progress(admin, job, { progress_done: offset, checkpoint });
      if (job.status === 'cancelled') return cleanup(admin, job, true);
    }
    job = await progress(admin, job, { phase: 'write', progress_done: entries.length, checkpoint });
    if (job.status === 'cancelled') return cleanup(admin, job, true);
    // The write reads history and plans; give it a fresh tick if this one is spent.
    if (outOfTime()) return finish(admin, job, { phase: 'write' }, false);
  }

  if (job.phase === 'write') {
    // deno-lint-ignore no-explicit-any
    const resolved = await readArtifact<any[]>(admin, job, '_resolved.json');
    if (!resolved) throw new TerminalError(ERRORS.unreadable);
    const review = await engine.reviewImportDuplicates({ userId: job.user_id, resolved });
    if (review.error) throw new Error(ERRORS.historyRead);
    const { rows: existing, error: existingError } = await engine.readExistingHistory({
      userId: job.user_id,
      // deno-lint-ignore no-explicit-any
      tmdbIds: review.resolved.flatMap((r: any) => (r.candidates || []).map((c: any) => c.id)),
    });
    if (existingError) throw new Error(ERRORS.historyRead);
    const split = engine.splitImportForBackground(engine.reviewPendingWatchSummaries(review.resolved));
    // deno-lint-ignore no-explicit-any
    let outcome: any = { inserted: 0, failed: 0, duplicates: 0 };
    // What earlier runs of this write saved (see the retry below).
    const savedEarlier = Number(checkpoint.saved) || 0;
    if (split.ready.length) {
      // deno-lint-ignore no-explicit-any
      const rows: any[] = engine.buildImportRows({ userId: job.user_id, resolved: split.ready }).map((c: any) => c.row);
      // deno-lint-ignore no-explicit-any
      const known: any[] = split.ready[0]?.destination ? [] : existing;
      const plan = engine.planHistoryImport({ rows, existing: known });
      outcome = await engine.writeImportDocument({ userId: job.user_id, resolved: split.ready, summaryRows: plan.rows });
      // Every entry refused and none saved is a failed import, not a partial
      // one. Throw before the files are removed: the job retries the write
      // (saves are keyed, so a retry adds nothing twice) and, if it keeps
      // failing, ends "failed" with the gaveUp message and an error in PostHog.
      if (engine.importSavedNothing(outcome) && !savedEarlier) throw new Error(`write saved none of ${outcome.failed} entries`);
    }
    // Some entries saved and some did not. If the ones left behind failed on
    // something passing (no response, a timeout, a 5xx), finishing here would
    // file the job as "partial" and delete the upload with those rows still
    // unsaved. Keep the files, note what is saved so far, and let the job
    // retry the write with its usual backoff. After BACKGROUND_WRITE_RETRIES
    // tries, or for a refusal a retry cannot fix, it finishes as "partial"
    // with the unsaved count, as before (core's settleBackgroundWrite).
    const settled = engine.settleBackgroundWrite(outcome, { attempts: job.attempts, savedEarlier });
    if (settled.retry) {
      job = await progress(admin, job, { checkpoint: { ...checkpoint, saved: settled.imported } });
      if (job.status === 'cancelled') return cleanup(admin, job, true);
      const why = engine.mainImportFailure(outcome.failures);
      throw new Error(`write left ${settled.failed} entries unsaved (${why.error_kind}${why.error_code ? ` ${why.error_code}` : ''}${why.http_status ? ` ${why.http_status}` : ''}); retrying`);
    }
    const kept = split.review.slice(0, REVIEW_CAP);
    if (kept.length) await writeArtifact(admin, job, '_review.json', kept);
    await removeArtifacts(admin, job, [...job.files, '_entries.json', '_resolved.json']);
    return finish(admin, job, {
      imported: settled.imported, duplicates: settled.duplicates, failed: settled.failed, review_count: kept.length,
      checkpoint: { report: checkpoint.report || [], leftOut: split.leftOut.length, reviewDropped: split.review.length - kept.length },
      last_error: null,
    }, true);
  }

  return job;
}

// ── Books jobs (Goodreads, StoryGraph) ───────────────────────────────────────

const BOOK_SOURCES = ['goodreads', 'storygraph'];
/** Books matched per slice before the row is checkpointed. */
const BOOK_SLICE = 15;
/** Between Open Library requests: about 37 a minute, under the account's 40. */
const BOOK_REQUEST_GAP_MS = 1600;

/**
 * One Open Library request for this job, counted against the job owner's
 * allowance exactly as a search from the app is. Over the allowance answers
 * `rateLimited`, which stops the slice; the job carries on from the same book
 * on a later tick. A count that cannot be read throws instead: that is a
 * fault, so the job retries with its backoff and eventually fails, rather
 * than waiting for ever on an allowance that is not the problem.
 */
async function admittedBookRequest(admin: Db, job: Job, call: () => Promise<BookAnswer>) {
  // deno-lint-ignore no-explicit-any
  const { data: admitted, error } = await (admin as any).rpc('admit_catalog_search_request', { p_user_id: job.user_id });
  if (error) throw new Error(`quota check failed: ${error.message}`);
  if (!admitted) return { results: [], matches: {}, failed: [], rateLimited: true };
  return call();
}

async function runBookJob(admin: Db, job: Job, startedAt: number) {
  if (Deno.env.get('CATALOG_SEARCH_ENABLED') !== 'true') throw new TerminalError(ERRORS.booksUnavailable);
  // This worker writes with the service role, which skips the library's row
  // security. Ask the rule it enforces (20261206150000) before doing any work:
  // a free account that keeps another type must not gain books this way.
  if (!(await rpc<boolean>(admin, 'can_user_track_type', { p_user: job.user_id, p_type: 'books' }))) {
    throw new TerminalError(ERRORS.booksNotTracked);
  }
  const outOfTime = () => Date.now() - startedAt > BUDGET_MS;
  // deno-lint-ignore no-explicit-any
  let checkpoint: any = job.checkpoint || {};

  if (job.phase === 'parse') {
    const files = await downloadUploads(admin, job);
    // deno-lint-ignore no-explicit-any
    let parsed: any;
    try {
      parsed = engine.parseBookExport(await files[0].text());
    } catch {
      throw new TerminalError(ERRORS.unreadable);
    }
    // The file must be the export the job says it is.
    if (parsed.source !== job.source) throw new TerminalError(ERRORS.unreadable);
    if (!parsed.entries.length) throw new TerminalError(ERRORS.noBooks);
    await writeArtifact(admin, job, '_entries.json', parsed.entries);
    checkpoint = { offset: 0, resolvedCount: 0, alreadySaved: 0, unmatched: 0, notTried: 0 };
    job = await progress(admin, job, { phase: 'resolve', progress_total: parsed.entries.length, progress_done: 0, checkpoint });
    if (job.status === 'cancelled') return cleanup(admin, job, true);
  }

  if (job.phase === 'resolve') {
    // deno-lint-ignore no-explicit-any
    const entries = await readArtifact<any[]>(admin, job, '_entries.json');
    if (!entries) throw new TerminalError(ERRORS.unreadable);
    let offset: number = Math.min(entries.length, Number(checkpoint.offset) || 0);
    // The checkpoint says how many matches the file held when it was taken.
    // Fewer than that (the file unreadable, or gone) must not be mistaken for
    // "no matches so far": stop and retry. More than that is a slice whose
    // checkpoint never landed; it is about to be matched again, so drop it.
    const resolvedCount = Number(checkpoint.resolvedCount) || 0;
    // deno-lint-ignore no-explicit-any
    const resolved: any[] = (offset > 0 && await readArtifact<any[]>(admin, job, '_resolved.json')) || [];
    if (resolved.length < resolvedCount) throw new Error(`matches so far could not be read (${resolved.length} of ${resolvedCount})`);
    resolved.length = resolvedCount;
    // Stop for now, to carry on from `offset` on a later tick.
    const pauseHere = async () => {
      const paused = await finish(admin, job, { checkpoint, progress_done: offset }, false);
      return paused.status === 'cancelled' ? cleanup(admin, paused, true) : paused;
    };
    const saved = await engine.readSavedBooks(job.user_id);
    const deps = {
      saved,
      lookup: (isbns: string[]) => admittedBookRequest(admin, job, () => lookupIsbnMatches(admin, isbns, 'import-worker')),
      search: (term: string) => admittedBookRequest(admin, job, () => searchBookItems(admin, term, 'import-worker')),
      pause: () => new Promise((r) => setTimeout(r, BOOK_REQUEST_GAP_MS)),
    };
    while (offset < entries.length) {
      if (outOfTime()) return pauseHere();
      const slice = entries.slice(offset, offset + BOOK_SLICE);
      const out = await engine.resolveBookEntries(slice, deps);
      // Over the allowance: keep nothing from this slice and come back to it.
      if (out.rateLimited) return pauseHere();
      // Every lookup in the slice failed: Open Library or the catalog is
      // down. Retry with the job's backoff rather than count them as lost.
      // After two retries, count this slice as not imported and move on, so
      // one book that never answers cannot cost the books already matched.
      if (out.notTried.length === slice.length && job.attempts < 2) {
        throw new Error(`book lookups failed for all ${slice.length} entries at ${offset}`);
      }
      resolved.push(...out.resolved);
      offset += slice.length;
      await writeArtifact(admin, job, '_resolved.json', resolved);
      checkpoint = {
        offset,
        resolvedCount: resolved.length,
        alreadySaved: (Number(checkpoint.alreadySaved) || 0) + out.alreadySaved.length,
        unmatched: (Number(checkpoint.unmatched) || 0) + out.unmatched.length,
        notTried: (Number(checkpoint.notTried) || 0) + out.notTried.length,
      };
      job = await progress(admin, job, { progress_done: offset, checkpoint });
      if (job.status === 'cancelled') return cleanup(admin, job, true);
    }
    job = await progress(admin, job, { phase: 'write', progress_done: entries.length, checkpoint });
    if (job.status === 'cancelled') return cleanup(admin, job, true);
  }

  if (job.phase === 'write') {
    // deno-lint-ignore no-explicit-any
    const resolved = await readArtifact<any[]>(admin, job, '_resolved.json');
    // Unreadable is not "nothing matched": retry rather than finish empty.
    if (!resolved || resolved.length < (Number(checkpoint.resolvedCount) || 0)) throw new Error('matches could not be read for the write');
    const outcome = await engine.writeBookEntries(resolved, { userId: job.user_id });
    // Nothing saved and something refused: retry the write. A book saved by
    // an earlier try is a duplicate on the next, never a second row.
    if (!outcome.inserted && outcome.failed > 0) {
      const why = engine.mainImportFailure(outcome.failures);
      throw new Error(`book write saved none of ${outcome.failed} (${why.error_kind}${why.error_code ? ` ${why.error_code}` : ''})`);
    }
    await removeArtifacts(admin, job, [...job.files, '_entries.json', '_resolved.json']);
    return finish(admin, job, {
      imported: outcome.inserted,
      duplicates: outcome.duplicates + (Number(checkpoint.alreadySaved) || 0),
      failed: outcome.failed + (Number(checkpoint.notTried) || 0),
      review_count: 0,
      // `leftOut`: books with no match, under the key watch-history jobs use.
      checkpoint: { report: [], leftOut: Number(checkpoint.unmatched) || 0 },
      last_error: null,
    }, true);
  }

  return job;
}

/** A cancelled job leaves nothing in the bucket. */
async function cleanup(admin: Db, job: Job, _cancelled: boolean) {
  await removeArtifacts(admin, job, [...job.files, '_entries.json', '_resolved.json', '_review.json']);
  return job;
}

// ── Connection jobs ──────────────────────────────────────────────────────────

async function runConnectionJob(admin: Db, job: Job) {
  const fn = { trakt: 'trakt-sync', plex: 'media-sync', simkl: 'simkl-sync' }[job.source];
  const action = job.source === 'simkl' ? 'sync' : 'import-history';
  if (!fn) throw new TerminalError('Unsupported connection source');
  const base = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const res = await fetch(`${base}/functions/v1/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${serviceKey()}` },
    // Simkl's one action reads only what changed unless asked for everything.
    // This is the full import, so it asks.
    body: JSON.stringify({ action, user_id: job.user_id, ...(job.source === 'simkl' ? { full: true } : {}) }),
    signal: AbortSignal.timeout(120_000),
  });
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (res.status === 404) throw new TerminalError(ERRORS.connectionMissing(SOURCE_NAMES[job.source] || job.source));
  if (res.status === 409) throw new TerminalError(ERRORS.plexSelection);
  if (res.status === 403 && body.code === SCREEN_READ_ONLY_CODE) throw new TerminalError(ERRORS.screenNotTracked);
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : `${fn} failed (${res.status})`);
  // The import itself is done. What follows only decides whether the person is
  // offered "Finish matching", so a failure here is reported and the job still
  // finishes as the success it was.
  let review = { count: 0, leftOut: 0 };
  if (job.source === 'simkl') {
    try {
      review = await keepUnmatchedForReview(admin, job, body.unmatched, body.unmatchedPlanned);
    } catch (error) {
      reportError('import-worker', '[import-worker] simkl review list failed', error);
    }
  }
  return finish(admin, job, {
    imported: Number(body.importedCount) || 0, duplicates: Number(body.alreadyCount) || 0, failed: 0, review_count: review.count,
    progress_total: Number(body.sourceCount) || 0, progress_done: Number(body.sourceCount) || 0, last_error: null,
    ...(review.count || review.leftOut ? { checkpoint: { report: [], leftOut: review.leftOut } } : {}),
  }, true);
}

/** Time a Simkl job may spend matching what the sync could not place. */
const REVIEW_BUDGET_MS = 40_000;

/**
 * Titles a Simkl import could not place (no TMDB id from Simkl: mostly later
 * anime seasons, OVAs and specials) go through the same matcher a file import
 * uses.
 *
 * Watched titles with something to choose from are kept as _review.json for
 * the import page's "Finish matching" step. Nothing is written to history
 * here: the person chooses. A title whose match is already in the person's
 * history is dropped from the list. That is the usual case for a later season,
 * which TMDB files under a series the import has just saved, and there is
 * nothing left to decide.
 *
 * Planned titles have no such step (it is for history). One is added to the
 * watchlist only when an outside id names exactly one TMDB title, which is as
 * sure as the ids Simkl sends itself; the rest are counted as left out.
 *
 * Matching stops at REVIEW_BUDGET_MS. What was not reached is left out.
 */
async function keepUnmatchedForReview(admin: Db, job: Job, unmatched: unknown, planned: unknown): Promise<{ count: number; leftOut: number }> {
  const stopAt = Date.now() + REVIEW_BUDGET_MS;
  // deno-lint-ignore no-explicit-any
  const match = async (entries: any[]): Promise<any[]> => {
    // deno-lint-ignore no-explicit-any
    const out: any[] = [];
    for (let offset = 0; offset < entries.length && Date.now() < stopAt; offset += SLICE) {
      out.push(...await engine.resolveImportEntries(entries.slice(offset, offset + SLICE), tmdbDeps));
    }
    return out;
  };

  const entries = simklReviewEntries(unmatched, 300);
  const resolved = await match(entries);
  let leftOut = entries.length - resolved.length;
  let count = 0;
  if (resolved.length) {
    const { rows: existing, error } = await engine.readExistingHistory({
      userId: job.user_id,
      // deno-lint-ignore no-explicit-any
      tmdbIds: resolved.filter((r: any) => r.status === 'matched').map((r: any) => r.tmdbId),
    });
    if (error) throw new Error(ERRORS.historyRead);
    // deno-lint-ignore no-explicit-any
    const have = new Set((existing as any[]).map(row => `${row.media_type}:${row.tmdb_id}`));
    // deno-lint-ignore no-explicit-any
    const open = resolved.filter((r: any) => !(r.status === 'matched' && have.has(`${r.mediaType}:${r.tmdbId}`)));
    // deno-lint-ignore no-explicit-any
    const kept = open.filter((r: any) => (r.candidates || []).length).slice(0, REVIEW_CAP);
    if (kept.length) await writeArtifact(admin, job, '_review.json', kept);
    count = kept.length;
    leftOut += open.length - kept.length;
  }

  const plannedEntries = simklReviewEntries(planned, 100);
  if (plannedEntries.length) {
    const matched = await match(plannedEntries);
    const exact = simklExactMatches(matched);
    try {
      // The full import the person asked for: a title they removed comes back, as it does for the rest of the watchlist.
      if (exact.length) await addToMyList(admin, job.user_id, exact, { source: 'simkl', again: true });
    } catch (error) {
      reportError('import-worker', '[import-worker] simkl planned titles failed', error);
    }
    // Two planned seasons can name one series: count the entries placed, not the titles.
    // deno-lint-ignore no-explicit-any
    leftOut += plannedEntries.length - matched.filter((r: any) => simklExactMatches([r]).length).length;
  }
  return { count, leftOut };
}

// ── Sweep ────────────────────────────────────────────────────────────────────

/**
 * Review files older than REVIEW_TTL_DAYS go, and the card stops offering
 * "Finish matching" for them. Called daily by run_import_review_sweep (cron,
 * service bearer). Files the user finished were already removed by the app.
 */
async function sweepReviews(admin: Db) {
  const cutoff = new Date(Date.now() - REVIEW_TTL_DAYS * 86_400_000).toISOString();
  const { data, error } = await admin.from('import_jobs').select('id, user_id')
    .gt('review_count', 0).in('status', ['succeeded', 'partial', 'failed', 'cancelled']).lt('updated_at', cutoff).limit(500);
  if (error) throw new Error(`sweep: ${error.message}`);
  const stale = data ?? [];
  if (stale.length) {
    await admin.storage.from(BUCKET).remove(stale.map(j => `${j.user_id}/${j.id}/_review.json`)).catch(() => {});
    const { error: updateError } = await admin.from('import_jobs')
      .update({ review_count: 0, updated_at: new Date().toISOString() }).in('id', stale.map(j => j.id));
    if (updateError) throw new Error(`sweep: ${updateError.message}`);
  }
  return stale.length;
}

// ── Entry ────────────────────────────────────────────────────────────────────

async function callerScope(req: Request): Promise<{ user: string | null } | Response> {
  if (hasServiceKeyBearer(req)) return { user: null };
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Unauthorized' }, 401);
  const asUser = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error } = await asUser.auth.getUser();
  if (error || !user) return json({ error: 'Unauthorized' }, 401);
  return { user: user.id };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const scope = await callerScope(req);
  if (scope instanceof Response) return scope;

  const admin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', serviceKey());
  const body = await req.json().catch(() => ({})) as { action?: string };
  if (body.action === 'sweep') {
    // The cron's job, not a user's: a user JWT gets no further.
    if (scope.user) return json({ error: 'Forbidden' }, 403);
    try {
      return json({ swept: await sweepReviews(admin) });
    } catch (error) {
      reportError('import-worker', '[import-worker] sweep', error);
      return json({ error: 'Sweep failed.' }, 500);
    }
  }
  // The bundled pipeline reads these exactly as the apps do (main.jsx / configureCore.ts).
  engine.configure({
    supabaseClient: admin,
    // The worker is the service role: it has no session for the import
    // writers to read the account from, so they are called by account.
    importActsForUser: true,
    importEventsEnabled: Deno.env.get('IMPORT_EVENTS_ENABLED') === 'true',
    importAnnotationsEnabled: Deno.env.get('IMPORT_ANNOTATIONS_ENABLED') === 'true',
    // On unless the secret is 'false' (the apps use the same rule).
    tvTimeImportEnabled: Deno.env.get('TVTIME_IMPORT_ENABLED') !== 'false',
  });

  let job: Job | null;
  try {
    job = await rpc<Job | null>(admin, 'claim_import_job', { p_user: scope.user });
  } catch (error) {
    reportError('import-worker', '[import-worker] claim', error);
    return json({ error: 'Import storage is unavailable.' }, 503);
  }
  if (!job) return json({ idle: true });

  const startedAt = Date.now();
  try {
    const result = job.kind === 'connection' ? await runConnectionJob(admin, job)
      : BOOK_SOURCES.includes(job.source) ? await runBookJob(admin, job, startedAt)
      : await runFileJob(admin, job, startedAt);
    // A nudge may run someone else's job (oldest first); it learns nothing about it.
    if (scope.user && job.user_id !== scope.user) return json({ ran: true });
    return json({ jobId: job.id, status: result.status, phase: result.phase, progress: result.progress_done });
  } catch (error) {
    const terminal = error instanceof TerminalError;
    const message = error instanceof Error ? error.message : 'Import failed.';
    reportError('import-worker', '[import-worker]', job.id, message);
    try {
      await rpc(admin, 'fail_import_job', {
        p_job: job.id, p_lease: job.lease_token, p_error: terminal ? message : ERRORS.gaveUp,
        p_retry_seconds: Math.min(900, 30 * 2 ** job.attempts), p_terminal: terminal,
      });
      // A job that will not run again leaves nothing behind.
      if (terminal || job.attempts >= 5) await cleanup(admin, job, false);
    } catch (failError) {
      reportError('import-worker', '[import-worker] fail', failError);
    }
    if (scope.user && job.user_id !== scope.user) return json({ ran: true });
    return json({ jobId: job.id, failed: true, terminal });
  }
});
