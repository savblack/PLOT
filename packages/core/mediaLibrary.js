/**
 * Books, audiobooks and games in a person's library (stage D/E). Searching the
 * catalog, saving an item with a status, and reading the library back.
 *
 * Movies and TV do not go through here: they keep their own tables keyed on
 * tmdb_id. Shapes and status words are in mediaCatalog.js.
 *
 * A save sends only the fields it is allowed to change: never the row's id or
 * owner. The row is created if missing; if it already exists, the allowed
 * fields are updated instead (a duplicate is "already saved", not a failure).
 */
import { supabase } from './supabase.js';
import { getConfig } from './config.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';
import { MEDIA_STATUSES, PROGRESS_UNITS } from './mediaCatalog.js';
import { reportActionFailure, reportLoadFailure, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';

/** The search function refuses shorter terms. */
export const MIN_CATALOG_TERM = 2;

/**
 * @typedef {import('./mediaCatalog.js').MediaItem & { id: string|null }} CatalogResult
 * @typedef {Object} LibraryRow
 * @property {string} id
 * @property {string} media_item_id
 * @property {string} status
 * @property {number|null} progress_value
 * @property {string|null} progress_unit
 * @property {number|null} rating
 * @property {string|null} note
 * @property {any} media_items The joined catalog row.
 */

/**
 * Search books and games. Never throws: a failed search is an empty list plus
 * the names of the sources that failed, so the screen can say so and still
 * show whatever else came back.
 * @param {string} term
 * @param {{ kinds?: Array<'book'|'game'> }} [options]
 * @returns {Promise<{ results: CatalogResult[], failed: string[] }>}
 */
export async function searchCatalog(term, { kinds } = {}) {
  const q = String(term ?? '').trim();
  if (!MEDIA_CATALOG_ENABLED || q.length < MIN_CATALOG_TERM) return { results: [], failed: [] };
  try {
    const { data, error } = await supabase.functions.invoke('catalog-search', {
      body: { q, ...(kinds ? { kinds } : {}) },
    });
    if (error || !data) return { results: [], failed: kinds ?? ['book', 'game'] };
    return {
      results: Array.isArray(data.results) ? data.results : [],
      failed: Array.isArray(data.failed) ? data.failed : [],
    };
  } catch {
    return { results: [], failed: kinds ?? ['book', 'game'] };
  }
}

/**
 * Save an item to the library, or change its status if it is already there.
 * Reports `onMediaItemSave` only for a genuinely new save, and an
 * `action_failed` event when the write fails.
 *
 * @param {CatalogResult} item A search result that has a catalog `id`.
 * @param {string} [status] One of MEDIA_STATUSES. Defaults to 'planned'.
 * @param {{ source?: string }} [options]
 * @returns {Promise<{ ok: boolean, created: boolean, error: any }>}
 */
export async function saveMediaItem(item, status = 'planned', { source = 'search' } = {}) {
  if (!item?.id || !MEDIA_STATUSES.includes(status)) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, null, { kind: 'client_state', source });
    return { ok: false, created: false, error: new Error('invalid_item') };
  }
  const now = new Date().toISOString();
  const fields = {
    status,
    progress_unit: PROGRESS_UNITS[item.kind] ?? null,
    ...(status === 'in_progress' ? { started_at: now } : {}),
    ...(status === 'finished' ? { finished_at: now } : {}),
  };

  const { error: insertError } = await supabase
    .from('media_library')
    .insert({ media_item_id: item.id, ...fields });

  if (!insertError) {
    try { getConfig().onMediaItemSave?.({ kind: item.kind, status, source }); } catch { /* analytics is best-effort */ }
    return { ok: true, created: true, error: null };
  }
  if (insertError.code !== '23505') {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, insertError, { source });
    return { ok: false, created: false, error: insertError };
  }

  // Already in the library: update only the allowed fields.
  const { data, error: updateError } = await supabase
    .from('media_library')
    .update({ ...fields, updated_at: now })
    .eq('media_item_id', item.id)
    .select('id')
    .maybeSingle();
  if (updateError || !data) {
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, updateError, { source });
    return { ok: false, created: false, error: updateError };
  }
  return { ok: true, created: false, error: null };
}

/**
 * The signed-in person's library, newest first, each row with its catalog item.
 * @returns {Promise<{ rows: LibraryRow[], error: any }>}
 */
export async function loadMediaLibrary() {
  const { data, error } = await supabase
    .from('media_library')
    .select('id, media_item_id, status, progress_value, progress_unit, rating, note, media_items(*)')
    .order('updated_at', { ascending: false });
  if (error) {
    reportLoadFailure(FAILED_LOADS.MEDIA_LIBRARY, error);
    return { rows: [], error };
  }
  return { rows: data || [], error: null };
}
