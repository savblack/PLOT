import { emit, LISTS_CHANGED_EVENT } from './events.js';
import { getConfig } from './config.js';
import { importRpc } from './importRpc.js';
import { importEventIdentity } from './importEvents.js';
import { createImportRetry, runImportWrite, noteImportFailure, withImportFailures, IMPORT_NOT_SENT } from './importRetry.js';

/** List membership is deliberately separate from watch events and history.
 * A batch that fails on a passing error is tried again (importRetry.js).
 * @param {{ userId: string, resolved: any[], onProgress?: (done:number,total:number)=>void, retry?: import('./importRetry.js').ImportRetry }} args
 * @returns {Promise<{ inserted: number, duplicates: number, failed: number, notImported: string, failures?: import('./importRetry.js').ImportFailureCount[] }>}
 */
export async function writeImportedList({ userId, resolved, onProgress, retry = createImportRetry() }) {
  const destination = resolved[0]?.destination;
  const matched = resolved.filter(row => row.status === 'matched');
  const unavailable = reason => withImportFailures({ inserted: 0, duplicates: 0, failed: matched.length, notImported: reason },
    matched.length ? [{ ...IMPORT_NOT_SENT, count: matched.length }] : []);
  if (!getConfig().importEventsEnabled) return unavailable('not_available');
  if (!userId || !destination || resolved.some(row => row.destination?.key !== destination.key)) return unavailable('invalid_list');
  if (resolved[0].listSelected === false) return { inserted: 0, duplicates: 0, failed: 0, notImported: 'not_selected' };
  let inserted = 0, duplicates = 0, failed = 0;
  /** @type {import('./importRetry.js').ImportFailureCount[]} */
  const failures = [];
  for (let offset = 0; offset < matched.length; offset += 50) {
    const batch = matched.slice(offset, offset + 50);
    let records;
    try {
      if (batch.some(row => !Number.isSafeInteger(row.tmdbId) || row.tmdbId <= 0 || !['movie','tv'].includes(row.mediaType) || !row.tmdbTitle)) throw new Error('A confirmed title is required');
      records = batch.map(row => ({ source_key: importEventIdentity(row), note: row.listNote || null, source_rating: row.rating ?? null, source_rated_at: row.ratedAt || null, source_metadata: row.sourceMetadata || null,
        // release_date and genre_ids ride along so a watchlist row is saved like
        // one saved in the app (import_saved_list reads them when present).
        summary: { tmdb_id: row.tmdbId, media_type: row.mediaType, title: row.tmdbTitle, poster_path: row.posterPath || null,
          release_date: /^\d{4}-\d{2}-\d{2}$/.test(row.releaseDate || '') ? row.releaseDate : null,
          genre_ids: Array.isArray(row.genreIds) ? row.genreIds.filter(id => Number.isInteger(id) && id > 0) : [] } }));
    } catch { records = null; }
    if (!records) { failed += batch.length; noteImportFailure(failures, IMPORT_NOT_SENT, batch.length); }
    else {
      const { data, failure } = await runImportWrite(() => importRpc('import_saved_list', { p_list: destination, p_records: records }, userId), retry);
      if (failure) { failed += batch.length; noteImportFailure(failures, failure, batch.length); }
      // The server's own answer (the free list allowance, a list deleted in
      // Plot), not an error: notImported is the reason, and nothing is retried.
      else if (data.not_imported) return withImportFailures({ inserted, duplicates, failed: matched.length - inserted - duplicates, notImported: data.not_imported }, failures);
      else { inserted += data.inserted; duplicates += data.duplicates; }
    }
    onProgress?.(Math.min(offset + batch.length,matched.length),matched.length);
  }
  if (inserted) emit(LISTS_CHANGED_EVENT);
  return withImportFailures({ inserted, duplicates, failed, notImported: '' }, failures);
}
