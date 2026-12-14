// Stage B onboarding, step 1: "Pick 5 to get going". Shared by the web app
// (apps/web/src/pages/OnboardingPick5.jsx) and the mobile app
// (apps/mobile/components/OnboardingPick5.tsx), behind STAGE_B_ENABLED.
//
// Each tile takes one of two answers: "Want to watch" (the watchlist) or
// "Seen it" (history). Five answers unlock Continue. A queued import unlocks
// it too: the import's titles arrive in the background, so they cannot be
// counted on this screen, and the design promises they count.
import { useCallback, useEffect, useState } from 'react';
import { reportLoadFailure, FAILED_LOADS } from './actionFailures.js';
import { loadSeedTrending, searchSeedTitles, seedTrendingFrom } from './onboardingSeed.js';

export const PICK_TARGET = 5;

/** @typedef {'all' | 'movie' | 'tv' | 'anime'} PickTab */
/** @typedef {'movie' | 'tv' | 'anime'} PickKind */
/** @typedef {'want' | 'seen'} PickStatus */
/** @typedef {{ item: any, status: PickStatus }} Pick */

/** @type {ReadonlyArray<PickTab>} */
export const PICK_TABS = ['all', 'movie', 'tv', 'anime'];

// TMDB has no anime type. Animation (genre 16) made in Japanese is the usual
// reading, and both fields come with every trending and search result.
const ANIMATION_GENRE_ID = 16;

/**
 * What a title is called on this screen. Anime is a label only: it is still
 * saved as the movie or show TMDB says it is.
 * @param {{ media_type?: string, genre_ids?: number[], original_language?: string } | null | undefined} item
 * @returns {PickKind}
 */
export function pickKind(item) {
  const animated = Array.isArray(item?.genre_ids) && item.genre_ids.includes(ANIMATION_GENRE_ID);
  if (animated && item?.original_language === 'ja') return 'anime';
  return item?.media_type === 'tv' ? 'tv' : 'movie';
}

/** Movie and TV ids are separate TMDB sequences, so the type is part of the key. */
export const pickKey = (item) => `${item?.media_type}-${item?.id}`;

/**
 * @param {any[]} items
 * @param {PickTab} tab
 */
export function filterPickTab(items, tab) {
  if (tab === 'all') return items;
  return items.filter((item) => pickKind(item) === tab);
}

/**
 * @param {Pick[]} picks
 * @param {any} item
 * @returns {PickStatus | null}
 */
export function pickStatus(picks, item) {
  const key = pickKey(item);
  return picks.find((p) => pickKey(p.item) === key)?.status ?? null;
}

/**
 * Answer a tile. The same answer again takes it back; the other answer
 * replaces it, so a title is never both wanted and seen.
 * @param {Pick[]} picks
 * @param {any} item
 * @param {PickStatus} status
 * @returns {Pick[]}
 */
export function setPick(picks, item, status) {
  const key = pickKey(item);
  const current = picks.find((p) => pickKey(p.item) === key);
  if (!current) return [...picks, { item, status }];
  if (current.status === status) return picks.filter((p) => p !== current);
  return picks.map((p) => (p === current ? { item, status } : p));
}

/** @param {Pick[]} picks @param {any} item @returns {Pick[]} */
export function removePick(picks, item) {
  const key = pickKey(item);
  return picks.filter((p) => pickKey(p.item) !== key);
}

/**
 * The meter and the Continue button.
 * @param {Pick[]} picks
 * @param {{ importQueued?: boolean }} [options]
 * @returns {{ count: number, remaining: number, ready: boolean }}
 */
export function pickProgress(picks, { importQueued = false } = {}) {
  const count = Math.min(picks.length, PICK_TARGET);
  const remaining = PICK_TARGET - count;
  return { count, remaining, ready: remaining === 0 || importQueued };
}

/**
 * The picks, split for the save.
 * @param {Pick[]} picks
 * @returns {{ want: any[], seen: any[] }}
 */
export function splitPicks(picks) {
  return {
    want: picks.filter((p) => p.status === 'want').map((p) => p.item),
    seen: picks.filter((p) => p.status === 'seen').map((p) => p.item),
  };
}

// Trending for one type does not always say which type each row is.
const stamped = (results, mediaType) =>
  (Array.isArray(results) ? results : []).map((r) => ({ ...r, media_type: r?.media_type ?? mediaType }));

/**
 * A tab's titles. All is this week's trending, as the old step 1 loaded it.
 * Movies and TV are trending for that type. Anime is the most popular
 * Japanese animated shows, because a week's trending rarely holds enough.
 * A failed load is `ok: false`, never a throw, and is reported once here.
 *
 * @param {{ getTrending: (type: string, time: string) => Promise<any>, discoverTV: (params: object) => Promise<any> }} tmdb
 * @param {PickTab} tab
 * @returns {Promise<import('./onboardingSeed.js').SeedLoad>}
 */
export async function loadPickTitles(tmdb, tab) {
  if (tab === 'all') return loadSeedTrending(tmdb);
  try {
    const data = tab === 'anime'
      ? await tmdb.discoverTV({ with_genres: String(ANIMATION_GENRE_ID), with_original_language: 'ja', sort_by: 'popularity.desc' })
      : await tmdb.getTrending(tab, 'week');
    const load = seedTrendingFrom({ results: stamped(data?.results, tab === 'movie' ? 'movie' : 'tv') });
    if (!load.ok) reportLoadFailure(FAILED_LOADS.ONBOARDING_TRENDING, null);
    return load;
  } catch (error) {
    reportLoadFailure(FAILED_LOADS.ONBOARDING_TRENDING, error);
    return { ok: false, items: [] };
  }
}

const SEARCH_DEBOUNCE_MS = 350;

/**
 * The grid's titles: the chosen tab until the person searches, then the
 * results (narrowed by the same tab). Each tab loads once and is kept, so
 * going back to one is instant. Picks are not held here: web keeps them in
 * the flow component and mobile in its flow context.
 *
 * @param {Parameters<typeof loadPickTitles>[0] & { search: (query: string) => Promise<any> }} tmdb
 * @param {{ active?: boolean }} [options] `active: false` loads nothing (the step is not showing)
 */
export function useOnboardingPickTitles(tmdb, { active = true } = {}) {
  const [tab, setTab] = useState(/** @type {PickTab} */ ('all'));
  const [query, setQuery] = useState('');
  const [byTab, setByTab] = useState(/** @type {Partial<Record<PickTab, { ok: boolean, items: any[] }>>} */ ({}));
  // The last search that came back, and the query it answered. Anything typed
  // since is still searching, so "No titles found." cannot flash while the
  // request for the newer query is on its way.
  const [search, setSearch] = useState(/** @type {{ q: string, ok: boolean, items: any[] } | null} */ (null));
  const [searchTry, setSearchTry] = useState(0);

  const loaded = byTab[tab];
  useEffect(() => {
    if (!active || loaded) return undefined;
    let alive = true;
    loadPickTitles(tmdb, tab).then((load) => {
      if (alive) setByTab((prev) => ({ ...prev, [tab]: load }));
    });
    return () => { alive = false; };
  }, [tmdb, tab, active, loaded]);

  const q = query.trim();
  useEffect(() => {
    if (!active || !q) return undefined;
    let alive = true;
    const timer = setTimeout(async () => {
      const load = await searchSeedTitles(tmdb, q);
      if (alive) setSearch({ q, ok: load.ok, items: load.items });
    }, SEARCH_DEBOUNCE_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [tmdb, q, active, searchTry]);

  // Forget the failed answer first, so the grid shows it is trying again.
  const retrySearch = useCallback(() => { setSearch(null); setSearchTry((n) => n + 1); }, []);
  // Forgetting the failed load is the retry: the effect above runs again.
  const retryLoad = useCallback(() => setByTab((prev) => {
    const next = { ...prev };
    delete next[tab];
    return next;
  }), [tab]);

  const hasQuery = !!q;
  const answered = hasQuery && search?.q === q ? search : null;
  return {
    tab, setTab, query, setQuery, hasQuery,
    items: hasQuery ? filterPickTab(answered?.items ?? [], tab) : (loaded?.items ?? []),
    // Nothing to show yet for this tab: the grid draws placeholders.
    loading: !hasQuery && !loaded,
    loadFailed: !hasQuery && !!loaded && !loaded.ok,
    retryLoad,
    searching: hasQuery && !answered,
    searchFailed: !!answered && !answered.ok,
    retrySearch,
  };
}
