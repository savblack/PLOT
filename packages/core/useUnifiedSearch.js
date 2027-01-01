import { useEffect, useMemo, useRef, useState } from 'react';
import { tmdb } from './tmdb.js';
import { supabase } from './supabase.js';
import { classifySearchResults, demotePlaceholderTitles, matchLibrary, mergeSearchResults, parseSearchScope, weaveCatalogResults, PLACE_MATCH_LIMIT } from './search.js';
import { useCatalogSearch } from './useCatalogSearch.js';
import { collectionSearchHits } from './collections.js';
import { PUBLIC_PROFILES_ENABLED, TALENT_PAGES_ENABLED } from './features.js';

// 200 rather than the old page's 350: the palette is read while typing, and
// the stale-response guard below makes a quicker tick safe.
const DEBOUNCE_MS = 200;
/** One shared empty list, so an idle hook returns the same reference every
 *  render and callers can compare `items` by identity. */
const NO_ITEMS = Object.freeze([]);
/** search_users refuses anything shorter, and one letter matches everyone. */
const MIN_TERM_LENGTH = 2;

/**
 * One query, every kind of result: titles and franchises from TMDB, people
 * from TMDB, friends from search_users. Debounced, cancels stale responses,
 * and honours the "@" / "/" scope prefixes (see parseSearchScope).
 *
 * Rendering stays per app; this owns fetching and merging so web and mobile
 * agree on what a search returns.
 *
 * With `place` set to anything but "everywhere" the search is local: only
 * `placeRows` (see placeSearchRows) are matched, nothing is fetched, and the
 * "@" / "/" prefixes mean nothing, so the query is searched as typed.
 *
 * @param {string} query Raw, as typed.
 * @param {{ enabled?: boolean, signedIn?: boolean, library?: import('./search.js').LibraryRow[], place?: import('./search.js').SearchPlace, placeRows?: import('./search.js').LibraryRow[], onSearched?: (info: { scope: string, term: string, resultCount: number }) => void }} [options]
 *   `signedIn` gates the friends request (the RPC returns nothing to a
 *   signed-out caller for private profiles, and the network round trip is
 *   wasted). `library` is the viewer's own titles (watching, watchlist,
 *   history, in that priority order); matches lead the list instantly and
 *   the same title is not repeated from TMDB. `onSearched` fires once per
 *   executed search, for analytics; for a place search `scope` is the place.
 * @returns {{ items: import('./search.js').UnifiedSearchItem[], loading: boolean, catalogLoading: boolean, scope: import('./search.js').SearchScope, term: string, searched: boolean, emptyMode: 'none'|'generic'|'title-guidance' }}
 */
export function useUnifiedSearch(query, { enabled = true, signedIn = false, library = NO_ITEMS, place = 'everywhere', placeRows = NO_ITEMS, onSearched } = {}) {
  const local = place !== 'everywhere';
  const parsed = parseSearchScope(query);
  const scope = local ? 'all' : parsed.scope;
  const term = local ? String(query ?? '').trim() : parsed.term;
  // The last completed search, tagged with what it answered so a stale result
  // never renders against a newer query.
  const [result, setResult] = useState(null);
  const requestRef = useRef(0);
  const onSearchedRef = useRef(onSearched);
  useEffect(() => { onSearchedRef.current = onSearched; }, [onSearched]);

  const idle = !enabled || term.length < MIN_TERM_LENGTH;

  // Local, so no debounce: these rows are on screen before TMDB is asked.
  const own = useMemo(
    () => {
      if (idle || scope !== 'all') return NO_ITEMS;
      return local ? matchLibrary(term, placeRows, { limit: PLACE_MATCH_LIMIT }) : matchLibrary(term, library);
    },
    [idle, scope, term, library, local, placeRows],
  );
  const ownKeys = useMemo(
    () => own.map(item => `${item.data.media_type || 'movie'}-${item.data.tmdb_id}`),
    [own],
  );
  // Read inside the debounced callback, so a library refresh mid-flight does
  // not restart the search.
  const ownKeysRef = useRef(ownKeys);
  useEffect(() => { ownKeysRef.current = ownKeys; }, [ownKeys]);

  useEffect(() => {
    const requestId = ++requestRef.current;
    if (idle) return undefined;

    if (local) {
      // Nothing to fetch. The debounce only keeps analytics to one event per
      // settled query, the same as a remote search.
      const timer = setTimeout(() => {
        onSearchedRef.current?.({ scope: place, term, resultCount: ownKeysRef.current.length });
      }, DEBOUNCE_MS);
      return () => clearTimeout(timer);
    }

    const timer = setTimeout(async () => {
      const wantTitles = scope === 'all';
      // People open a talent page and accounts open a public profile. While
      // either is hidden (features.js) its results are not fetched or listed.
      const wantPeople = TALENT_PAGES_ENABLED && (scope === 'all' || scope === 'people');
      const wantFriends = PUBLIC_PROFILES_ENABLED && (scope === 'all' || scope === 'friends') && signedIn;

      const safe = (promise) => promise.catch(() => null);
      const [titleData, collectionData, peopleData, friendData] = await Promise.all([
        wantTitles ? safe(tmdb.searchTitles(term)) : null,
        wantTitles ? safe(tmdb.searchCollections(term)) : null,
        wantPeople ? safe(tmdb.searchPeople(term)) : null,
        wantFriends ? safe(supabase.rpc('search_users', { p_query: term }).then(r => r.data)) : null,
      ]);

      if (requestId !== requestRef.current) return;

      const { filtered, emptyMode } = classifySearchResults(titleData?.results || []);
      const items = mergeSearchResults({
        collections: collectionSearchHits(collectionData),
        titles: demotePlaceholderTitles(filtered),
        people: peopleData?.results || [],
        friends: friendData || [],
      }, { scope, term, exclude: ownKeysRef.current });

      setResult({
        items,
        emptyMode: items.length ? 'none' : (scope === 'all' ? emptyMode : 'generic'),
        term,
        scope,
      });
      onSearchedRef.current?.({ scope, term, resultCount: items.length + ownKeysRef.current.length });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [term, scope, idle, signedIn, local, place]);

  const current = !idle && !local && result && result.term === term && result.scope === scope ? result : null;
  // While a newer query is in flight the previous list stays up, so the rows
  // do not blink away on every keystroke.
  const shown = idle || local ? null : (current || result);
  const remote = shown?.items || NO_ITEMS;
  const titles = useMemo(
    () => (own.length ? [...own, ...remote.filter(i => i.kind !== 'title' || !ownKeys.includes(`${i.data.media_type}-${i.data.id}`))] : remote),
    [own, ownKeys, remote],
  );
  // Books, audiobooks and games join the same list (weaveCatalogResults).
  // Idle while MEDIA_CATALOG_ENABLED is off, signed out, scoped to people or
  // accounts, or searching inside one page.
  const catalog = useCatalogSearch(term, { enabled: enabled && !local && scope === 'all', signedIn });
  const items = useMemo(
    () => (catalog.active ? weaveCatalogResults(titles, catalog.results, term) : titles),
    [titles, catalog.active, catalog.results, term],
  );

  if (local) {
    return { items, loading: false, catalogLoading: false, searched: !idle, emptyMode: !idle && !own.length ? 'generic' : 'none', scope, term };
  }

  return {
    items,
    // Still loading while books and games are on their way, so "no results"
    // is not said a moment before one arrives.
    loading: (!idle && !current) || (catalog.active && catalog.loading),
    // Books and games alone still on their way: their chips wait for a count.
    catalogLoading: catalog.active && catalog.loading,
    searched: !!current,
    emptyMode: current && !items.length ? current.emptyMode : 'none',
    scope,
    term,
  };
}
