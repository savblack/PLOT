/**
 * Searches books (Open Library), audiobooks (Hardcover), games (IGDB), and anime
 * and manga (AniList) and caches what it finds in the media_items catalog, so
 * the apps read one shape for every kind.
 *
 * POST { q: string, kinds?: ('book'|'audiobook'|'game'|'anime'|'manga')[] }   (kinds optional; default all)
 * -> { results: MediaItem[] (each with its catalog `id`), failed: string[] }
 *    Audiobooks are left out of "all" while HARDCOVER_API_TOKEN is not set, so a
 *    project without the secret answers as it did before audiobooks existed.
 *
 * POST { isbns: string[] }   (1 to 20; used by the Goodreads and StoryGraph import)
 * -> { results: MediaItem[], matches: { [isbn]: catalog id }, failed: string[] }
 *    One Open Library request for the whole batch. An ISBN with no match is
 *    simply absent from `matches`.
 *
 * POST { detail: string }   (a catalog item's id; used when a title is opened)
 * -> { item: the media_items row with its media_book / media_audiobook / media_game / media_anime / media_manga row, failed: string[] }
 *    Fills in what search does not carry: a book's description (Open Library
 *    work record), a game's time to beat (IGDB), or an audiobook's narrators,
 *    length and Audible id (Hardcover, its default audio edition). Fetched once per item and
 *    kept for DETAIL_TTL_DAYS; an item fetched recently is returned as stored,
 *    with no provider request and nothing counted against the allowance.
 *
 * POST { alsoAs: { kind: 'book', id: string, formats?: true, kinds?: ['game'] } }   (a catalog item's id: a book, an audiobook or a game)
 * POST { alsoAs: { kind: 'movie'|'tv', tmdbId: number, formats?: true, kinds?: ['game'] } }     (an id TMDB gave the app)
 * -> { links: [...], failed: string[] }
 *    For a book: the movies and shows made from it, each
 *    { kind, tmdbId, title, year, posterPath } as TMDB returned them. With
 *    `formats`, a book's audiobook or an audiobook's book comes first, as
 *    { kind: 'book'|'audiobook', id, title, year, coverUrl, creators }, when
 *    the catalog holds both (no request to any source, never stored). For a
 *    movie or show: the books behind it, each { kind: 'book', id, title, year,
 *    coverUrl, creators }. See _shared/alsoAs.ts for where the links come from
 *    and how each is checked. Stored for 30 days; only a lookup that has to be
 *    worked out is counted against the allowance.
 *
 * POST { picks: { games?: string[], anime?: { kind: 'anime'|'manga', id: string }[],
 *                 authors?: string[], screen?: { kind: 'movie'|'tv', tmdbId: number }[],
 *                 popular?: ('book'|'game'|'anime')[] } }
 * -> { picks: { item, from: 'similar'|'author'|'adapted'|'popular', seed }[], failed: string[] }
 *    For You picks from a person's own seeds: IGDB ids (at most 5), AniList
 *    ids (5), author names (3), TMDB ids the app got from TMDB (3). `popular`
 *    picks the "popular this week" fallbacks (all three when absent). Each
 *    `item` is a search result with its catalog `id`; `seed` is the seed it
 *    follows from, as sent, or null for a popular pick. `failed` names the
 *    kinds ('book', 'game', 'anime') whose source failed. Answers are kept in
 *    memory, and one call counts against the allowance at most once, only
 *    when a provider has to be asked. See _shared/catalogPicks.ts.
 *
 * Either shape answers { results: [], failed: [], rateLimited: true } (status
 * 200, so the client can read it) when the caller or Plot as a whole is over
 * the allowance in admit_catalog_search_request (20261205120000): 40 a minute
 * and 600 an hour for one account, 120 a minute for everyone together.
 *
 * - Off until the function secret CATALOG_SEARCH_ENABLED is "true". The app's
 *   MEDIA_CATALOG_ENABLED switch cannot stop a direct call, so this does: merged
 *   and deployed, the function answers 503 and makes no provider request.
 * - Signed-in users only. verify_jwt alone also admits the public anon key, so
 *   the function checks the token belongs to a real user before it spends a
 *   provider request.
 * - A provider that is down, slow or not configured is listed in `failed`; the
 *   other provider's results still come back. A cache write failure never
 *   fails the search.
 * - The Open Library requests and the cache write are in _shared/catalogBooks.ts,
 *   which the import-worker uses too.
 * - Mapping lives in packages/core/mediaCatalog.js; _shared/mediaCatalog.generated.js
 *   is its bundle (pnpm run media-catalog).
 * - Hardcover (audiobooks, _shared/catalogHardcover.ts) needs HARDCOVER_API_TOKEN
 *   as a function secret. Its covers are copied into the `catalog-covers` bucket
 *   and never linked (Hardcover's rule for a product that charges).
 * - AniList (anime and manga, _shared/catalogAnilist.ts) needs no key; Hentai
 *   titles are never requested and never kept. Its answers are kept ten minutes.
 * - IGDB needs TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET as function secrets and
 *   a commercial agreement with IGDB before launch. Optional OPENLIBRARY_CONTACT
 *   (an email or URL) goes in the User-Agent, which Open Library asks for.
 * - Every admitted request counts against the caller's hourly allowance and a
 *   shared per-minute one. If the count cannot be read, the request is refused
 *   rather than let through uncounted.
 */
import { adminClient } from '../_shared/supabaseAdmin.ts';
import { reportError } from '../_shared/posthogLog.ts';
import { alsoAs, readAlsoAsSubject } from '../_shared/alsoAs.ts';
import { createLoadingCache } from '../_shared/ttlCache.ts';
import { searchAnilist } from '../_shared/catalogAnilist.ts';
import { withinMs } from '../_shared/withinMs.ts';
import { fetchAudiobookDetail, fillFromHardcover, HARDCOVER_ID, hardcoverConfigured, hostCovers, searchAudiobooks } from '../_shared/catalogHardcover.ts';
import { collectPicks, picksSources, readPicksRequest } from '../_shared/catalogPicks.ts';
import {
  cacheItems, fetchWorkDescription, ISBN, type Item, lookupIsbns, MAX_ISBNS, OPENLIBRARY_WORK_ID, searchBooks,
} from '../_shared/catalogBooks.ts';
// @ts-ignore generated JS bundle, no types
import { normalizeIgdbGame, normalizeIgdbTimeToBeat } from '../_shared/mediaCatalog.generated.js';

function allowedOrigin(origin: string | null) {
  if (!origin) return 'https://app.theplot.tv';
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) return origin;
    if (hostname === 'theplot.tv' || hostname.endsWith('.theplot.tv')) return origin;
    if (protocol === 'https:' && hostname.endsWith('.plot-5wr.pages.dev')) return origin;
  } catch { /* use canonical origin */ }
  return 'https://app.theplot.tv';
}

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': allowedOrigin(origin),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

function json(body: unknown, origin: string | null, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
}

const LIMIT = 10;
const TIMEOUT_MS = 5000;
// A search slower than this logs how long each step took.
const SLOW_SEARCH_MS = 3000;
// How long a typed search waits for any one source. A search answers when its
// slowest source does, and Open Library takes about 10 seconds to give up on
// some searches made of very common words ("of the", "the the": 503 after
// 10.6 s, 31 Dec 2026). Past this the source is reported in `failed`, like one
// that is down, and the others go out. An ISBN lookup (an import, nobody
// watching) is not held to it.
const SOURCE_WAIT_MS = 6000;
const KINDS = ['book', 'audiobook', 'game', 'anime', 'manga'] as const;
type Kind = typeof KINDS[number];

// The Twitch app token lasts weeks; keep it for the life of the isolate.
let igdbToken: { value: string; expiresAt: number } | null = null;

async function igdbAccessToken(clientId: string, clientSecret: string): Promise<string> {
  if (igdbToken && igdbToken.expiresAt > Date.now() + 60_000) return igdbToken.value;
  const res = await fetch(
    `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`,
    { method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`twitch token ${res.status}`);
  const body = await res.json();
  igdbToken = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in || 0) * 1000 };
  return body.access_token;
}

const IGDB_GAME_FIELDS = 'fields name,summary,first_release_date,cover.image_id,genres.name,platforms.name,'
  + 'involved_companies.company.name,involved_companies.developer,involved_companies.publisher,total_rating_count';
// Not games in their own right: an edition of another game (version_parent),
// and add-on content, mods, packs and updates (game_type 1, 5, 13, 14). On
// 14 Dec 2026 they were 9 of the 10 results for "minecraft".
const IGDB_GAMES_ONLY = 'version_parent = null & game_type != (1,5,13,14)';
/** How many of the ten results the best-known matches may take. */
const RATED_SHARE = 7;

// deno-lint-ignore no-explicit-any
async function igdbGames(clientId: string, token: string, query: string): Promise<any[]> {
  const res = await fetch('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: { 'Client-ID': clientId, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
    body: query,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401) igdbToken = null; // expired or revoked: fetch a new one next time
  if (!res.ok) throw new Error(`igdb ${res.status}`);
  const body = await res.json();
  return Array.isArray(body) ? body : [];
}

/**
 * The last answers IGDB gave, kept in this worker's memory for ten minutes.
 * A search costs IGDB two requests (see askIgdb) and the box searches as you
 * type, so the same words arrive again and again: a repeat is answered from
 * here and costs IGDB nothing. IGDB's multiquery endpoint cannot merge the two
 * instead: tried 15 Dec 2026, any block that uses `search` comes back empty.
 * A failed search is never kept (retryAfterMs 0: the next one asks again).
 */
const gameSearches = createLoadingCache<Item[]>({
  name: 'igdb_search', ttlMs: 10 * 60_000, maxStaleMs: 0, retryAfterMs: 0, loadTimeoutMs: TIMEOUT_MS * 3, maxEntries: 300,
});

async function searchGames(q: string): Promise<Item[]> {
  // IGDB's query language: a quoted string. Strip quotes and backslashes so the
  // caller cannot break out of it; `*` is its wildcard inside a `~` match.
  const safe = q.replace(/["\\*]/g, ' ').trim();
  let reason: unknown;
  const hit = await gameSearches.get(safe.toLowerCase().replace(/\s+/g, ' '), () =>
    askIgdb(safe).catch((error) => { reason = error; throw error; }));
  if (!hit) throw reason ?? new Error('igdb search failed');
  // Copies, so whatever the caller adds to an item never lands in the memory.
  return hit.value.map((item) => ({ ...item }));
}

/**
 * Two questions to IGDB at once, because its text search does not know which
 * game is the well-known one: "minecraft" came back without Minecraft itself,
 * and "grand theft auto" led with a re-release and two mods.
 * - `search`: its own text match, which also knows alternative names.
 * - the most-rated games whose name contains the words.
 * The best-known come first, then the text matches fill the rest. If one of
 * the two fails the other still answers; the search fails only when both do.
 */
async function askIgdb(safe: string): Promise<Item[]> {
  const clientId = Deno.env.get('TWITCH_CLIENT_ID');
  const clientSecret = Deno.env.get('TWITCH_CLIENT_SECRET');
  if (!clientId || !clientSecret) throw new Error('igdb not configured');
  const token = await igdbAccessToken(clientId, clientSecret);
  const [text, rated] = await Promise.allSettled([
    igdbGames(clientId, token, `search "${safe}"; ${IGDB_GAME_FIELDS}; where ${IGDB_GAMES_ONLY}; limit ${LIMIT};`),
    igdbGames(clientId, token, `${IGDB_GAME_FIELDS}; where name ~ *"${safe}"* & total_rating_count > 0 & ${IGDB_GAMES_ONLY}; `
      + `sort total_rating_count desc; limit ${LIMIT};`),
  ]);
  if (text.status === 'rejected' && rated.status === 'rejected') throw text.reason;
  const byText = text.status === 'fulfilled' ? text.value : [];
  const byRating = rated.status === 'fulfilled' ? rated.value : [];
  const seen = new Set<number>();
  // deno-lint-ignore no-explicit-any
  const games: any[] = [];
  for (const game of [...byRating.slice(0, RATED_SHARE), ...byText, ...byRating.slice(RATED_SHARE)]) {
    if (game?.id == null || seen.has(game.id)) continue;
    seen.add(game.id);
    games.push(game);
  }
  return games.slice(0, LIMIT).map(normalizeIgdbGame).filter(Boolean);
}

/** IGDB's three "time to beat" figures for one game, in minutes. */
async function fetchTimeToBeat(igdbId: string) {
  const clientId = Deno.env.get('TWITCH_CLIENT_ID');
  const clientSecret = Deno.env.get('TWITCH_CLIENT_SECRET');
  if (!clientId || !clientSecret) throw new Error('igdb not configured');
  if (!/^\d+$/.test(igdbId)) throw new Error('not an IGDB id');
  const token = await igdbAccessToken(clientId, clientSecret);
  const res = await fetch('https://api.igdb.com/v4/game_time_to_beats', {
    method: 'POST',
    headers: { 'Client-ID': clientId, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
    body: `fields game_id,hastily,normally,completely; where game_id = ${igdbId}; limit 1;`,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401) igdbToken = null;
  if (!res.ok) throw new Error(`igdb time to beat ${res.status}`);
  const body = await res.json();
  return normalizeIgdbTimeToBeat(Array.isArray(body) ? body[0] : null);
}

/**
 * IGDB as the picks mode asks it, or null when it is not set up. The token is
 * fetched only when a query is actually sent (a memory hit sends none).
 */
function igdbForPicks() {
  const clientId = Deno.env.get('TWITCH_CLIENT_ID');
  const clientSecret = Deno.env.get('TWITCH_CLIENT_SECRET');
  if (!clientId || !clientSecret) return null;
  return {
    ask: async (query: string) => igdbGames(clientId, await igdbAccessToken(clientId, clientSecret), query),
    fields: IGDB_GAME_FIELDS,
    gamesOnly: IGDB_GAMES_ONLY,
    normalize: normalizeIgdbGame,
  };
}

const DETAIL_TTL_DAYS = 30;
const DETAIL_SELECT = '*, media_book(*), media_audiobook(*), media_game(*), media_anime(*), media_manga(*)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The `detail` request. `admit` counts one provider request for the caller
 * and says whether it may go ahead; it is asked only when a fetch is needed.
 */
// deno-lint-ignore no-explicit-any
async function itemDetail(admin: any, id: string, admit: () => Promise<boolean>, origin: string | null) {
  const { data: item, error } = await admin.from('media_items').select(DETAIL_SELECT).eq('id', id).maybeSingle();
  if (error) {
    reportError('catalog-search', '[catalog-search] detail read failed', error.message);
    return json({ error: 'Could not read the item' }, origin, 500);
  }
  if (!item) return json({ error: 'Not found' }, origin, 404);
  const fetchedAt = item.details_fetched_at ? new Date(item.details_fetched_at).getTime() : 0;
  if (Date.now() - fetchedAt < DETAIL_TTL_DAYS * 86_400_000) return json({ item, failed: [] }, origin);

  // Everything that can be settled without a provider request is settled
  // before the caller's allowance is touched.
  const now = new Date().toISOString();
  const stamp = () => admin.from('media_items').update({ details_fetched_at: now }).eq('id', id);
  const book = item.source === 'openlibrary';
  const game = item.source === 'igdb';
  const audiobook = item.source === 'hardcover';
  // A source with nothing more to fetch (or none this function knows).
  if (!book && !game && !audiobook) return json({ item, failed: [] }, origin);
  // An id no provider would answer for will never work: record that it was
  // checked, so it is not tried again on every open.
  const usable = book ? OPENLIBRARY_WORK_ID.test(item.source_id)
    : audiobook ? HARDCOVER_ID.test(item.source_id)
    : /^\d+$/.test(item.source_id);
  if (!usable) {
    await stamp();
    return json({ item, failed: [] }, origin);
  }
  // Not set up yet: nothing to spend a request on.
  if (game && !(Deno.env.get('TWITCH_CLIENT_ID') && Deno.env.get('TWITCH_CLIENT_SECRET'))) {
    return json({ item, failed: ['game'] }, origin);
  }
  if (audiobook && !hardcoverConfigured()) return json({ item, failed: ['audiobook'] }, origin);
  if (!(await admit())) return json({ item, failed: [], rateLimited: true }, origin);

  try {
    if (audiobook) {
      // Only what Hardcover gave: an answer without narrators or a length (or
      // a book Hardcover no longer has) must not blank what is stored.
      const detail = await fetchAudiobookDetail(item.source_id);
      const facts = {
        ...(detail?.narrators.length ? { narrators: detail.narrators } : {}),
        ...(detail?.lengthMinutes != null ? { length_min: detail.lengthMinutes } : {}),
        ...(detail?.asin ? { asin: detail.asin } : {}),
        ...(detail?.abridged != null ? { abridged: detail.abridged } : {}),
      };
      if (Object.keys(facts).length) {
        const { error: audioError } = await admin.from('media_audiobook')
          .upsert({ media_item_id: id, ...facts }, { onConflict: 'media_item_id' });
        if (audioError) throw new Error(audioError.message);
      }
      const { error: writeError } = await admin.from('media_items')
        .update({ ...(detail?.description && !item.description ? { description: detail.description } : {}), details_fetched_at: now })
        .eq('id', id);
      if (writeError) throw new Error(writeError.message);
    } else if (book) {
      // No description (or the work is gone) keeps whatever is stored; the
      // timestamp alone records that it was checked.
      const description = await fetchWorkDescription(item.source_id);
      const { error: writeError } = await admin.from('media_items')
        .update({ ...(description ? { description } : {}), details_fetched_at: now }).eq('id', id);
      if (writeError) throw new Error(writeError.message);
    } else {
      const time = await fetchTimeToBeat(item.source_id);
      // Only the figures IGDB gave: a refresh that comes back empty must not
      // blank what an earlier one stored.
      const figures = {
        ...(time.mainMinutes != null ? { time_to_beat_main_min: time.mainMinutes } : {}),
        ...(time.extrasMinutes != null ? { time_to_beat_extras_min: time.extrasMinutes } : {}),
        ...(time.completeMinutes != null ? { time_to_beat_complete_min: time.completeMinutes } : {}),
      };
      if (Object.keys(figures).length) {
        const { error: gameError } = await admin.from('media_game')
          .upsert({ media_item_id: id, ...figures }, { onConflict: 'media_item_id' });
        if (gameError) throw new Error(gameError.message);
      }
      const { error: writeError } = await stamp();
      if (writeError) throw new Error(writeError.message);
    }
  } catch (reason) {
    // Not marked as fetched, so a later open tries again.
    reportError('catalog-search', `[catalog-search] ${item.kind} detail failed`, String(reason));
    return json({ item, failed: [item.kind] }, origin);
  }
  const { data: fresh } = await admin.from('media_items').select(DETAIL_SELECT).eq('id', id).maybeSingle();
  return json({ item: fresh ?? item, failed: [] }, origin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, origin, 405);
  if (Deno.env.get('CATALOG_SEARCH_ENABLED') !== 'true') return json({ error: 'Not available' }, origin, 503);

  const body = await req.json().catch(() => null);
  const isbnMode = Array.isArray(body?.isbns);
  const detailId = typeof body?.detail === 'string' ? body.detail : null;
  if (detailId !== null && !UUID.test(detailId)) return json({ error: 'Invalid detail' }, origin, 400);
  const linksFor = body?.alsoAs === undefined ? null : readAlsoAsSubject(body.alsoAs);
  if (body?.alsoAs !== undefined && !linksFor) return json({ error: 'Invalid alsoAs' }, origin, 400);
  const picksFor = body?.picks === undefined ? null : readPicksRequest(body.picks);
  if (body?.picks !== undefined && !picksFor) return json({ error: 'Invalid picks' }, origin, 400);
  let q = '';
  let isbns: string[] = [];
  let kinds: Kind[] = ['book'];
  if (detailId || linksFor || picksFor) {
    // Nothing else to validate.
  } else if (isbnMode) {
    isbns = [...new Set((body.isbns as unknown[]).filter((i): i is string => typeof i === 'string' && ISBN.test(i)))];
    if (!isbns.length || body.isbns.length > MAX_ISBNS) return json({ error: 'Invalid isbns' }, origin, 400);
  } else {
    q = typeof body?.q === 'string' ? body.q.trim() : '';
    if (q.length < 2 || q.length > 100) return json({ error: 'Invalid q' }, origin, 400);
    // Asked for everything: audiobooks only where Hardcover is set up. Named
    // outright without it, the kind is reported in `failed` like any other.
    const requested: unknown[] = Array.isArray(body?.kinds)
      ? body.kinds
      : KINDS.filter((k) => k !== 'audiobook' || hardcoverConfigured());
    kinds = KINDS.filter((k) => requested.includes(k));
    if (!kinds.length) return json({ error: 'Invalid kinds' }, origin, 400);
  }

  // Where the search spent its time, in milliseconds per step. Written to
  // the log only (see the end of the search), never sent to the app.
  const startedAt = Date.now();
  const steps: Record<string, number> = {};
  const timed = async <T>(step: string, work: () => Promise<T>): Promise<T> => {
    const from = Date.now();
    try {
      return await work();
    } finally {
      steps[step] = Date.now() - from;
    }
  };

  const admin = adminClient();
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: userData, error: userError } = await timed('signin', () => admin.auth.getUser(jwt));
  if (userError || !userData?.user) return json({ error: 'Sign in to search' }, origin, 401);

  // Counted before any provider request. An unreadable count refuses the
  // request: letting it through would make the limit optional exactly when
  // the database is struggling.
  const admit = async () => {
    const { data: admitted, error: quotaError } = await admin.rpc('admit_catalog_search_request', {
      p_user_id: userData.user.id,
    });
    if (quotaError) reportError('catalog-search', '[catalog-search] quota check failed', quotaError.message);
    return !quotaError && Boolean(admitted);
  };
  if (detailId) return itemDetail(admin, detailId, admit, origin);
  if (linksFor) {
    const { notFound, ...answer } = await alsoAs(admin, linksFor, admit, { igdb: igdbForPicks() });
    return notFound ? json({ error: 'Not found' }, origin, 404) : json(answer, origin);
  }
  if (picksFor) return json(await collectPicks(picksFor, picksSources(admin, admit, igdbForPicks())), origin);
  if (!(await timed('quota', admit))) {
    return json({ results: [], failed: [], rateLimited: true, ...(isbnMode ? { matches: {} } : {}) }, origin);
  }

  const searches: Record<Kind, () => Promise<Item[]>> = {
    // What Open Library lacks about a book (cover, description, year) is
    // filled from Hardcover's record of the same book.
    book: async () => {
      if (isbnMode) return lookupIsbns(isbns);
      const found = await fillFromHardcover(q, await searchBooks(q));
      return hostCovers(admin, found, 'catalog-search');
    },
    // Only covers Plot holds go out; the missing ones are copied after the answer.
    audiobook: async () => {
      const found = await searchAudiobooks(q);
      return timed('covers', () => hostCovers(admin, found, 'catalog-search'));
    },
    game: () => searchGames(q),
    anime: () => searchAnilist('anime', q),
    manga: () => searchAnilist('manga', q),
  };
  // An ISBN lookup waits for its answer; a typed search gives a source SOURCE_WAIT_MS.
  const waitFor = (k: Kind): Promise<Item[]> => {
    const answer = timed(k, searches[k]);
    return isbnMode ? answer : withinMs(answer, SOURCE_WAIT_MS, () => { steps[k] = SOURCE_WAIT_MS; });
  };
  const settled = await Promise.allSettled(kinds.map(waitFor));
  const failed: string[] = [];
  let items: Item[] = [];
  settled.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') {
      items = items.concat(outcome.value);
    } else {
      failed.push(kinds[index]);
      reportError('catalog-search', `[catalog-search] ${kinds[index]} search failed`, String(outcome.reason));
    }
  });

  const cached = await timed('save', () => cacheItems(admin, items, 'catalog-search'));
  // Every search says which step it waited on: each source (`audiobook`
  // includes `covers`), then saving. One that took SLOW_SEARCH_MS is a
  // warning, so slow ones can be picked out. A search should answer in a
  // second or two. No search text and no account is written.
  const total = Date.now() - startedAt;
  const parts = Object.entries({ ...steps }).map(([step, ms]) => `${step}=${ms}`).join(' ');
  const line = `total=${total} ${parts} items=${items.length} failed=${failed.join(',') || 'none'}`;
  if (total >= SLOW_SEARCH_MS) console.warn(`[catalog-search] slow search ${line}`);
  else console.log(`[catalog-search] search ${line}`);
  if (!isbnMode) return json({ results: cached, failed }, origin);

  // Without catalog ids nothing can be matched. Say the lookup failed, so the
  // import retries these ISBNs later instead of reporting "no such book".
  if (cached.some((i: Item) => !i.id) && !failed.includes('book')) failed.push('book');

  const matches: Record<string, string> = {};
  const results = cached.map(({ matchedIsbns, ...item }: Item) => {
    if (item.id) for (const isbn of matchedIsbns ?? []) matches[isbn] ??= item.id;
    return item;
  });
  return json({ results, matches, failed }, origin);
});
