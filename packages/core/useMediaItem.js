import { useCallback, useEffect, useState } from 'react';
import {
  loadAlsoAs, loadCatalogItem, loadLibraryRow, removeMediaItem, saveMediaItem, saveMediaItemNote, updateMediaItem,
} from './mediaLibrary.js';
import { PROGRESS_UNITS } from './mediaCatalog.js';
import { descriptionText } from './mediaItemPage.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';

const NO_LINKS = Object.freeze([]);

/**
 * Everything a book's, audiobook's or game's own page needs: the catalog item,
 * the signed-in person's library row for it (null when not saved), its "Also
 * as" links, and the four things a person can do there. Off (and idle) while
 * MEDIA_CATALOG_ENABLED is false or there is no id.
 *
 * Each action waits for the write, then changes the row held here, so the page
 * never shows a change the server refused. `saving` names the action under
 * way; `failed` is true after one fails, until the next one starts. Failures
 * and successes are reported by mediaLibrary.js, not here.
 *
 * @param {string|null|undefined} itemId The catalog item's id.
 * @param {{ signedIn?: boolean, source?: string }} [options]
 */
export function useMediaItem(itemId, { signedIn = false, source = 'item_page' } = {}) {
  const active = MEDIA_CATALOG_ENABLED && Boolean(itemId);
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState(null);
  const [links, setLinks] = useState(null);
  const [saving, setSaving] = useState(null);
  const [failed, setFailed] = useState(false);
  const key = `${itemId}:${signedIn}:${attempt}`;

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    Promise.all([loadCatalogItem(itemId), signedIn ? loadLibraryRow(itemId) : { row: null, error: null }])
      .then(([catalog, library]) => {
        if (!live) return;
        // The description is handed on as plain words (descriptionText), so neither app draws Markdown marks.
        const item = catalog.item?.description ? { ...catalog.item, description: descriptionText(catalog.item.description) } : catalog.item;
        setAnswer({ key, item, detailsPending: catalog.detailsPending, error: catalog.error, row: library.row });
        // A book has its movies, shows, games and audiobook worked out; an audiobook,
        // its book and what that has; a game, what it is based on and what was made from it;
        // a manga, its anime; an anime, its manga.
        if (['book', 'audiobook', 'game', 'anime', 'manga'].includes(item?.kind)) {
          loadAlsoAs({ kind: item.kind, id: itemId }).then((also) => { if (live) setLinks({ key, links: also.links }); });
        }
      });
    return () => { live = false; };
  }, [active, itemId, signedIn, key]);

  const current = active && answer?.key === key ? answer : null;
  const item = current?.item ?? null;
  const row = current?.row ?? null;

  const run = useCallback(async (name, write, next) => {
    setSaving(name);
    setFailed(false);
    const { ok } = await write();
    if (ok) setAnswer((held) => (held?.key === key ? { ...held, row: next(held.row) } : held));
    else setFailed(true);
    setSaving(null);
    return ok;
  }, [key]);

  /** Save it with a status, or change the status of one already saved. */
  const setStatus = useCallback(async (status) => {
    if (!item) return false;
    const ok = await run('status', () => saveMediaItem(item, status, { source }), (held) => (
      held ? { ...held, status } : null
    ));
    // A first save has no row to change in place: read the one just created.
    if (ok && !row) {
      const { row: created } = await loadLibraryRow(item.id);
      setAnswer((held) => (held?.key === key ? { ...held, row: created ?? { id: null, media_item_id: item.id, status, progress_value: null, progress_unit: PROGRESS_UNITS[item.kind] ?? null, rating: null, note: null } } : held));
    }
    return ok;
  }, [item, row, run, source, key]);

  const setProgress = useCallback((progressValue) => (row?.id
    ? run('progress', () => updateMediaItem(row, { progressValue }, { source }), (held) => ({ ...held, progress_value: progressValue }))
    : Promise.resolve(false)), [row, run, source]);

  const setRating = useCallback((rating) => (row?.id
    ? run('rating', () => updateMediaItem(row, { rating }, { source }), (held) => ({ ...held, rating }))
    : Promise.resolve(false)), [row, run, source]);

  /**
   * The item's private note (media_library.note, readable only by its owner).
   * Null or blank clears it. Works before the item is saved: the note then
   * saves it as 'planned' (saveMediaItemNote), and the new row is read back.
   */
  const setNote = useCallback(async (note) => {
    const text = typeof note === 'string' && note.trim() ? note : null;
    if (row?.id) return run('note', () => updateMediaItem(row, { note }, { source }), (held) => ({ ...held, note: text }));
    if (!item || !signedIn) return false;
    let created = false;
    const ok = await run('note', async () => {
      const answer = await saveMediaItemNote(item, note, { source });
      created = answer.created;
      return answer;
    }, (held) => held);
    if (ok && created) {
      const { row: saved } = await loadLibraryRow(item.id);
      setAnswer((held) => (held?.key === key ? { ...held, row: saved ?? { id: null, media_item_id: item.id, status: 'planned', progress_value: null, progress_unit: PROGRESS_UNITS[item.kind] ?? null, rating: null, note: text } } : held));
    } else if (ok && text) {
      // Another device had already saved it: read the row this page did not hold.
      const { row: saved } = await loadLibraryRow(item.id);
      if (saved) setAnswer((held) => (held?.key === key ? { ...held, row: saved } : held));
    }
    return ok;
  }, [item, row, run, source, key, signedIn]);

  const remove = useCallback(() => (row?.id
    ? run('remove', () => removeMediaItem(row.id, { source }), () => null)
    : Promise.resolve(false)), [row, run, source]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    active,
    loading: active && !current,
    item,
    row,
    error: current?.error ?? null,
    detailsPending: Boolean(current?.detailsPending),
    links: links?.key === key ? links.links : NO_LINKS,
    saving,
    failed,
    setStatus, setProgress, setRating, setNote, remove, reload,
  };
}
