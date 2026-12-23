import { useEffect, useMemo, useState } from 'react';
import { loadCatalogPicks } from './mediaLibrary.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';
import {
  catalogPickSeeds, catalogPicksRequestKey, catalogPicksStorageKey, parseCatalogPicksKeep, serialiseCatalogPicksKeep,
} from './catalogPicks.js';

const NONE = Object.freeze([]);

/**
 * The day's books, games and anime picks for For You and Home: one call to
 * catalog-search's `picks` mode per device per day (and again only when the
 * person's taste changed the question), kept in the app's storage like the
 * day's recommendation shelves. A failed or refused call is not kept, so the
 * next visit asks again; until then For You deals movies and TV alone.
 *
 * @param {{
 *   userId: string | null | undefined,
 *   mediaRows: any[],
 *   history: any[],
 *   ready: boolean,
 *   today: string,
 *   storage: { getItem: (key: string) => string | null | Promise<string | null>, setItem: (key: string, value: string) => unknown },
 * }} args `ready`: the library and history have loaded. `storage` must be stable.
 * @returns {{ picks: any[], loading: boolean }}
 */
export function useCatalogPicks({ userId, mediaRows, history, ready, today, storage }) {
  const active = MEDIA_CATALOG_ENABLED && Boolean(userId) && ready;
  const request = useMemo(() => (active ? catalogPickSeeds({ mediaRows, history }) : null), [active, mediaRows, history]);
  const requestKey = request ? catalogPicksRequestKey(request) : '';
  const slot = `${userId}|${today}|${requestKey}`;
  const [answer, setAnswer] = useState(/** @type {{ slot: string, picks: any[] } | null} */ (null));

  useEffect(() => {
    if (!active || !request || !userId) return undefined;
    let live = true;
    const key = catalogPicksStorageKey(userId);
    Promise.resolve().then(() => storage.getItem(key)).catch(() => null).then(async (raw) => {
      const kept = parseCatalogPicksKeep(raw, { day: today, request: requestKey });
      if (kept) {
        if (live) setAnswer({ slot, picks: kept });
        return;
      }
      const result = await loadCatalogPicks(request);
      if (!live) return;
      setAnswer({ slot, picks: result.picks });
      // Kept only when it is a real answer, so a failure is asked again next time.
      if (!result.error && !result.rateLimited && result.picks.length) {
        Promise.resolve().then(() => storage.setItem(key, serialiseCatalogPicksKeep({ day: today, request: requestKey, picks: result.picks }))).catch(() => {});
      }
    });
    return () => { live = false; };
    // request is captured through requestKey; storage is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, slot]);

  if (!active) return { picks: NONE, loading: false };
  const current = answer?.slot === slot;
  return { picks: current ? answer.picks : NONE, loading: !current };
}
