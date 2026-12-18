/**
 * Anime and manga from AniList's GraphQL API (https://graphql.anilist.co).
 * No key is needed. AniList allows 90 requests a minute and is free while
 * Plot's revenue is under its commercial threshold (Savannah, 16 Dec 2026).
 *
 * Used by catalog-search. Nothing here counts requests: the caller asks
 * admit_catalog_search_request (20261205120000) first, and the ten-minute
 * answer cache below keeps a person typing from spending AniList's limit.
 *
 * Plot never surfaces an adult title: every request says `isAdult: false`, and
 * normalizeAnilistMedia (packages/core/mediaCatalog.js, bundled into
 * mediaCatalog.generated.js) drops any media AniList still flags as adult.
 */
import { createLoadingCache } from './ttlCache.ts';
// @ts-ignore generated JS bundle, no types
import { normalizeAnilistMedia } from './mediaCatalog.generated.js';

// deno-lint-ignore no-explicit-any
type Item = any;

const ENDPOINT = 'https://graphql.anilist.co';
const LIMIT = 10;
const TIMEOUT_MS = 5000;

export type AnilistKind = 'anime' | 'manga';
const ANILIST_TYPE: Record<AnilistKind, 'ANIME' | 'MANGA'> = { anime: 'ANIME', manga: 'MANGA' };

// The fields normalizeAnilistMedia documents. `popularity` is the search
// reach (how many people have it on a list), so the best-known lead a mixed
// search. `staff` is only read for manga (story and art credits).
const QUERY = `query ($search: String, $type: MediaType, $perPage: Int) {
  Page(perPage: $perPage) {
    media(search: $search, type: $type, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      id idMal type format status
      title { romaji english native }
      description(asHtml: true)
      startDate { year month day }
      season seasonYear episodes duration chapters volumes isAdult genres popularity
      coverImage { large }
      studios(isMain: true) { nodes { name } }
      staff(perPage: 10) { edges { role node { name { full } } } }
    }
  }
}`;

// deno-lint-ignore no-explicit-any
async function anilistMedia(kind: AnilistKind, search: string): Promise<any[]> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: QUERY, variables: { search, type: ANILIST_TYPE[kind], perPage: LIMIT } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`anilist ${res.status}`);
  const body = await res.json();
  // GraphQL reports errors in the body, usually with a 200 or 4xx.
  if (Array.isArray(body?.errors) && body.errors.length) throw new Error('anilist query error');
  const media = body?.data?.Page?.media;
  return Array.isArray(media) ? media : [];
}

/**
 * The last answers AniList gave, kept in this worker's memory for ten minutes,
 * for the same reason as the IGDB cache in catalog-search: the box searches as
 * you type and AniList allows 90 requests a minute for everyone together. A
 * failed search is never kept (retryAfterMs 0: the next one asks again).
 */
const searches = createLoadingCache<Item[]>({
  name: 'anilist_search', ttlMs: 10 * 60_000, maxStaleMs: 0, retryAfterMs: 0, loadTimeoutMs: TIMEOUT_MS * 3, maxEntries: 300,
});

export async function searchAnilist(kind: AnilistKind, q: string): Promise<Item[]> {
  const search = q.replace(/\s+/g, ' ').trim();
  let reason: unknown;
  const hit = await searches.get(`${kind}:${search.toLowerCase()}`, () =>
    anilistMedia(kind, search)
      .then((media) => media.map(normalizeAnilistMedia).filter(Boolean))
      .catch((error) => { reason = error; throw error; }));
  if (!hit) throw reason ?? new Error('anilist search failed');
  // Copies, so whatever the caller adds to an item never lands in the memory.
  return hit.value.map((item: Item) => ({ ...item }));
}
