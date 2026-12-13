import { useCallback, useEffect, useRef, useState } from 'react';
import { saveMediaItem, searchCatalog, MIN_CATALOG_TERM } from './mediaLibrary.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';

const DEBOUNCE_MS = 350; // slower than title search: each call reaches two outside services
const NO_RESULTS = Object.freeze([]);
const NO_FAILED = Object.freeze([]);

/**
 * Books and games for a search term, from the catalog-search function. Off
 * (and idle) while MEDIA_CATALOG_ENABLED is false, signed out, or the term is
 * too short. Debounced; a slow answer to an old term never replaces a newer one.
 *
 * @param {string} term Already trimmed and scope-stripped (useUnifiedSearch's `term`).
 * @param {{ enabled?: boolean, signedIn?: boolean }} [options]
 * @returns {{ results: import('./mediaLibrary.js').CatalogResult[], failed: string[], loading: boolean, active: boolean }}
 */
export function useCatalogSearch(term, { enabled = true, signedIn = false } = {}) {
  const active = MEDIA_CATALOG_ENABLED && enabled && signedIn && String(term ?? '').length >= MIN_CATALOG_TERM;
  const [answer, setAnswer] = useState(null);
  const requestRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestRef.current;
    if (!active) return undefined;
    const timer = setTimeout(async () => {
      const { results, failed } = await searchCatalog(term);
      if (requestId !== requestRef.current) return;
      setAnswer({ term, results, failed });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [active, term]);

  if (!active) return { results: NO_RESULTS, failed: NO_FAILED, loading: false, active: false };
  const current = answer && answer.term === term;
  return {
    results: answer?.results ?? NO_RESULTS, // the previous list stays up while a newer term loads
    failed: current ? answer.failed : NO_FAILED,
    loading: !current,
    active: true,
  };
}

/**
 * Saving straight from a search result, for the list both apps draw. Each
 * result's button goes 'saving', then 'saved' or 'failed'; absent means it has
 * not been saved from here. A save is "Want to read" (planned), and
 * saveMediaItem reports it once (media_item_saved, source "search").
 * @returns {{ saveState: Record<string, 'saving'|'saved'|'failed'>, save: (item: import('./mediaLibrary.js').CatalogResult) => Promise<boolean> }}
 */
export function useCatalogSaves() {
  const [saveState, setSaveState] = useState({});
  const save = useCallback(async (item) => {
    if (!item?.id) return false;
    setSaveState((held) => ({ ...held, [item.id]: 'saving' }));
    const { ok } = await saveMediaItem(item, 'planned', { source: 'search' });
    setSaveState((held) => ({ ...held, [item.id]: ok ? 'saved' : 'failed' }));
    return ok;
  }, []);
  return { saveState, save };
}
