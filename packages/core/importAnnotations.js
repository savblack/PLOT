import { getConfig } from './config.js';
import { importRpc } from './importRpc.js';
import { importEventIdentity } from './importEvents.js';
import { createImportRetry, runImportWrite, noteImportFailure, withImportFailures, IMPORT_NOT_SENT } from './importRetry.js';

/** Preserve annotations without changing history, notes or list membership.
 * A batch that fails on a passing error is tried again (importRetry.js).
 * @param {{userId: string, resolved: any[], onProgress?: (done: number, total: number)=>void, retry?: import('./importRetry.js').ImportRetry}} input
 * @returns {Promise<{ inserted: number, duplicates: number, failed: number, failures?: import('./importRetry.js').ImportFailureCount[] }>}
 */
export async function writeImportedAnnotations({ userId, resolved, onProgress, retry = createImportRetry() }) {
  const matched = resolved.filter(row => row.status === 'matched');
  const notSent = () => withImportFailures({ inserted: 0, duplicates: 0, failed: matched.length }, matched.length ? [{ ...IMPORT_NOT_SENT, count: matched.length }] : []);
  if (!userId || !getConfig().importAnnotationsEnabled) return notSent();
  let records;
  try {
    records = matched.map(row => {
      if (!row.annotation || !['rating','review'].includes(row.annotation.kind) || !Number.isSafeInteger(row.tmdbId) || row.tmdbId <= 0 || !['movie','tv'].includes(row.mediaType)) throw new Error('A confirmed annotation is required');
      return { source: row.source, source_key: importEventIdentity(row), tmdb_id: row.tmdbId, media_type: row.mediaType,
        annotation_scope: row.annotationScope, season_number: row.seasonNumber ?? null, episode_number: row.episodeNumber ?? null,
        annotation: row.annotation, external_ids: row.externalIds || {} };
    });
  } catch { return notSent(); }
  let inserted = 0, duplicates = 0, failed = 0;
  /** @type {import('./importRetry.js').ImportFailureCount[]} */
  const failures = [];
  for (let offset = 0; offset < records.length; offset += 50) {
    const batch = records.slice(offset, offset + 50);
    const { data, failure } = await runImportWrite(() => importRpc('import_saved_annotations', { p_records: batch }, userId), retry);
    if (failure) { failed += batch.length; noteImportFailure(failures, failure, batch.length); }
    else { inserted += data.inserted; duplicates += data.duplicates; }
    onProgress?.(Math.min(offset + batch.length, records.length), records.length);
  }
  return withImportFailures({ inserted, duplicates, failed }, failures);
}
