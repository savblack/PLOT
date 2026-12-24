/**
 * For You picks for books, games and anime (catalog-search `picks`).
 *
 * The app sends a few seeds from the person's own library and gets back
 * catalog items, each with where it came from:
 * - `similar`: IGDB's similar games for a game, or AniList's recommendations
 *   for an anime or manga;
 * - `author`: more by an author whose book they finished or rated highly
 *   (Open Library, best-known first);
 * - `adapted`: the books behind a movie or show they loved ("Also as",
 *   alsoAs.ts, stored for 30 days);
 * - `popular`: what is popular this week, for when their taste is not known
 *   yet (IGDB's most-rated recent games, Open Library's weekly trending list,
 *   AniList's trending anime).
 *
 * Cost, on a database on the free plan:
 * - Every provider answer is kept in this isolate's memory (SEED_TTL_MS,
 *   POPULAR_TTL_MS), so a repeat costs no provider request. The apps also keep
 *   the answer on the device for a day.
 * - Catalog ids are worked out once per call, for the picks actually returned
 *   (catalogIds): ids this isolate already knows cost nothing, the rest are
 *   one read, and only rows the catalog does not hold yet are written, in one
 *   upsert (plus one per kind for its details row). A pick needs its row: the
 *   apps open and save it by that id.
 * - A provider is asked only on a miss, and the caller's allowance
 *   (admit_catalog_search_request) is counted at most once per call however
 *   many providers that miss reaches (`onceAdmit`). A call answered wholly
 *   from memory counts nothing.
 * - The only writes are those new catalog rows and, through alsoAs.ts, its
 *   stored "Also as" answer.
 *
 * Only pornography is left out (Savannah, 23-24 Dec 2026): AniList is asked
 * for no Hentai and normalizeAnilistMedia drops any it still returns; a game
 * IGDB tags with the Erotic theme is dropped here; alsoAs.ts never links an
 * adult movie or show. Books are not filtered for content, only for study
 * aids (catalogBooks.ts studyAid).
 */
import { reportError } from './posthogLog.ts';
import { createLoadingCache, type LoadingCache } from './ttlCache.ts';
import { alsoAs, type AlsoAsSubject } from './alsoAs.ts';
import { anilistRecommendations, anilistTrending } from './catalogAnilist.ts';
import { booksByAuthor, cacheItems, type Item, trendingBooks } from './catalogBooks.ts';

export const PICKS_LIMITS = Object.freeze({ games: 5, anime: 5, authors: 3, screen: 3 });
/** Per seed. */
export const SIMILAR_GAMES_PER_SEED = 8;
export const ANIME_PER_SEED = 6;
export const BOOKS_PER_AUTHOR = 6;
export const POPULAR_PER_KIND = 12;
/** The most picks one answer carries. */
export const PICKS_MAX = 120;

const POPULAR_KINDS = ['book', 'game', 'anime'] as const;
type PopularKind = typeof POPULAR_KINDS[number];
type ScreenSeed = { kind: 'movie' | 'tv'; tmdbId: number };
type AnimeSeed = { kind: 'anime' | 'manga'; id: string };

export type PicksRequest = {
  games: string[];
  anime: AnimeSeed[];
  authors: string[];
  screen: ScreenSeed[];
  popular: PopularKind[];
};

export type PickSeed =
  | { kind: 'game'; id: string }
  | AnimeSeed
  | { kind: 'author'; name: string }
  | ScreenSeed;

export type Pick = { item: Item; from: 'similar' | 'author' | 'adapted' | 'popular'; seed: PickSeed | null };
export type PicksAnswer = { picks: Pick[]; failed: string[]; rateLimited?: true };

const DIGITS = /^[1-9]\d{0,11}$/;

/** A list field: absent is empty; present must be an array no longer than `max` whose every entry reads. */
function readList<T>(raw: unknown, max: number, read: (value: unknown) => T | null, key: (value: T) => string): T[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > max) return null;
  const out: T[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const entry = read(value);
    if (entry === null) return null;
    const k = key(entry);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(entry);
  }
  return out;
}

/**
 * The request's `picks` value, checked, or null when any part of it is not
 * what the contract allows (the function answers 400). Repeats are dropped.
 */
export function readPicksRequest(raw: unknown): PicksRequest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  // deno-lint-ignore no-explicit-any
  const value = raw as any;
  const games = readList(value.games, PICKS_LIMITS.games,
    (v) => (typeof v === 'string' && DIGITS.test(v) ? v : null), (v) => v);
  const anime = readList(value.anime, PICKS_LIMITS.anime, (v) => {
    // deno-lint-ignore no-explicit-any
    const s = v as any;
    return s && (s.kind === 'anime' || s.kind === 'manga') && typeof s.id === 'string' && DIGITS.test(s.id)
      ? { kind: s.kind as 'anime' | 'manga', id: s.id } : null;
  }, (v) => v.id);
  const authors = readList(value.authors, PICKS_LIMITS.authors, (v) => {
    if (typeof v !== 'string') return null;
    const name = v.replace(/\s+/g, ' ').trim();
    return name.length >= 2 && name.length <= 100 ? name : null;
  }, (v) => v.toLowerCase());
  const screen = readList(value.screen, PICKS_LIMITS.screen, (v) => {
    // deno-lint-ignore no-explicit-any
    const s = v as any;
    return s && (s.kind === 'movie' || s.kind === 'tv') && Number.isInteger(s.tmdbId) && s.tmdbId > 0 && s.tmdbId < 1_000_000_000
      ? { kind: s.kind as 'movie' | 'tv', tmdbId: s.tmdbId as number } : null;
  }, (v) => `${v.kind}:${v.tmdbId}`);
  const popular = value.popular === undefined
    ? [...POPULAR_KINDS]
    : readList(value.popular, POPULAR_KINDS.length,
      (v) => (POPULAR_KINDS.includes(v as PopularKind) ? v as PopularKind : null), (v) => v);
  if (!games || !anime || !authors || !screen || !popular) return null;
  return { games, anime, authors, screen, popular };
}

/** Thrown by a source when the caller is over the allowance. */
export class RateLimited extends Error {
  constructor() { super('rate limited'); }
}

/**
 * Where picks come from. A source may throw RateLimited (the whole answer is
 * then refused) or any other error (that kind is listed in `failed`). Items
 * come back as the provider gave them; `identify` then gives the ones that
 * will be returned their catalog `id`, in one go (items that already carry
 * one keep it). Without `identify` an item must carry its id already.
 */
export type PicksSources = {
  identify?(items: Item[]): Promise<Item[]>;
  similarGames(ids: string[]): Promise<Map<string, Item[]>>;
  animeRecommendations(ids: string[]): Promise<Map<string, Item[]>>;
  authorBooks(name: string): Promise<Item[]>;
  adaptedBooks(seed: ScreenSeed): Promise<Item[]>;
  popular(kind: PopularKind): Promise<Item[]>;
};

/**
 * Ask every source the request needs, at once, and put the answer together:
 * similar games, then anime and manga, then more by authors, then books behind
 * movies and shows, then what is popular. An item is listed once (its first
 * reason wins), and only with a catalog id.
 */
export async function collectPicks(request: PicksRequest, sources: PicksSources): Promise<PicksAnswer> {
  type Part = { kind: 'game' | 'anime' | 'book'; picks: () => Pick[] };
  const jobs: Array<Promise<Part>> = [];
  if (request.games.length) {
    jobs.push(sources.similarGames(request.games).then((bySeed) => ({
      kind: 'game',
      picks: () => request.games.flatMap((id) => (bySeed.get(id) ?? []).slice(0, SIMILAR_GAMES_PER_SEED)
        .map((item) => ({ item, from: 'similar' as const, seed: { kind: 'game' as const, id } }))),
    })));
  }
  if (request.anime.length) {
    jobs.push(sources.animeRecommendations(request.anime.map((s) => s.id)).then((bySeed) => ({
      kind: 'anime',
      picks: () => request.anime.flatMap((seed) => (bySeed.get(seed.id) ?? []).slice(0, ANIME_PER_SEED)
        .map((item) => ({ item, from: 'similar' as const, seed }))),
    })));
  }
  for (const name of request.authors) {
    jobs.push(sources.authorBooks(name).then((items) => ({
      kind: 'book',
      picks: () => items.slice(0, BOOKS_PER_AUTHOR).map((item) => ({ item, from: 'author' as const, seed: { kind: 'author' as const, name } })),
    })));
  }
  for (const seed of request.screen) {
    jobs.push(sources.adaptedBooks(seed).then((items) => ({
      kind: 'book',
      picks: () => items.map((item) => ({ item, from: 'adapted' as const, seed })),
    })));
  }
  for (const kind of request.popular) {
    jobs.push(sources.popular(kind).then((items) => ({
      kind,
      picks: () => items.slice(0, POPULAR_PER_KIND).map((item) => ({ item, from: 'popular' as const, seed: null })),
    })));
  }
  // The kind each job is about, in the same order, for `failed`.
  const kinds: Array<'game' | 'anime' | 'book'> = [
    ...(request.games.length ? ['game' as const] : []),
    ...(request.anime.length ? ['anime' as const] : []),
    ...request.authors.map(() => 'book' as const),
    ...request.screen.map(() => 'book' as const),
    ...request.popular,
  ];

  const settled = await Promise.allSettled(jobs);
  if (settled.some((s) => s.status === 'rejected' && s.reason instanceof RateLimited)) {
    return { picks: [], failed: [], rateLimited: true };
  }
  const failed = new Set<string>();
  const candidates: Array<{ pick: Pick; kind: string }> = [];
  const seen = new Set<string>();
  settled.forEach((outcome, index) => {
    if (outcome.status === 'rejected') {
      failed.add(kinds[index]);
      reportError('catalog-search', `[catalog-search] ${kinds[index]} picks failed`, String(outcome.reason));
      return;
    }
    for (const pick of outcome.value.picks()) {
      const key = itemKey(pick.item);
      if (!key || seen.has(key) || candidates.length >= PICKS_MAX) continue;
      seen.add(key);
      candidates.push({ pick, kind: kinds[index] });
    }
  });

  // Only what will be returned gets a catalog id, in one go.
  let identified: Item[] = candidates.map((c) => c.pick.item);
  if (sources.identify && candidates.some((c) => !hasId(c.pick.item))) {
    try {
      identified = await sources.identify(identified);
    } catch (reason) {
      reportError('catalog-search', '[catalog-search] picks catalog ids failed', String(reason));
      identified = identified.map((item) => (hasId(item) ? item : { ...item, id: null }));
    }
  }
  const picks: Pick[] = [];
  const kept = new Set<string>();
  const lost = new Set<string>();
  candidates.forEach(({ pick, kind }, index) => {
    const item = identified[index];
    if (!hasId(item)) { lost.add(kind); return; }
    if (kept.has(item.id)) return;
    kept.add(item.id);
    picks.push({ ...pick, item });
  });
  // A kind whose every pick came back without an id could not be stored: it
  // failed this time, and the next call tries again.
  for (const kind of lost) if (!picks.some((p) => kindOfPick(p) === kind)) failed.add(kind);
  return { picks, failed: [...failed] };
}

const hasId = (item: Item) => typeof item?.id === 'string' && item.id.length > 0;
/** One key per catalog entry: its id when it has one, else where it came from. */
function itemKey(item: Item): string | null {
  if (hasId(item)) return `id:${item.id}`;
  if (item?.source && item?.sourceId != null) return `${item.source}:${item.sourceId}`;
  return null;
}
const kindOfPick = (pick: Pick) => (pick.item?.kind === 'manga' ? 'anime' : pick.item?.kind);

/**
 * Admit at most once: the first source that misses its memory asks, and every
 * later one shares that answer.
 */
export function onceAdmit(admit: () => Promise<boolean>): () => Promise<void> {
  let asked: Promise<boolean> | null = null;
  return async () => {
    asked ??= admit();
    if (!(await asked)) throw new RateLimited();
  };
}

/** An IGDB caller: sends one apicalypse query and returns the rows. */
// deno-lint-ignore no-explicit-any
export type IgdbAsk = (query: string) => Promise<any[]>;

/** IGDB's theme id for "Erotic". A game tagged with it is never a pick. */
const IGDB_EROTIC_THEME = 42;
const SEED_TTL_MS = 6 * 60 * 60_000;
const POPULAR_TTL_MS = 6 * 60 * 60_000;
const LOAD_TIMEOUT_MS = 15_000;

const cache = (name: string, ttlMs: number) => createLoadingCache<Item[]>({
  name, ttlMs, maxStaleMs: 0, retryAfterMs: 0, loadTimeoutMs: LOAD_TIMEOUT_MS, maxEntries: 500,
});
const similarGameCache = cache('picks_similar_games', SEED_TTL_MS);
const animeRecCache = cache('picks_anime', SEED_TTL_MS);
const authorCache = cache('picks_author', SEED_TTL_MS);
const adaptedCache = cache('picks_adapted', SEED_TTL_MS);
const popularCache = cache('picks_popular', POPULAR_TTL_MS);

/** Copies out of the memory, so nothing a caller adds lands in it. */
const copies = (items: Item[]) => items.map((item) => ({ ...item }));

/** One key through a cache. Throws what the load threw (a cache answers null for a failed load). */
async function through(store: LoadingCache<Item[]>, key: string, load: () => Promise<Item[]>): Promise<Item[]> {
  let reason: unknown;
  const hit = await store.get(key, () => load().catch((error) => { reason = error; throw error; }));
  // A fixed message: the key can be an author's name, which is not sent on.
  if (!hit) throw reason ?? new Error('picks load failed');
  return copies(hit.value);
}

/** Seeds a batched load is still asking about, per cache, so a second call waits for it. */
// A load that never settles (a hung database write) stops being shared after this.
const SHARED_LOAD_LIMIT_MS = LOAD_TIMEOUT_MS * 10;
const seedsInFlight = new WeakMap<LoadingCache<Item[]>, Map<string, Promise<Item[]>>>();

/**
 * Seeds asked together: the ones already in memory are answered from it, ones
 * another call is already asking about wait for that answer, the rest go in
 * one provider request, and each answer is then kept under its own seed so a
 * later call with a different mix still hits.
 */
export async function batched(
  store: LoadingCache<Item[]>, ids: string[], load: (missing: string[]) => Promise<Map<string, Item[]>>,
): Promise<Map<string, Item[]>> {
  let pending = seedsInFlight.get(store);
  if (!pending) seedsInFlight.set(store, pending = new Map());
  const out = new Map<string, Item[]>();
  const waits: Array<Promise<void>> = [];
  const missing: string[] = [];
  for (const id of ids) {
    const held = store.peek(id);
    const shared = pending.get(id);
    if (held) out.set(id, copies(held.value));
    // Another call's allowance refusal is that call's, not this one's: it reads as a failed load here.
    else if (shared) {
      waits.push(shared.then((items) => { out.set(id, copies(items)); }, (error) => {
        throw error instanceof RateLimited ? new Error('picks load failed') : error;
      }));
    }
    else missing.push(id);
  }
  if (missing.length) {
    const fresh = load(missing);
    const inFlight = pending;
    for (const id of missing) {
      // A seed the provider had nothing for is kept as "nothing", so it is not asked again.
      const one = fresh.then(async (answers) => {
        const items = answers.get(id) ?? [];
        await store.get(id, () => Promise.resolve(items));
        return items;
      });
      inFlight.set(id, one);
      // Settled either way (or past the limit), the seed is no longer in flight; a failure is the caller's to see.
      const release = () => { if (inFlight.get(id) === one) inFlight.delete(id); };
      const timer = setTimeout(release, SHARED_LOAD_LIMIT_MS);
      one.then(release, release).finally(() => clearTimeout(timer));
      waits.push(one.then((items) => { out.set(id, copies(items)); }));
    }
  }
  await Promise.all(waits);
  return out;
}

/** Catalog ids this isolate has seen, so a warm call reads and writes nothing. */
const knownIds = new Map<string, { id: string; at: number }>();
const KNOWN_IDS_MAX = 5_000;

/**
 * Each item with its catalog id. Ids this isolate already knows cost nothing;
 * the rest are looked up in one read, and only the rows the catalog does not
 * hold yet are written (cacheItems: one upsert, and one per kind for its
 * details). An item that could not be written comes back without an id.
 * Throws when the read fails, so nothing is written blind.
 */
// deno-lint-ignore no-explicit-any
export async function catalogIds(admin: any, items: Item[], now: () => number = Date.now): Promise<Item[]> {
  const key = (item: Item) => `${item.source}:${item.sourceId}`;
  const fresh = (k: string) => {
    const hit = knownIds.get(k);
    return hit && now() - hit.at < SEED_TTL_MS ? hit.id : null;
  };
  const remember = (k: string, id: string) => {
    knownIds.delete(k);
    knownIds.set(k, { id, at: now() });
    while (knownIds.size > KNOWN_IDS_MAX) knownIds.delete(knownIds.keys().next().value as string);
  };
  const unknown = items.filter((item) => !hasId(item) && item?.source && item?.sourceId != null && !fresh(key(item)));
  const unknownKeys = new Set(unknown.map(key));
  if (unknown.length) {
    const { data, error } = await admin.from('media_items').select('id, source, source_id')
      .in('source', [...new Set(unknown.map((item) => String(item.source)))])
      .in('source_id', [...new Set(unknown.map((item) => String(item.sourceId)))]);
    if (error) throw new Error(`catalog read failed: ${error.message}`);
    for (const row of data ?? []) {
      const k = `${row.source}:${row.source_id}`;
      if (unknownKeys.has(k) && typeof row.id === 'string') remember(k, row.id);
    }
    const missing = [...new Map(unknown.filter((item) => !fresh(key(item))).map((item) => [key(item), item])).values()];
    if (missing.length) {
      for (const item of await cacheItems(admin, missing, 'catalog-search')) {
        if (hasId(item)) remember(key(item), item.id);
      }
    }
  }
  return items.map((item) => {
    if (hasId(item)) return item;
    const id = item?.source && item?.sourceId != null ? fresh(key(item)) : null;
    return { ...item, id };
  });
}

/** For tests: forget the ids this isolate has seen. */
export function forgetCatalogIds() {
  knownIds.clear();
}

/**
 * The real sources. `admit` is the caller's allowance check; `igdb` is null
 * when IGDB is not set up (games then fail, the rest still answer).
 */
export function picksSources(
  // deno-lint-ignore no-explicit-any
  admin: any,
  admit: () => Promise<boolean>,
  igdb: { ask: IgdbAsk; fields: string; gamesOnly: string; normalize: (game: unknown) => Item | null } | null,
  now: () => number = Date.now,
): PicksSources {
  const need = onceAdmit(admit);
  // The theme ids come along so an Erotic-tagged game can be dropped here
  // (the popular query also excludes them; this is the backstop).
  const games = (rows: unknown[]) => rows
    // deno-lint-ignore no-explicit-any
    .filter((g: any) => !(Array.isArray(g?.themes) && g.themes.includes(IGDB_EROTIC_THEME)))
    .map((g) => igdb!.normalize(g)).filter(Boolean);
  return {
    identify: (items) => catalogIds(admin, items, now),
    similarGames: (ids) => batched(similarGameCache, ids, async (missing) => {
      if (!igdb) throw new Error('igdb not configured');
      await need();
      const seeds = await igdb.ask(`fields similar_games; where id = (${missing.join(',')}); limit ${missing.length};`);
      const similarOf = new Map<string, string[]>();
      for (const seed of seeds) {
        const list = Array.isArray(seed?.similar_games) ? seed.similar_games.filter((n: unknown) => Number.isInteger(n)) : [];
        similarOf.set(String(seed?.id), list.slice(0, SIMILAR_GAMES_PER_SEED * 2).map(String));
      }
      const all = [...new Set([...similarOf.values()].flat())];
      const found = new Map<string, Item>();
      if (all.length) {
        const rows = await igdb.ask(`${igdb.fields},themes; where id = (${all.join(',')}) & ${igdb.gamesOnly}; limit ${all.length};`);
        for (const item of games(rows)) found.set(String(item.sourceId), item);
      }
      // Only what is returned is written: the first SIMILAR_GAMES_PER_SEED
      // games per seed that passed the filters.
      const kept = new Map(missing.map((id) => [id, (similarOf.get(id) ?? [])
        .map((g) => found.get(g)).filter(Boolean).slice(0, SIMILAR_GAMES_PER_SEED)]));
      return kept;
    }),

    animeRecommendations: (ids) => batched(animeRecCache, ids, async (missing) => {
      await need();
      return await anilistRecommendations(missing, ANIME_PER_SEED);
    }),

    authorBooks: (name) => through(authorCache, name.toLowerCase(), async () => {
      await need();
      return await booksByAuthor(name, BOOKS_PER_AUTHOR);
    }),

    adaptedBooks: (seed) => through(adaptedCache, `${seed.kind}:${seed.tmdbId}`, async () => {
      const subject: AlsoAsSubject = { kind: seed.kind, tmdbId: seed.tmdbId };
      // alsoAs counts the allowance only when it has to work an answer out.
      const answer = await alsoAs(admin, subject, async () => {
        try { await need(); return true; } catch { return false; }
      });
      if (answer.rateLimited) throw new RateLimited();
      if (answer.failed.length) throw new Error(`also-as ${answer.failed.join(',')}`);
      // deno-lint-ignore no-explicit-any
      return (answer.links as any[]).filter((link) => link?.kind === 'book' && typeof link.id === 'string').slice(0, BOOKS_PER_AUTHOR).map((link) => ({
        kind: 'book', group: 'books', source: 'openlibrary', id: link.id, title: link.title,
        year: link.year ?? null, releaseDate: null, coverUrl: link.coverUrl ?? null,
        creators: Array.isArray(link.creators) ? link.creators : [],
      }));
    }),

    popular: (kind) => through(popularCache, kind, async () => {
      if (kind === 'game') {
        if (!igdb) throw new Error('igdb not configured');
        await need();
        const since = Math.floor(now() / 1000) - 3 * 365 * 86_400;
        const rows = await igdb.ask(`${igdb.fields},themes; where first_release_date > ${since} & total_rating_count > 0 & themes != (${IGDB_EROTIC_THEME}) & ${igdb.gamesOnly}; `
          + `sort total_rating_count desc; limit ${POPULAR_PER_KIND};`);
        return games(rows);
      }
      await need();
      return kind === 'book' ? await trendingBooks(POPULAR_PER_KIND) : await anilistTrending(POPULAR_PER_KIND);
    }),
  };
}
