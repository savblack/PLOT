/**
 * Anime and manga from AniList's GraphQL API (https://graphql.anilist.co).
 * No key is needed. AniList allows 90 requests a minute and is free while
 * Plot's revenue is under its commercial threshold (Savannah, 16 Dec 2026).
 *
 * Used by catalog-search. Nothing here counts requests: the caller asks
 * admit_catalog_search_request (20261205120000) first, and the ten-minute
 * answer cache below keeps a person typing from spending AniList's limit.
 *
 * Plot never surfaces pornography: every request says
 * `genre_not_in: ["Hentai"]`, and normalizeAnilistMedia
 * (packages/core/mediaCatalog.js, bundled into mediaCatalog.generated.js)
 * drops any Hentai AniList still returns. AniList's isAdult flag is not used:
 * it also marks TV series with sexual content, which Plot shows.
 */
import { createLoadingCache } from './ttlCache.ts';
// @ts-ignore generated JS bundle, no types
import { anilistOtherMedium, normalizeAnilistMedia } from './mediaCatalog.generated.js';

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
const MEDIA_FIELDS = `id idMal type format status
      title { romaji english native }
      description(asHtml: true)
      startDate { year month day }
      season seasonYear episodes duration chapters volumes isAdult genres popularity
      coverImage { large }
      studios(isMain: true) { nodes { name } }
      staff(perPage: 10) { edges { role node { name { full } } } }`;

const QUERY = `query ($search: String, $type: MediaType, $perPage: Int) {
  Page(perPage: $perPage) {
    media(search: $search, type: $type, genre_not_in: ["Hentai"], sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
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

// For You picks (catalog-search `picks`). Each is one request, made only by a
// caller that has already been admitted. Neither keeps its own memory: the
// caller does (catalogPicks.ts).

const RECOMMENDATIONS_QUERY = `query ($ids: [Int], $per: Int) {
  Page(perPage: 10) {
    media(id_in: $ids, genre_not_in: ["Hentai"]) {
      id
      recommendations(sort: RATING_DESC, perPage: $per) { nodes { mediaRecommendation { ${MEDIA_FIELDS} } } }
    }
  }
}`;

const TRENDING_QUERY = `query ($perPage: Int) {
  Page(perPage: $perPage) {
    media(type: ANIME, genre_not_in: ["Hentai"], sort: [TRENDING_DESC]) { ${MEDIA_FIELDS} }
  }
}`;

// deno-lint-ignore no-explicit-any
async function anilistPage(query: string, variables: Record<string, unknown>): Promise<any[]> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`anilist ${res.status}`);
  const body = await res.json();
  if (Array.isArray(body?.errors) && body.errors.length) throw new Error('anilist query error');
  const media = body?.data?.Page?.media;
  return Array.isArray(media) ? media : [];
}

/**
 * AniList's recommendations for each seed (anime or manga ids; AniList ids are
 * unique across the two), best-rated first, as a map from the seed's id to its
 * items. A seed AniList does not have, or files as Hentai, is simply absent.
 * Hentai recommendations are dropped by normalizeAnilistMedia.
 */
export async function anilistRecommendations(ids: string[], per = 6): Promise<Map<string, Item[]>> {
  const wanted = ids.filter((id) => /^\d+$/.test(id)).map(Number);
  const out = new Map<string, Item[]>();
  if (!wanted.length) return out;
  const media = await anilistPage(RECOMMENDATIONS_QUERY, { ids: wanted, per });
  for (const seed of media) {
    const nodes = Array.isArray(seed?.recommendations?.nodes) ? seed.recommendations.nodes : [];
    // deno-lint-ignore no-explicit-any
    const items = nodes.map((n: any) => normalizeAnilistMedia(n?.mediaRecommendation)).filter(Boolean).slice(0, per);
    out.set(String(seed?.id), items);
  }
  return out;
}

/** The anime trending on AniList now. Hentai is never asked for or kept. */
export async function anilistTrending(limit = 12): Promise<Item[]> {
  return (await anilistPage(TRENDING_QUERY, { perPage: limit })).map(normalizeAnilistMedia).filter(Boolean).slice(0, limit);
}

// "Also as" (alsoAs.ts). One request, made only by a caller that has already
// been admitted; the answer is stored by the caller, not kept here.

const RELATIONS_QUERY = `query ($ids: [Int]) {
  Page(perPage: 10) {
    media(id_in: $ids, genre_not_in: ["Hentai"]) {
      id type title { romaji english native } startDate { year }
      relations { edges { relationType node { ${MEDIA_FIELDS} } } }
    }
  }
}`;

/** An AniList title's names and year, with the same story in the other medium as catalog items (anilistOtherMedium). */
export type AnilistRelated = { id: number; kind: AnilistKind; names: string[]; year: number | null; others: Item[] };

/**
 * For each AniList id (anime or manga; AniList ids are unique across the
 * two), the same story in the other medium, from AniList's own relations. An
 * id AniList does not have, or files as Hentai, is simply absent.
 */
export async function anilistOtherMedia(ids: number[]): Promise<AnilistRelated[]> {
  const wanted = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0).slice(0, 10);
  if (!wanted.length) return [];
  return (await anilistPage(RELATIONS_QUERY, { ids: wanted })).map(anilistOtherMedium).filter(Boolean) as AnilistRelated[];
}

