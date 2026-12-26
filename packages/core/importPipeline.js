/* The watch-history import, end to end, shared by both apps.
 *
 * The pure parts of this already lived in core (importParsing, importDedup,
 * importPlan — ~380 tested lines). The orchestration around them did not: web
 * and mobile each hand-wrote ~600 lines of resolve/read/build/write, and they
 * diverged on every step. Mobile ignored the release year when picking a TMDB
 * match, dropped ratings and reviews on the floor, and read the user's *whole*
 * history unscoped and unpaginated — so past PostgREST's row cap it silently
 * under-detected what was already there and the upsert overwrote existing
 * ratings and notes. That is the data loss importPlan.js was written to stop.
 *
 * The apps keep their own step machines (the user confirms a preview between
 * planning and writing), so this exports the four steps rather than one
 * run-it-all function. Network access is injected, so the whole sequence is
 * testable without TMDB or a database.
 */
import { writeImportedAnnotations } from './importAnnotations.js';
import { writeImportedList } from './importLists.js';
import { planHistoryImport } from './importPlan.js';
import { buildWatchEvent, leftOutWatchSummary, possibleWatchDuplicates, needsDuplicateReview, requiresEpisodeIdentity, reviewPendingWatchSummaries } from './importEvents.js';
import { getConfig } from './config.js';
import { supabase } from './supabase.js';
import { importRpc } from './importRpc.js';
import { genreIdsFromItem } from './media.js';
import { HISTORY_CONFLICT_TARGET } from './userMedia.js';
import { watchedAtFor } from './importParsing.js';
import { emit, HISTORY_CHANGED_EVENT } from './events.js';
import { markBrevoImported } from './brevoLifecycleClient.js';
import { createImportRetry, runImportWrite, noteImportFailure, withImportFailures, mergeImportFailures, mainImportFailure, IMPORT_NOT_SENT } from './importRetry.js';

/** TMDB searches run concurrently in batches, with a pause between them. */
const RESOLVE_BATCH = 4;
const RESOLVE_DELAY_MS = 250;
/** History rows are written in batches of this size. */
const WRITE_BATCH = 50;
/** PostgREST caps a response at 1000 rows (Supabase's db-max-rows). */
const READ_PAGE = 1000;
/**
 * Ids per `.in(...)` filter. This — not the paging below — is what actually
 * keeps each response under the cap: `history` is unique on
 * (user_id, tmdb_id, media_type), so 200 ids can return at most ~400 rows. The
 * paging loop is belt-and-braces for a future where that constraint relaxes
 * (it already did once, on `journal`, to allow rewatches).
 */
const ID_CHUNK = 200;

async function readSafely(query) {
  try { return await query; } catch (error) { return { data: null, error }; }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const matchTitle = value => String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

/** Only a unique title/type/year match can be accepted without review. */
/** Why an import stopped. Slugs only: parser messages can quote file contents. */
export const IMPORT_FAILURE_REASONS = Object.freeze({
  UNREADABLE_FILE:     'unreadable_file',
  EMPTY_FILE:          'empty_file',
  LISTS_UNAVAILABLE:   'lists_unavailable',
  HISTORY_READ_FAILED: 'history_read_failed',
  MATCH_FAILED:        'match_failed',
  WRITE_FAILED:        'write_failed',
  CONNECTION_FAILED:   'connection_failed',
  // The account may not import this (a free plan that keeps another type, or
  // books before they are on). The file and the connection were never tried.
  NOT_ALLOWED:         'not_allowed',
});

/** Which surface an import began from. Read from the import page's ?from= param. */
export const IMPORT_ENTRY_POINTS = Object.freeze({
  ONBOARDING:        'onboarding',
  FINISHING_TOUCHES: 'finishing_touches',
  IMPORT_PAGE:       'import_page',
  SETTINGS:          'settings',
});

/**
 * @param {string | null | undefined} value
 * @returns {string} a known entry point; anything else is the import page itself
 */
export function importEntryFromParam(value) {
  return Object.values(IMPORT_ENTRY_POINTS).includes(/** @type {any} */ (value)) ? /** @type {string} */ (value) : IMPORT_ENTRY_POINTS.IMPORT_PAGE;
}

/**
 * One import's reporter: every event carries the entry point, and the end of
 * the import carries how long it took.
 *
 * - `duration_ms`: from import_started to the end (for a file import this
 *   includes the time spent reviewing the preview).
 * - `write_ms`: from the confirm tap to the end of the write (file imports).
 *
 * Durations are whole milliseconds and never negative. Never throws.
 *
 * @param {{ entry?: string, now?: () => number }} [opts]
 */
export function createImportReporter({ entry = IMPORT_ENTRY_POINTS.IMPORT_PAGE, now = Date.now } = {}) {
  /** @type {number | null} */ let startedAt = null;
  /** @type {number | null} */ let writeAt = null;
  const since = (t) => (t == null ? undefined : Math.max(0, Math.round(now() - t)));
  const timing = () => {
    /** @type {{ duration_ms?: number, write_ms?: number }} */
    const out = {};
    const duration = since(startedAt);
    const write = since(writeAt);
    if (duration !== undefined) out.duration_ms = duration;
    if (write !== undefined) out.write_ms = write;
    return out;
  };
  return {
    entry,
    /** @param {string} source */
    selected(source) {
      reportImport('selected', { source, entry });
    },
    /** The Letterboxd data-export link. Leaving after this is expected. */
    exportOpened() {
      reportImport('export_opened', { source: 'letterboxd', entry });
    },
    /** They left the upload step, or dismissed the reminder.
     * @param {'left' | 'dismissed'} reason
     */
    abandoned(reason) {
      reportImport('abandoned', { source: 'letterboxd', entry, reason });
    },
    /** @param {'started' | 'completed' | 'failed'} stage @param {{ source: string, count?: number, failed_count?: number, reason?: string, job_id?: string }} props */
    report(stage, props) {
      if (stage === 'started') { startedAt = now(); writeAt = null; reportImport('started', { ...props, entry }); return; }
      reportImport(stage, { ...props, entry, ...timing() });
      startedAt = null;
      writeAt = null;
    },
    /** The confirm tap: the write starts now. */
    writing() { writeAt = now(); },
    /** @param {string} source @param {{ inserted: number, failed: number, failures?: import('./importRetry.js').ImportFailureCount[] }} outcome */
    outcome(source, outcome) {
      const extra = { entry, ...timing() };
      reportImportOutcome(source, outcome, extra);
      startedAt = null;
      writeAt = null;
    },
  };
}

/**
 * Report an import's lifecycle through the onImport seam. Both apps call this
 * at the same three moments (the file parsed or the account import began; the
 * write finished; the import stopped), so import_started / import_completed /
 * import_failed mean the same thing on web and mobile. Never throws.
 *
 * @param {'selected' | 'started' | 'completed' | 'failed' | 'export_opened' | 'abandoned'} stage
 * @param {{ source: string, count?: number, failed_count?: number, reason?: string, entry?: string, duration_ms?: number, write_ms?: number,
 *   error_kind?: string, error_code?: string, http_status?: number, job_id?: string }} props
 */
export function reportImport(stage, props) {
  try { getConfig().onImport?.({ stage, ...props }); } catch { /* analytics is best-effort */ }
  // A finished import, including one that only found duplicates. The hourly
  // job copies the flag onto the Brevo contact. Never throws.
  if (stage === 'completed') void markBrevoImported();
}

/**
 * Report a finished file import from its write outcome. A write where every
 * row failed is a failure, not a completion: import_completed is a Tier 2
 * activation event, and an import that saved nothing must not activate anyone.
 *
 * When rows went unsaved, the event says why: `error_kind`, `error_code` and
 * `http_status`, the props action_failed uses, for the reason behind the most
 * unsaved rows. Never the error's message.
 *
 * @param {string} source
 * @param {{ inserted: number, failed: number, failures?: import('./importRetry.js').ImportFailureCount[] }} outcome
 * @param {{ entry?: string, duration_ms?: number, write_ms?: number }} [extra] added to the event
 */
export function reportImportOutcome(source, { inserted, failed, failures }, extra = {}) {
  const why = failed ? mainImportFailure(failures) : {};
  if (!inserted && failed) {
    reportImport('failed', { source, reason: IMPORT_FAILURE_REASONS.WRITE_FAILED, failed_count: failed, ...why, ...extra });
  } else {
    reportImport('completed', { source, count: inserted, failed_count: failed, ...why, ...extra });
  }
}

export function pickTmdbMatch(entry, results = []) {
  const candidates = results.filter(r =>
    ['movie', 'tv'].includes(r.media_type) &&
    (!entry.hint || entry.hint === 'unknown' || r.media_type === entry.hint) &&
    matchTitle(r.title || r.name) === matchTitle(entry.title) &&
    (!entry.year || (r.release_date || r.first_air_date || '').slice(0, 4) === String(entry.year)));
  return candidates.length === 1 ? candidates[0] : null;
}

/** Choose only a candidate that came from the search response, or skip it.
 * @param {any} entry
 * @param {string} candidateKey Empty string leaves the entry unselected.
 */
export function chooseImportMatch(entry, candidateKey) {
  const match = entry.candidates?.find(r => `${r.media_type}:${r.id}` === candidateKey);
  if (!match) return { ...entry, status: 'unmatched', tmdbId: undefined, mediaType: undefined, tmdbTitle: undefined, posterPath: null };
  const chosen = { ...entry, status: 'matched', tmdbId: match.id, mediaType: match.media_type,
    tmdbTitle: match.title || match.name, posterPath: match.poster_path ?? null,
    genreIds: genreIdsFromItem(match), releaseDate: match.release_date || match.first_air_date || null, duplicateDecision: null };
  // A named episode resolved for one series must never carry its ordinal into
  // a different series when the user changes the title match.
  if (entry.episodeTitle && entry.episodeResolvedFor !== match.id) chosen.episodeNumber = undefined;
  if (getConfig().importEventsEnabled && requiresEpisodeIdentity(chosen)) return { ...chosen, status: 'unmatched', reason: 'episode_identity_required' };
  return { ...chosen, duplicateCandidates: entry.knownEvents ? possibleWatchDuplicates(chosen, entry.knownEvents) : [] };
}

/** Resolve a named episode after the user selects a verified catalogue candidate.
 * @param {any} entry
 * @param {string} candidateKey
 * @param {{ getSeason: (id: number, season: number) => Promise<any> }} deps
 */
export async function resolveImportMatch(entry, candidateKey, { getSeason }) {
  const chosen = chooseImportMatch(entry, candidateKey);
  if (!candidateKey || entry.source !== 'netflix' || !entry.episodeTitle
      || chosen.mediaType !== 'tv' || !Number.isSafeInteger(entry.seasonNumber) || entry.seasonNumber < 0) return chosen;
  try {
    const season = await getSeason(chosen.tmdbId, entry.seasonNumber);
    const episodes = (season?.episodes || []).filter(episode =>
      matchTitle(episode.name) === matchTitle(entry.episodeTitle)
      && Number.isSafeInteger(episode.episode_number) && episode.episode_number > 0);
    const resolved = { ...entry, reason: 'review', episodeNumber: undefined, episodeResolvedFor: undefined };
    if (episodes.length === 1) {
      resolved.episodeNumber = episodes[0].episode_number;
      resolved.episodeResolvedFor = chosen.tmdbId;
    }
    return chooseImportMatch(resolved, candidateKey);
  } catch {
    return { ...chosen, status: 'unmatched', episodeNumber: undefined, episodeResolvedFor: undefined, reason: 'search_failed' };
  }
}

function externalIdResults(response) {
  return [
    ...(response?.movie_results || []).map(result => ({ ...result, media_type: 'movie' })),
    ...(response?.tv_results || []).map(result => ({ ...result, media_type: 'tv' })),
  ];
}

/**
 * Resolve parsed entries to TMDB titles.
 * @param {any[]} entries
 * @param {{ search: (title: string) => Promise<any>, findByImdbId?: (id: string) => Promise<any>, findByTvdbId?: (id: number|string) => Promise<any>, findExternal?: (id: string) => Promise<any>, getSeason?: (id: number, season: number) => Promise<any>, getTitle?: (mediaType: 'movie' | 'tv', id: number) => Promise<any>, onProgress?: (done: number, total: number) => void }} [deps]
 *   getTitle: TMDB's details for a title (`/movie/{id}`, `/tv/{id}`). An entry
 *   whose source already names the TMDB title (`tmdbRef`, a TMDB account
 *   import) is looked up by that ID instead of searched by name, so it matches
 *   exactly. Without getTitle it falls back to the title search.
 * @returns {Promise<any[]>} one result per entry, `status: 'matched' | 'unmatched'`
 */
export async function resolveImportEntries(entries, { search, findByImdbId, findByTvdbId, getSeason, findExternal, getTitle, onProgress } = /** @type {any} */ ({})) {
  const resolved = [];
  const searches = new Map();

  for (const batch of chunk(entries, RESOLVE_BATCH)) {
    let requested = false;
    const settled = await Promise.all(batch.map(async (entry) => {
      try {
        const ref = entry.tmdbRef;
        if (ref && getTitle && Number.isSafeInteger(ref.id) && ref.id > 0 && ['movie', 'tv'].includes(ref.mediaType)) {
          // The ID came from TMDB's account response, but the file passed
          // through the person's device: take the title, poster and genres
          // from TMDB, never from the file.
          const titleKey = `tmdb:${ref.mediaType}:${ref.id}`;
          // The ID is exact, so a brief TMDB error is worth one more try
          // before the title is left out.
          const lookup = () => getTitle(ref.mediaType, ref.id);
          if (!searches.has(titleKey)) { requested = true; searches.set(titleKey, lookup().catch(() => sleep(1000).then(lookup))); }
          const item = await searches.get(titleKey);
          if (item?.id !== ref.id) return { ...entry, status: 'unmatched', candidates: [], reason: 'not_found' };
          const candidate = { ...item, media_type: ref.mediaType };
          return chooseImportMatch({ ...entry, candidates: [candidate], reason: 'tmdb_id' }, `${ref.mediaType}:${ref.id}`);
        }
        if (entry.externalId && findExternal && !entry.externalIds?.imdb) {
          try {
            const match = pickTmdbMatch(entry, externalIdResults(await findExternal(entry.externalId)));
            if (match) return chooseImportMatch({ ...entry, candidates: [match], reason: 'external_id' }, `${match.media_type}:${match.id}`);
          } catch { /* Legacy title-level imports can fall back to title review. */ }
        }
        // TMDB supports TVDB find for television, not movie identities.
        // A TV Time movie with no IMDb ID must go through title review.
        const externalSource = entry.externalIds?.imdb ? 'imdb' : entry.externalIds?.tvdb && entry.hint !== 'movie' ? 'tvdb' : null;
        if (externalSource) {
          const lookup = externalSource === 'imdb' ? findByImdbId : findByTvdbId;
          if (!lookup) throw new Error('External identifier lookup is required');
          const externalId = entry.externalIds[externalSource];
          const externalKey = `${externalSource}:${externalId}`;
          if (!searches.has(externalKey)) { requested = true; searches.set(externalKey, lookup(externalId)); }
          const external = await searches.get(externalKey);
          if (!external) throw new Error('External identifier lookup failed');
          const candidates = [
            ...(external.movie_results || []).map(item => ({ ...item, media_type: 'movie' })),
            ...(external.tv_results || []).map(item => ({ ...item, media_type: 'tv' })),
          ].filter(item => Number.isSafeInteger(item.id) && item.id > 0);
          if (candidates.length) {
            const compatible = candidates.filter(item => !entry.hint || entry.hint === 'unknown' || item.media_type === entry.hint);
            return chooseImportMatch({ ...entry, candidates, reason: 'external_id' },
              compatible.length === 1 ? `${compatible[0].media_type}:${compatible[0].id}` : '');
          }
        }
        const key = matchTitle(entry.title);
        if (!searches.has(key)) { requested = true; searches.set(key, search(entry.title)); }
        const res = await searches.get(key);
        const candidates = (res?.results || []).filter(r => Number.isSafeInteger(r.id) && r.id > 0 && ['movie', 'tv'].includes(r.media_type));
        const match = entry.requiresWatchReview || (['tvtime', 'trakt'].includes(entry.source) && !entry.year) ? null : pickTmdbMatch(entry, candidates);
        if (entry.source === 'netflix' && entry.episodeTitle && match?.media_type === 'tv'
            && Number.isSafeInteger(entry.seasonNumber) && entry.seasonNumber >= 0 && getSeason) {
          const seasonKey = `season:${match.id}:${entry.seasonNumber}`;
          if (!searches.has(seasonKey)) { requested = true; searches.set(seasonKey, getSeason(match.id, entry.seasonNumber)); }
          return resolveImportMatch({ ...entry, candidates, reason: 'review' }, `tv:${match.id}`, {
            getSeason: () => searches.get(seasonKey),
          });
        }
        return chooseImportMatch({ ...entry, candidates, reason: candidates.length ? 'review' : 'not_found' },
          match ? `${match.media_type}:${match.id}` : '');
      } catch {
        return { ...entry, status: 'unmatched', candidates: [], reason: 'search_failed' };
      }
    }));

    resolved.push(...settled);
    onProgress?.(resolved.length, entries.length);
    if (resolved.length < entries.length) {
      if (requested) await sleep(RESOLVE_DELAY_MS);
      // Cached episode/title lookups consume no provider quota. Yield for UI
      // responsiveness without imposing a network delay per repeated record.
      else if (resolved.length % 1000 === 0) await sleep(0);
    }
  }

  return resolved;
}

/**
 * Read the history rows the user already holds for the given titles.
 *
 * Scoped to the ids this import resolved to, in chunks — not the user's whole
 * history, which grows without bound and truncates at the row cap. A truncated
 * read makes planHistoryImport think rows are new, and the upsert then
 * overwrites the rating and note already on them.
 *
 * @param {{ userId: string, tmdbIds?: number[] }} args
 * @returns {Promise<{ rows: any[], error: any }>} `error` non-null means the
 *   read was incomplete — callers must not plan against a partial list.
 */
export async function readExistingHistory({ userId, tmdbIds = [] }) {
  if (!userId || !tmdbIds.length) return { rows: [], error: null };

  const rows = [];
  for (const ids of chunk([...new Set(tmdbIds)], ID_CHUNK)) {
    let from = 0;
    for (;;) {
      const { data, error } = await readSafely(supabase
        .from('history')
        .select('tmdb_id, media_type')
        .eq('user_id', userId)
        .in('tmdb_id', ids)
        .range(from, from + READ_PAGE - 1));

      if (error) return { rows: [], error };
      rows.push(...(data || []));
      if (!data || data.length < READ_PAGE) break;
      from += READ_PAGE;
    }
  }
  return { rows, error: null };
}

/**
 * Build the history rows for the matched entries, paired with the index of the
 * result they came from so a preview can mark each one.
 * @param {{ userId: string, resolved?: any[] }} args
 * @returns {{ index: number, row: any }[]}
 */
export function buildImportRows({ userId, resolved = [] }) {
  return resolved.flatMap((r, index) => {
    if (r.status !== 'matched' || r.annotation || leftOutWatchSummary(r)) return [];

    const row = {
      user_id:     userId,
      tmdb_id:     r.tmdbId,
      media_type:  r.mediaType,
      title:       r.tmdbTitle,
      poster_path: r.posterPath ?? null,
      genre_ids:   r.genreIds ?? [],
      watched_at:  watchedAtFor(r),
    };

    // Letterboxd carries ratings and reviews; clamp to history's 1–10 scale.
    // Mobile used to drop both, so the same file lost them on one platform.
    if (r.rating != null) row.rating = Math.min(10, Math.max(1, Math.round(r.rating)));
    if (r.note) row.note = r.note;

    return [{ index, row }];
  });
}

/**
 * Write planned rows. Purely additive: planHistoryImport has already resolved
 * known collisions. Inserts ignore concurrent conflicts on the real constraint;
 * existing edits are never replaced and nothing is deleted. Failed batches are counted, not swallowed — an earlier
 * version discarded the error and reported the rows as imported anyway, which
 * is how a two-week outage went unnoticed. A batch that fails on a passing
 * error is tried again first (importRetry.js); the upsert ignores rows that
 * are already there, so a repeat adds nothing twice.
 */
/**
 * @param {any[]} [rows]
 * @param {{ onProgress?: (done: number, total: number) => void, retry?: import('./importRetry.js').ImportRetry }} [opts]
 * @returns {Promise<{ inserted: number, failed: number, duplicates: number, failures?: import('./importRetry.js').ImportFailureCount[] }>}
 */
export async function writeImportRows(rows = [], { onProgress, retry = createImportRetry() } = {}) {
  let inserted = 0;
  let failed = 0;
  let done = 0;
  /** @type {import('./importRetry.js').ImportFailureCount[]} */
  const failures = [];

  for (const batch of chunk(rows, WRITE_BATCH)) {
    // No error and no rows back is a batch of duplicates here, not a failure.
    const { data, failure } = await runImportWrite(async () => {
      const result = await supabase
        .from('history')
        .upsert(batch, { onConflict: HISTORY_CONFLICT_TARGET, ignoreDuplicates: true })
        .select('id');
      return result.error ? result : { ...result, data: result.data ?? [] };
    }, retry);
    if (failure) { failed += batch.length; noteImportFailure(failures, failure, batch.length); }
    else inserted += data.length;

    done += batch.length;
    onProgress?.(done, rows.length);
  }

  // Anything that writes history has to signal it, or a mounted useHistory
  // keeps serving the pre-import list.
  if (inserted) emit(HISTORY_CHANGED_EVENT);

  return withImportFailures({ inserted, failed, duplicates: rows.length - inserted - failed }, failures);
}

/** Nothing was sent: the importer for these records is switched off.
 * @param {any[]} resolved
 */
function importNotSent(resolved) {
  const failed = resolved.filter(row => row.status === 'matched').length;
  return withImportFailures({ inserted: 0, duplicates: 0, failed }, failed ? [{ ...IMPORT_NOT_SENT, count: failed }] : []);
}

/** Route confirmed annotations separately from watches and list membership.
 * Validate review decisions before either path can write. Results remain
 * explicit when one path fails, so retrying can use each store's source keys.
 * `failures` on the result says why any rows went unsaved (importRetry.js).
 *
 * `inserted` and `duplicates` count entries: every watch, list entry, rating
 * and review saved, which is what the import page's own result line calls
 * them ("2 entries added"). `titles` and `titleDuplicates` count titles, for
 * anything that says "titles added" (the background job's card, through
 * settleBackgroundWrite). A rating or review saved beside a watch or list
 * entry of the same title in this import is not a second title, so it is left
 * out of those two: a Letterboxd ratings.csv is one watch and one rating per
 * film, and two films used to be reported as "4 titles added". A rating whose
 * title has no watch or list entry here (a Trakt or IMDb show rating) still
 * counts once. `annotations` carries the totals for every rating and review.
 * @param {{userId: string, resolved: any[], summaryRows: any[]}} input
 * @param {{onProgress?: (done: number, total: number) => void, retry?: import('./importRetry.js').ImportRetry}} [options]
 *   retry: the allowance for trying a failed batch again, shared by every
 *   writer in this import. Tests inject one; the apps leave it out.
 */
export async function writeImportDocument({ userId, resolved, summaryRows }, { onProgress, retry = createImportRetry() } = {}) {
  resolved = reviewPendingWatchSummaries(resolved);
  const annotations = resolved.filter(row => row.annotation);
  if (!annotations.length) return writeImportSelection({ userId, resolved, summaryRows }, { onProgress, retry });
  if (!getConfig().importAnnotationsEnabled || !getConfig().importEventsEnabled) return importNotSent(resolved);
  const watchesAndLists = resolved.filter(row => !row.annotation);
  if (watchesAndLists.some(needsDuplicateReview)) throw new Error('Duplicate review is required before import');
  const total = resolved.filter(row => row.status === 'matched').length;
  const firstCount = watchesAndLists.filter(row => row.status === 'matched').length;
  const outcome = watchesAndLists.length
    ? await writeImportSelection({ userId, resolved: watchesAndLists, summaryRows }, { onProgress: done => onProgress?.(done, total), retry })
    : { inserted: 0, duplicates: 0, failed: 0 };
  const titleOf = row => `${row.mediaType}:${row.tmdbId}`;
  const titlesWithAnEntry = new Set(watchesAndLists.filter(row => row.status === 'matched').map(titleOf));
  const beside = row => row.status === 'matched' && titlesWithAnEntry.has(titleOf(row));
  const alone = annotations.filter(row => !beside(row));
  const companions = annotations.filter(beside);
  const aloneCount = alone.filter(row => row.status === 'matched').length;
  // Two writes, so the titles counted are exactly the ones saved. Each is keyed, like every import write.
  const savedAlone = await writeImportedAnnotations({ userId, resolved: alone, onProgress: done => onProgress?.(firstCount + done, total), retry });
  const savedBeside = companions.length
    ? await writeImportedAnnotations({ userId, resolved: companions, onProgress: done => onProgress?.(firstCount + aloneCount + done, total), retry })
    : { inserted: 0, duplicates: 0, failed: 0 };
  const failures = mergeImportFailures(savedAlone.failures, savedBeside.failures);
  const saved = withImportFailures({ inserted: savedAlone.inserted + savedBeside.inserted, duplicates: savedAlone.duplicates + savedBeside.duplicates,
    failed: savedAlone.failed + savedBeside.failed }, failures);
  return withImportFailures({ ...outcome, inserted: outcome.inserted + saved.inserted, duplicates: outcome.duplicates + saved.duplicates,
    failed: outcome.failed + saved.failed, annotations: saved,
    titles: outcome.inserted + savedAlone.inserted, titleDuplicates: outcome.duplicates + savedAlone.duplicates,
  }, mergeImportFailures(outcome.failures, failures));
}

/** Import confirmed events atomically with their title summaries, or use the
 * existing summary path while the additive schema is not deployed.
 * @param {{ userId: string, resolved: any[], summaryRows: any[] }} input
 * @param {{ onProgress?: (done: number, total: number) => void, retry?: import('./importRetry.js').ImportRetry }} [opts]
 */
export async function writeImportSelection({ userId, resolved, summaryRows }, { onProgress, retry = createImportRetry() } = {}) {
  resolved = reviewPendingWatchSummaries(resolved);
  // Annotation storage is a separate path. Fail closed even on legacy builds.
  if (resolved.some(row => row.annotation)) return importNotSent(resolved);
  // A preview can outlive a flag change. Never route event-only formats through
  // the legacy title-summary writer, which would discard episode identity.
  // IMDb is not one: its parser never emits an episode, and a rated movie is a
  // whole-title summary (watched, date unknown, with its rating), the same
  // shape Letterboxd and Netflix already write here. Its list and annotation
  // rows cannot reach this point with the event importer off.
  if (!getConfig().importEventsEnabled && resolved.some(row => ['trakt', 'tvtime'].includes(row.source) ||
    (row.source === 'imdb' && (row.annotation || row.destination || row.episodeNumber != null || row.seasonNumber != null)))) {
    return importNotSent(resolved);
  }
  if (resolved.some(row => row.source === 'tvtime') && !getConfig().tvTimeImportEnabled) return importNotSent(resolved);
  const listRows = resolved.filter(row => row.destination);
  if (listRows.length) {
    // Keep membership and watches separate even when they share a title.
    // Archive callers receive per-list outcomes so allowance/selection skips
    // cannot disappear into the overall imported count.
    const watches = resolved.filter(row => !row.destination);
    const groups = new Map();
    for (const row of listRows) {
      const key = JSON.stringify([row.source, row.destination.kind, row.destination.key]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    if (!watches.length && groups.size === 1) return writeImportedList({ userId, resolved, onProgress, retry });
    if (!getConfig().importEventsEnabled) return importNotSent(resolved);
    // Validate every watch before making any membership writes.
    if (watches.some(needsDuplicateReview)) throw new Error('Duplicate review is required before import');
    const total = resolved.filter(row => row.status === 'matched').length;
    let done = 0;
    const result = { inserted: 0, duplicates: 0, failed: 0, lists: [] };
    /** @type {import('./importRetry.js').ImportFailureCount[]} */
    let failures = [];
    const accumulate = outcome => {
      result.inserted += outcome.inserted;
      result.duplicates += outcome.duplicates;
      result.failed += outcome.failed;
      failures = mergeImportFailures(failures, outcome.failures);
    };
    if (watches.length) {
      accumulate(await writeImportSelection({ userId, resolved: watches, summaryRows: [] }, {
        onProgress: count => onProgress?.(done + count, total), retry,
      }));
      done += watches.filter(row => row.status === 'matched').length;
    }
    for (const rows of groups.values()) {
      const outcome = await writeImportedList({ userId, resolved: rows, onProgress: count => onProgress?.(done + count, total), retry });
      accumulate(outcome);
      result.lists.push({ destination: rows[0].destination, ...outcome });
      done += rows.filter(row => row.status === 'matched').length;
      onProgress?.(done, total);
    }
    return withImportFailures(result, failures);
  }
  if (!getConfig().importEventsEnabled) return writeImportRows(summaryRows, { onProgress, retry });
  if (resolved.some(needsDuplicateReview)) throw new Error('Duplicate review is required before import');
  const rows = buildImportRows({ userId, resolved });
  const summaries = new Map(planHistoryImport({ rows: rows.filter(({ index }) => resolved[index].episodeNumber == null).map(({ row }) => row) }).rows
    .map(row => [`${row.tmdb_id}:${row.media_type}`, row]));
  let records;
  try {
    records = rows.map(({ index, row }) => ({ event: buildWatchEvent(resolved[index], userId),
      // Episode metadata cannot supply a whole-series date, rating or review.
      summary: resolved[index].episodeNumber != null ? row : summaries.get(`${row.tmdb_id}:${row.media_type}`) }));
  } catch {
    return withImportFailures({ inserted: 0, failed: rows.length, duplicates: 0 }, rows.length ? [{ ...IMPORT_NOT_SENT, count: rows.length }] : []);
  }
  let inserted = 0;
  let failed = 0;
  let done = 0;
  let duplicates = 0;
  /** @type {import('./importRetry.js').ImportFailureCount[]} */
  const failures = [];
  for (const batch of chunk(records, WRITE_BATCH)) {
    // The function skips any source_key it already holds, so a batch tried
    // again after a passing failure cannot save a watch twice (importRetry.js).
    const { data, failure } = await runImportWrite(() => importRpc('import_watch_events', { p_records: batch }, userId), retry);
    if (failure) { failed += batch.length; noteImportFailure(failures, failure, batch.length); }
    else { inserted += data.inserted; duplicates += data.duplicates; }
    done += batch.length;
    onProgress?.(done, records.length);
  }
  if (inserted) emit(HISTORY_CHANGED_EVENT);
  return withImportFailures({ inserted, failed, duplicates }, failures);
}

/** Read potential collisions before confirmation, including every search candidate
 * so changing a match in the preview cannot bypass duplicate review.
 * @param {{ userId: string, resolved: any[] }} args
 */
export async function reviewImportDuplicates({ userId, resolved }) {
  if (!getConfig().importEventsEnabled || resolved.every(row => row.destination)) return { resolved, error: null };
  const annotations = resolved.filter(entry => entry.annotation);
  if (annotations.length && !getConfig().importAnnotationsEnabled) return { resolved: [], error: new Error('Annotation imports are unavailable') };
  const annotationRows = [];
  const annotationIds = [...new Set(annotations.flatMap(entry => (entry.candidates || []).map(candidate => candidate.id)))];
  for (const part of chunk(annotationIds, ID_CHUNK)) {
    for (let from = 0; ; from += READ_PAGE) {
      const { data, error } = await readSafely(supabase.from('imported_annotations')
        .select('source_key,tmdb_id,media_type').eq('user_id', userId)
        .in('tmdb_id', part).order('id').range(from, from + READ_PAGE - 1));
      if (error) return { resolved: [], error };
      for (const row of data || []) annotationRows.push(row);
      if (!data || data.length < READ_PAGE) break;
    }
  }
  const ids = [...new Set(resolved.filter(entry => !entry.annotation && !entry.destination).flatMap(entry => (entry.candidates || []).map(candidate => candidate.id)))];
  const events = [];
  for (const part of chunk(ids, ID_CHUNK)) {
    for (let from = 0; ; from += READ_PAGE) {
      const { data, error } = await readSafely(supabase.from('watch_events')
        .select('source_key,source,tmdb_id,media_type,season_number,episode_number,watched_on')
        .eq('user_id', userId).in('tmdb_id', part).order('id').range(from, from + READ_PAGE - 1));
      if (error) return { resolved: [], error };
      events.push(...(data || []));
      if (!data || data.length < READ_PAGE) break;
    }
  }
  const annotationsByTitle = new Map();
  for (const row of annotationRows) {
    const key = `${row.media_type}:${row.tmdb_id}`;
    if (!annotationsByTitle.has(key)) annotationsByTitle.set(key, []);
    annotationsByTitle.get(key).push(row);
  }
  const byTitle = new Map();
  for (const event of events) {
    const key = `${event.media_type}:${event.tmdb_id}`;
    if (!byTitle.has(key)) byTitle.set(key, []);
    byTitle.get(key).push(event);
  }
  return { error: null, resolved: resolved.map(entry => {
    const knownEvents = (entry.candidates || []).flatMap(candidate => byTitle.get(`${candidate.media_type}:${candidate.id}`) || []);
    const knownAnnotations = entry.annotation ? (entry.candidates || []).flatMap(candidate =>
      annotationsByTitle.get(`${candidate.media_type}:${candidate.id}`) || []) : [];
    return chooseImportMatch({ ...entry, knownEvents, knownAnnotations }, entry.status === 'matched' ? `${entry.mediaType}:${entry.tmdbId}` : '');
  }) };
}
