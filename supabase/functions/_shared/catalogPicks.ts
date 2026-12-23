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
 * - Every answer is kept in this isolate's memory (SEED_TTL_MS, POPULAR_TTL_MS),
 *   items already written to the catalog with their ids, so a repeat costs no
 *   provider request and no database write. The apps also keep the answer on
 *   the device for a day.
 * - A provider is asked only on a miss, and the caller's allowance
 *   (admit_catalog_search_request) is counted at most once per call however
 *   many providers that miss reaches (`onceAdmit`). A call answered wholly
 *   from memory counts nothing.
 * - The only writes are the catalog upsert (cacheItems) and, through
 *   alsoAs.ts, its stored "Also as" answer.
 *
 * No adult title: AniList is asked for none and normalizeAnilistMedia drops
 * any it still flags; a game IGDB tags with the Erotic theme is dropped here;
 * alsoAs.ts never links an adult movie or show.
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
 * Where picks come from. Each returns items that already carry their catalog
 * `id`. A source may throw RateLimited (the whole answer is then refused) or
 * any other error (that kind is listed in `failed`).
 */
export type PicksSources = {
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
  const picks: Pick[] = [];
  const seen = new Set<string>();
  settled.forEach((outcome, index) => {
    if (outcome.status === 'rejected') {
      failed.add(kinds[index]);
      reportError('catalog-search', `[catalog-search] ${kinds[index]} picks failed`, String(outcome.reason));
      return;
    }
    for (const pick of outcome.value.picks()) {
      const id = pick.item?.id;
      if (typeof id !== 'string' || !id || seen.has(id) || picks.length >= PICKS_MAX) continue;
      seen.add(id);
      picks.push(pick);
    }
  });
  return { picks, failed: [...failed] };
}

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

/**
 * Provider items into the catalog, each with its id. Throws when the write
 * failed, so the load is not kept as an empty answer and its kind is listed
 * in `failed` (the next call tries again).
 */
// deno-lint-ignore no-explicit-any
export async function withIds(admin: any, items: Item[]): Promise<Item[]> {
  const cached = await cacheItems(admin, items, 'catalog-search');
  if (cached.some((item: Item) => !(typeof item.id === 'string' && item.id))) throw new Error('catalog write failed');
  return cached;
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
      const toWrite = [...new Map([...kept.values()].flat().map((item: Item) => [String(item.sourceId), item])).values()];
      const byId = new Map<string, Item>();
      for (const item of await withIds(admin, toWrite)) byId.set(String(item.sourceId), item);
      return new Map([...kept].map(([id, items]) => [id, items.map((item: Item) => byId.get(String(item.sourceId))).filter(Boolean)]));
    }),

    animeRecommendations: (ids) => batched(animeRecCache, ids, async (missing) => {
      await need();
      const bySeed = await anilistRecommendations(missing, ANIME_PER_SEED);
      const stored = await withIds(admin, [...bySeed.values()].flat());
      const byKey = new Map(stored.map((item: Item) => [`${item.source}:${item.sourceId}`, item]));
      return new Map([...bySeed].map(([id, items]) => [id, items
        .map((item: Item) => byKey.get(`${item.source}:${item.sourceId}`)).filter(Boolean)]));
    }),

    authorBooks: (name) => through(authorCache, name.toLowerCase(), async () => {
      await need();
      return withIds(admin, await booksByAuthor(name, BOOKS_PER_AUTHOR));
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
        return withIds(admin, games(rows));
      }
      await need();
      return withIds(admin, kind === 'book' ? await trendingBooks(POPULAR_PER_KIND) : await anilistTrending(POPULAR_PER_KIND));
    }),
  };
}
