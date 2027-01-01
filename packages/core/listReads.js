import { supabase } from './supabase.js';
import { getOrCreateMyListId } from './userMedia.js';

/** Read every owned list item, including imports larger than PostgREST's cap.
 * Never return a successful partial collection when a later page fails.
 * @param {{ userId:string, listId:string, custom?:boolean }} input
 */
export async function readListItems({ userId, listId, custom = false }) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from(custom ? 'user_custom_list_items' : 'list_items')
      .select('*').eq('user_id',userId).eq('list_id',listId).order('id').range(offset,offset + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

/**
 * The watchlist: its id and every title on it.
 *
 * Finding the list and reading its titles are two requests, and the second
 * needs the first one's answer (the list's id), so a load was two round trips
 * in a row. When the caller already knows the id (its last load, or the copy
 * kept on the device) the titles are asked for at the same moment as the
 * list, and that answer is used only if the list turns out to be the one
 * guessed. A wrong or stale guess costs nothing: its rows are thrown away and
 * the titles are read again for the right list. If the early read fails, the
 * ordinary read runs and is the one that reports the failure.
 *
 * @param {{
 *   userId: string,
 *   knownListId?: string | null,
 *   onListId?: (listId: string | null) => void,
 * }} input  `onListId` hears the id as soon as it is known, before the titles.
 * @returns {Promise<{ listId: string | null, items: any[] }>} `listId` is null
 *   when the list could not be found or created. Throws when the titles
 *   cannot be read.
 */
export async function readMyList({ userId, knownListId = null, onListId }) {
  const early = knownListId ? readListItems({ userId, listId: knownListId }).catch(() => null) : null;
  const listId = await getOrCreateMyListId({ userId });
  onListId?.(listId);
  if (!listId) return { listId: null, items: [] };
  const items = (early && knownListId === listId ? await early : null) ?? await readListItems({ userId, listId });
  return { listId, items };
}
