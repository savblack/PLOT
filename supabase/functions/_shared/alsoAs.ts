/**
 * "Also as": the movies and shows made from a book, and the books behind a
 * movie or show. Used by catalog-search (`alsoAs`).
 *
 * Where the links come from: Wikidata's "based on" statements, read through
 * its public query service. A book is found by its Open Library work id and a
 * movie or show by its TMDB id, both of which Wikidata records. A screen
 * adaptation of a *series* ("Game of Thrones", from "A Song of Ice and Fire")
 * counts for each book in that series.
 *
 * Wikidata is publicly editable, so nothing from it is shown unchecked:
 * - a TMDB id from Wikidata is only ever used to ask TMDB for that title.
 *   The link is kept when TMDB's own record agrees with what Wikidata
 *   described, and what is stored is TMDB's id, title and poster
 *   (confirmTmdbLink in packages/core/mediaCatalog.js);
 * - the other way round, the app's TMDB id is looked up in Wikidata. The
 *   entry that carries it counts only when TMDB's record for that id matches
 *   the entry (same check), so a planted id cannot attach books to a title.
 *   A movie or show also gets the other movies and shows made from the same
 *   book (a remake, a miniseries), each checked against TMDB the same way;
 * - an Open Library id from Wikidata is only used to ask Open Library for
 *   that work, and the book is linked only when Open Library's title for it
 *   is a name Wikidata has for the work, in any language (wikidataWorkNames): Wikidata's entry
 *   for a novel has carried its sequel's id. An id Open Library has merged
 *   into another work is followed to that work. The book then goes into the
 *   catalog like any search result;
 * - a movie or show Plot treats as adult (adultTitleReason) is never linked
 *   to, and never gets links of its own.
 *
 * A book and its audiobook are linked too, when the request asks (`formats`)
 * and the catalog already holds both: the same title and an author in common
 * (sameWorkOtherFormat). That costs one catalog read and no request to any
 * source, so it is worked out on every open and never stored: an audiobook
 * somebody searches for tomorrow is linked tomorrow.
 *
 * `formats` also carries the links across that pair. An audiobook comes from
 * Hardcover, which Wikidata cannot be asked about, so it gets the movies and
 * shows of the book it was matched to. A movie or show gets, after each of
 * its books, that book's audiobook.
 *
 * Games work the same way (`kinds: ['game']` on the request, so an app that
 * cannot draw a game link never gets one). Wikidata records a game's IGDB
 * page by its slug. A game Wikidata links to a book, movie or show is only
 * ever used to ask IGDB for that slug, and is kept when IGDB's own name for
 * the game is one Wikidata gave (confirmIgdbLink); what is stored is IGDB's.
 * The other way round, a game's page asks IGDB for its slug, and the
 * Wikidata entry carrying it counts only when it has IGDB's name
 * (wikidataGameSources). Only "based on" counts: sharing a franchise does not.
 *
 * Anime and manga (`kinds: ['anime', 'manga']` on the request) are linked
 * by AniList's own relations, which are exact: a manga's anime, an anime's
 * manga or light novel. Plot hides an AniList anime in search when TMDB has
 * the same show, so a manga's anime opens as the TMDB title whenever one can
 * be proved: Wikidata says which TMDB title an AniList anime is (on the
 * anime's own entry, or the series it is a season of), and the link is kept
 * only when TMDB's record agrees with AniList's (confirmAnimeOnTmdb).
 * Otherwise it opens AniList's own entry. The other way round, a movie's or
 * show's page asks Wikidata which AniList anime it is, keeps the ones that
 * pass the same check, and links their manga.
 *
 * Answers are kept in media_also_as (20261206130000) for ALSO_AS_TTL_DAYS,
 * "no links" included, so a title is looked up once however often it is
 * opened. Only a lookup that reaches Wikidata is counted against the caller's
 * allowance.
 */
import { reportError } from './posthogLog.ts';
import { adultTitleReason, tmdbKeywordNames } from './adultTitles.js';
import { cacheItems, type Item, lookupWorks, OPENLIBRARY_WORK_ID, userAgent } from './catalogBooks.ts';
import { anilistOtherMedia } from './catalogAnilist.ts';
import {
  ALSO_AS_MAX, confirmAnimeOnTmdb, confirmIgdbLink, confirmTmdbLink, IGDB_SLUG, sameAnimeName, sameGameName, sameWorkOtherFormat,
  wikidataAnimeScreens, wikidataBookWorks, wikidataGameClaims, wikidataGameSources, wikidataOtherScreenClaims,
  wikidataRowIsTmdbTitle, wikidataScreenAnime, wikidataScreenClaims, wikidataWorkNames,
  // @ts-ignore generated JS bundle, no types
} from './mediaCatalog.generated.js';

const ALSO_AS_TTL_DAYS = 30;
// What a stored answer holds. 2 added games (20261231100000), 3 a movie's
// or show's other screen versions and 4 an anime's manga: an answer stored
// before any of them is worked out again, or it would lack them for a month.
const ALSO_AS_VERSION = 4;
// An answer below that version (stored before one of those, or worked out
// while IGDB or AniList could not be asked) is kept this long, then tried again.
const OLDER_ANSWER_TTL_DAYS = 1;
const TIMEOUT_MS = 8000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the app says it can draw: the other format, and game, anime and manga links. */
type Draws = { formats?: boolean; games?: boolean; anime?: boolean; manga?: boolean };

export type AlsoAsSubject =
  | ({ kind: 'movie' | 'tv'; tmdbId: number } & Draws)
  // `book` means "a catalog item, by its id": a book, an audiobook, a game, an anime or a manga.
  | ({ kind: 'book'; id: string } & Draws);

/**
 * IGDB as this module asks it (catalog-search's igdbForPicks), or null when
 * it is not set up: then no game is linked, and a game has no links.
 */
// deno-lint-ignore no-explicit-any
export type Igdb = { ask: (query: string) => Promise<any[]>; fields: string; gamesOnly: string } | null;

/** The sources a lookup may ask. `tmdbKey` is the function secret TMDB_API_KEY unless given (tests give one). */
export type AlsoAsSources = { igdb?: Igdb; tmdbKey?: string };

// P8729 is the AniList anime id. It sits on the anime's own entry, which for a
// show is often one season; the TMDB id is then on the series that season is
// part of (P179, P361). `own` says which of the two a row is.
const screensOfAnimeQuery = (ids: number[]) => `SELECT ?anilist ?movie ?tv ?own WHERE {
  VALUES ?anilist { ${ids.map((id) => `"${id}"`).join(' ')} }
  ?x wdt:P8729 ?anilist. ?x (wdt:P179|wdt:P361)? ?s.
  OPTIONAL { ?s wdt:P4947 ?movie } OPTIONAL { ?s wdt:P4983 ?tv }
  FILTER(BOUND(?movie) || BOUND(?tv))
  BIND(?x = ?s AS ?own)
} LIMIT 80`;

const animeOfScreenQuery = (kind: 'movie' | 'tv', tmdbId: number) => `SELECT DISTINCT ?anilist WHERE {
  ?s wdt:${kind === 'movie' ? 'P4947' : 'P4983'} "${tmdbId}".
  ?x (wdt:P179|wdt:P361)? ?s. ?x wdt:P8729 ?anilist.
} LIMIT 40`;

/** The request's `alsoAs` value as a subject, or null when it is not one. */
export function readAlsoAsSubject(raw: unknown): AlsoAsSubject | null {
  // deno-lint-ignore no-explicit-any
  const value = raw as any;
  if (!value || typeof value !== 'object') return null;
  // What the app says it can draw: the other format, and game, anime and manga links.
  const kinds: unknown[] = Array.isArray(value.kinds) ? value.kinds : [];
  const extras = {
    ...(value.formats === true ? { formats: true } : {}),
    ...(kinds.includes('game') ? { games: true } : {}),
    ...(kinds.includes('anime') ? { anime: true } : {}),
    ...(kinds.includes('manga') ? { manga: true } : {}),
  };
  if (value.kind === 'book') {
    if (typeof value.id !== 'string' || !UUID.test(value.id)) return null;
    return { kind: 'book', id: value.id, ...extras };
  }
  if (value.kind === 'movie' || value.kind === 'tv') {
    const tmdbId = value.tmdbId;
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || tmdbId >= 1_000_000_000) return null;
    return { kind: value.kind, tmdbId, ...extras };
  }
  return null;
}

// deno-lint-ignore no-explicit-any
async function wikidata(query: string): Promise<any[]> {
  const res = await fetch(`https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`, {
    headers: { 'User-Agent': userAgent(), Accept: 'application/sparql-results+json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`wikidata ${res.status}`);
  const body = await res.json();
  return Array.isArray(body?.results?.bindings) ? body.results.bindings : [];
}

// P648 Open Library ID, P144 based on, P179 part of the series, P4947 TMDB
// movie ID, P4983 TMDB TV series ID, P577 publication date, P580 start time.
// `olid` and `tmdbId` are checked by the callers before they are put in.
// `workNames` is every name Wikidata has for the book that carries the id, so
// the catalog's own title for that id can be checked against it.
const WORK_NAMES = (work: string) => `OPTIONAL { { ${work} rdfs:label ?wn } UNION { ${work} skos:altLabel ?wn FILTER(LANG(?wn) = "en") } UNION { ${work} wdt:P1476 ?wn } }`;

const screenQuery = (olid: string) => `SELECT ?adapt (SAMPLE(?label) AS ?title) (SAMPLE(?m) AS ?movie) (SAMPLE(?t) AS ?tv) (MIN(?date) AS ?first) (GROUP_CONCAT(DISTINCT STR(?wn); separator="|") AS ?workNames) WHERE {
  ?work wdt:P648 "${olid}".
  ${WORK_NAMES('?work')}
  { ?adapt wdt:P144 ?work } UNION { ?work wdt:P179 ?series. ?adapt wdt:P144 ?series }
  OPTIONAL { ?adapt wdt:P4947 ?m } OPTIONAL { ?adapt wdt:P4983 ?t }
  FILTER(BOUND(?m) || BOUND(?t))
  OPTIONAL { ?adapt rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul")) }
  OPTIONAL { ?adapt wdt:P577 ?date } OPTIONAL { ?adapt wdt:P580 ?date }
} GROUP BY ?adapt LIMIT 40`;

// `workNames` is every name Wikidata has for the book (labels in any language,
// English aliases, its original title), to check Open Library's title against.
const bookQuery = (kind: 'movie' | 'tv', tmdbId: number) => `SELECT ?adapt ?work ?olid (MIN(?date) AS ?first) (SAMPLE(?label) AS ?title) (MIN(?shown) AS ?released) (GROUP_CONCAT(DISTINCT STR(?wn); separator="|") AS ?workNames) WHERE {
  ?adapt wdt:${kind === 'movie' ? 'P4947' : 'P4983'} "${tmdbId}".
  { ?adapt wdt:P144 ?work } UNION { ?adapt wdt:P144 ?series. ?work wdt:P179 ?series }
  ?work wdt:P648 ?olid. FILTER(REGEX(?olid, "^OL[0-9]+W$"))
  OPTIONAL { ?work wdt:P577 ?date }
  OPTIONAL { { ?work rdfs:label ?wn } UNION { ?work skos:altLabel ?wn FILTER(LANG(?wn) = "en") } UNION { ?work wdt:P1476 ?wn } }
  OPTIONAL { ?adapt rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul")) }
  OPTIONAL { ?adapt wdt:P577 ?shown } OPTIONAL { ?adapt wdt:P580 ?shown }
} GROUP BY ?adapt ?work ?olid LIMIT 80`;

// The other movies and shows made from the very book this one was made from
// (a remake, a miniseries). The book must be one Open Library knows, and it
// must be the same book: sharing a series does not count. `subject` and
// `released` describe the entry that carries the TMDB id, as below.
const otherScreensQuery = (kind: 'movie' | 'tv', tmdbId: number) => `SELECT ?adapt (SAMPLE(?label) AS ?title) (SAMPLE(?m) AS ?movie) (SAMPLE(?t) AS ?tv) (MIN(?date) AS ?first) (SAMPLE(?xl) AS ?subject) (MIN(?shown) AS ?released) WHERE {
  ?x wdt:${kind === 'movie' ? 'P4947' : 'P4983'} "${tmdbId}".
  ?x wdt:P144 ?work. ?work wdt:P648 ?o. FILTER(REGEX(?o, "^OL[0-9]+W$"))
  ?adapt wdt:P144 ?work. FILTER(?adapt != ?x)
  OPTIONAL { ?adapt wdt:P4947 ?m } OPTIONAL { ?adapt wdt:P4983 ?t }
  FILTER(BOUND(?m) || BOUND(?t))
  OPTIONAL { ?adapt rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul")) }
  OPTIONAL { ?adapt wdt:P577 ?date } OPTIONAL { ?adapt wdt:P580 ?date }
  OPTIONAL { ?x rdfs:label ?xl FILTER(LANG(?xl) IN ("en", "mul")) }
  OPTIONAL { ?x wdt:P577 ?shown } OPTIONAL { ?x wdt:P580 ?shown }
} GROUP BY ?adapt LIMIT 40`;

// P5794 is the game's IGDB slug. Games linked to a title either way round:
// made from it, or what it was made from. The game's English aliases come
// too, because IGDB often uses one ("Sorcerer's Stone").
const GAME_NAMES = `OPTIONAL { ?game rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul")) }
  OPTIONAL { ?game skos:altLabel ?alias FILTER(LANG(?alias) = "en") }
  OPTIONAL { ?game wdt:P577 ?date }`;

const gamesOfBookQuery = (olid: string) => `SELECT ?game (SAMPLE(?label) AS ?title) (GROUP_CONCAT(DISTINCT ?alias; separator="|") AS ?aliases) (SAMPLE(?slug) AS ?igdb) (MIN(?date) AS ?first) (GROUP_CONCAT(DISTINCT STR(?wn); separator="|") AS ?workNames) WHERE {
  ?x wdt:P648 "${olid}".
  ${WORK_NAMES('?x')}
  { ?game wdt:P144 ?x } UNION { ?x wdt:P144 ?game } UNION { ?x wdt:P179 ?series. ?game wdt:P144 ?series }
  ?game wdt:P5794 ?slug.
  ${GAME_NAMES}
} GROUP BY ?game LIMIT 40`;

// `subject` and `released` describe the entry that carries the TMDB id, so it
// can be checked against TMDB's record (wikidataRowIsTmdbTitle).
const gamesOfScreenQuery = (kind: 'movie' | 'tv', tmdbId: number) => `SELECT ?game (SAMPLE(?label) AS ?title) (GROUP_CONCAT(DISTINCT ?alias; separator="|") AS ?aliases) (SAMPLE(?slug) AS ?igdb) (MIN(?date) AS ?first) (SAMPLE(?xl) AS ?subject) (MIN(?shown) AS ?released) WHERE {
  ?x wdt:${kind === 'movie' ? 'P4947' : 'P4983'} "${tmdbId}".
  { ?game wdt:P144 ?x } UNION { ?x wdt:P144 ?game } UNION { ?x wdt:P179 ?series. ?game wdt:P144 ?series }
  ?game wdt:P5794 ?slug.
  ${GAME_NAMES}
  OPTIONAL { ?x rdfs:label ?xl FILTER(LANG(?xl) IN ("en", "mul")) }
  OPTIONAL { ?x wdt:P577 ?shown } OPTIONAL { ?x wdt:P580 ?shown }
} GROUP BY ?game LIMIT 40`;

// What a game is based on (each book of a series it is based on, too) and
// what was made from it: movies, shows and Open Library works.
const gameSourcesQuery = (slug: string) => `SELECT ?other (SAMPLE(?gl) AS ?gameTitle) (GROUP_CONCAT(DISTINCT ?ga; separator="|") AS ?gameAliases) (SAMPLE(?label) AS ?title) (GROUP_CONCAT(DISTINCT STR(?on); separator="|") AS ?names) (SAMPLE(?m) AS ?movie) (SAMPLE(?t) AS ?tv) (SAMPLE(?o) AS ?olid) (MIN(?date) AS ?first) WHERE {
  ?game wdt:P5794 "${slug}".
  { ?game wdt:P144 ?other } UNION { ?other wdt:P144 ?game } UNION { ?game wdt:P144 ?series. ?other wdt:P179 ?series }
  OPTIONAL { ?other wdt:P4947 ?m } OPTIONAL { ?other wdt:P4983 ?t }
  OPTIONAL { ?other wdt:P648 ?o FILTER(REGEX(?o, "^OL[0-9]+W$")) }
  FILTER(BOUND(?m) || BOUND(?t) || BOUND(?o))
  OPTIONAL { ?game rdfs:label ?gl FILTER(LANG(?gl) IN ("en", "mul")) }
  OPTIONAL { ?game skos:altLabel ?ga FILTER(LANG(?ga) = "en") }
  OPTIONAL { ?other rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul")) }
  OPTIONAL { ?other wdt:P648 ?held. { ?other rdfs:label ?on } UNION { ?other skos:altLabel ?on FILTER(LANG(?on) = "en") } UNION { ?other wdt:P1476 ?on } }
  OPTIONAL { ?other wdt:P577 ?date } OPTIONAL { ?other wdt:P580 ?date }
} GROUP BY ?other LIMIT 60`;

/**
 * TMDB's record for one id, with its keywords. Null when TMDB has no such
 * title, or when Plot treats it as adult.
 */
// deno-lint-ignore no-explicit-any
async function tmdbTitle(kind: 'movie' | 'tv', tmdbId: number, key: string): Promise<any | null> {
  let res: Response;
  try {
    res = await fetch(
      `https://api.themoviedb.org/3/${kind}/${tmdbId}?api_key=${encodeURIComponent(key)}&language=en-US&append_to_response=keywords`,
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
  } catch {
    // The runtime's own message quotes the URL, key included. Never pass it on.
    throw new Error(`tmdb ${kind} unreachable`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`tmdb ${kind} ${res.status}`);
  const body = await res.json();
  const adult = adultTitleReason({ type: kind, id: tmdbId, adult: body?.adult === true, keywords: tmdbKeywordNames(body) });
  return adult ? null : body;
}

// deno-lint-ignore no-explicit-any
async function confirmedScreens(claims: any[], tmdbKey: string) {
  // deno-lint-ignore no-explicit-any
  const checked = await Promise.all(claims.map(async (claim: any) =>
    confirmTmdbLink(claim, await tmdbTitle(claim.kind, claim.tmdbId, tmdbKey))));
  return checked.filter(Boolean);
}

/**
 * The id Open Library now uses for a work its search did not return: the work
 * it was merged into (followed for a few hops), the id itself when it is
 * still a work there, or null when Open Library has nothing under it.
 */
async function currentWorkId(olid: string): Promise<string | null> {
  let id = olid;
  for (let hop = 0; hop < 4; hop += 1) {
    const res = await fetch(`https://openlibrary.org/works/${id}.json`, {
      headers: { 'User-Agent': userAgent() }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`openlibrary work ${res.status}`);
    const body = await res.json();
    if (body?.type?.key !== '/type/redirect') return body?.type?.key === '/type/work' ? id : null;
    const to = String(body?.location ?? '').replace(/^\/works\//, '');
    if (!OPENLIBRARY_WORK_ID.test(to) || to === id) return null;
    id = to;
  }
  return null;
}

// deno-lint-ignore no-explicit-any
async function heldBooks(admin: any, olids: string[]) {
  // deno-lint-ignore no-explicit-any
  const byOlid = new Map<string, any>();
  if (!olids.length) return byOlid;
  const { data: held, error } = await admin.from('media_items')
    .select('id, source_id, title, year, cover_url, creators').eq('source', 'openlibrary').in('source_id', olids);
  if (error) throw new Error(`catalog read failed: ${error.message}`);
  // deno-lint-ignore no-explicit-any
  for (const r of (held ?? []) as any[]) {
    byOlid.set(r.source_id, { kind: 'book', id: r.id, title: r.title, year: r.year, coverUrl: r.cover_url, creators: r.creators ?? [] });
  }
  return byOlid;
}

/**
 * Open Library works as links to their catalog items, in the order given.
 * `names` is what Wikidata calls each work (wikidataWorkNames): a work is
 * linked only when Open Library's title for it is one of those names.
 */
// deno-lint-ignore no-explicit-any
async function booksFor(admin: any, olids: string[], names: Record<string, string[]>) {
  if (!olids.length) return [];
  // Books the catalog already holds need no request: Open Library is the
  // slowest source here, and a book somebody has searched for is already in.
  const byOlid = await heldBooks(admin, olids);
  const keep = async (items: Item[]) => {
    const cached = await cacheItems(admin, items, 'catalog-search');
    // Without a catalog id there is nothing to open. Fail, so it is tried again.
    if (cached.some((i: Item) => !i.id)) throw new Error('catalog write failed');
    for (const i of cached) {
      byOlid.set(i.sourceId, { kind: 'book', id: i.id, title: i.title, year: i.year, coverUrl: i.coverUrl, creators: i.creators });
    }
  };
  // Asked id -> the id Open Library merged it into.
  const moved = new Map<string, string>();
  const missing = olids.filter((o: string) => !byOlid.has(o));
  if (missing.length) {
    const found = await lookupWorks(missing);
    await keep(found);
    const lost = missing.filter((o: string) => !byOlid.has(o));
    const now = await Promise.all(lost.map(currentWorkId));
    // A work Open Library still has under this id, in an answer that found
    // none of them, is a search that failed quietly. Fail, so it is tried again.
    if (!found.length && now.some((id, index) => id === lost[index])) throw new Error('openlibrary returned none of the works asked for');
    lost.forEach((o: string, index: number) => { const id = now[index]; if (id && id !== o) moved.set(o, id); });
    const targets = [...new Set(moved.values())].filter((o: string) => !byOlid.has(o));
    for (const [olid, link] of await heldBooks(admin, targets)) byOlid.set(olid, link);
    const unseen = targets.filter((o: string) => !byOlid.has(o));
    if (unseen.length) await keep(await lookupWorks(unseen));
  }
  const seen = new Set<string>();
  return olids.flatMap((o: string) => {
    const link = byOlid.get(moved.get(o) ?? o);
    if (!link || seen.has(link.id) || !sameGameName(names[o], link.title)) return [];
    seen.add(link.id);
    return [link];
  });
}

/**
 * Game claims as links: IGDB is asked once for all their slugs, each answer
 * is checked against its claim, and the games that pass go into the catalog.
 */
// deno-lint-ignore no-explicit-any
async function gameLinks(admin: any, igdb: NonNullable<Igdb>, claims: any[]) {
  if (!claims.length) return [];
  // deno-lint-ignore no-explicit-any
  const slugs = claims.map((claim: any) => `"${claim.slug}"`).join(',');
  const games = await igdb.ask(`${igdb.fields},slug; where slug = (${slugs}) & ${igdb.gamesOnly}; limit ${claims.length};`);
  // deno-lint-ignore no-explicit-any
  const items = claims.map((claim: any) => confirmIgdbLink(claim, games.find((game: any) => game?.slug === claim.slug)))
    .filter(Boolean);
  const cached = await cacheItems(admin, items, 'catalog-search');
  if (cached.some((i: Item) => !i.id)) throw new Error('catalog write failed');
  return cached.map((i: Item) => ({ kind: 'game', id: i.id, title: i.title, year: i.year, coverUrl: i.coverUrl, creators: i.creators }));
}

/**
 * What a lookup found. `games` is false when an extra could not be worked out
 * (IGDB is not set up or did not answer, so no games; or AniList did not
 * answer, so no manga): the other links are still good, and the answer is
 * stored as one that is not whole yet.
 */
type Found = { links: unknown[]; games: boolean };

/** Catalog items (already written to the catalog) as links. */
const itemLinks = (items: Item[]) => items.map((i: Item) => ({ kind: i.kind, id: i.id, title: i.title, year: i.year, coverUrl: i.coverUrl, creators: i.creators }));

/** AniList items as links to their catalog items. */
// deno-lint-ignore no-explicit-any
async function anilistLinks(admin: any, items: Item[]) {
  if (!items.length) return [];
  const cached = await cacheItems(admin, items, 'catalog-search');
  // Without a catalog id there is nothing to open. Fail, so it is tried again.
  if (cached.some((i: Item) => !i.id)) throw new Error('catalog write failed');
  return itemLinks(cached);
}

/**
 * The manga behind a movie or show: Wikidata names the AniList anime it is,
 * each is kept only when TMDB's record agrees with AniList's, and AniList
 * gives their manga (oldest first). Null when AniList could not be asked:
 * manga are an extra here, like games.
 */
// deno-lint-ignore no-explicit-any
async function mangaOfScreen(admin: any, kind: 'movie' | 'tv', tmdbId: number, body: any, animeRows: any[]): Promise<unknown[] | null> {
  const ids = wikidataScreenAnime(animeRows);
  if (!ids.length) return [];
  try {
    const seen = new Set<string>();
    const manga: Item[] = [];
    for (const anime of await anilistOtherMedia(ids)) {
      if (anime.kind !== 'anime' || !confirmAnimeOnTmdb({ kind, tmdbId, names: anime.names, year: anime.year }, body)) continue;
      for (const item of anime.others) {
        if (seen.has(item.sourceId)) continue;
        seen.add(item.sourceId);
        manga.push(item);
      }
    }
    manga.sort((a: Item, b: Item) => (a.year ?? 9999) - (b.year ?? 9999));
    return await anilistLinks(admin, manga.slice(0, ALSO_AS_MAX));
  } catch (reason) {
    reportError('catalog-search', '[catalog-search] also-as manga lookup failed', String(reason));
    return null;
  }
}

/**
 * A manga's anime (oldest first): each as the TMDB title when Wikidata names
 * one and TMDB's record agrees with AniList's, else as AniList's own entry.
 * An anime's manga and light novels. `id` is AniList's.
 */
// deno-lint-ignore no-explicit-any
async function linksOfAnilist(admin: any, kind: 'anime' | 'manga', id: number, tmdbKey: string): Promise<Found> {
  const [subject] = await anilistOtherMedia([id]);
  if (!subject || subject.kind !== kind || !subject.others.length) return { links: [], games: true };
  if (kind === 'anime') return { links: await anilistLinks(admin, subject.others), games: true };

  const anilistId = (item: Item) => Number(String(item.sourceId).replace('anime:', ''));
  const claims = wikidataAnimeScreens(await wikidata(screensOfAnimeQuery(subject.others.map(anilistId)))) as Record<string, { kind: 'movie' | 'tv'; tmdbId: number }[]>;
  // One TMDB request per title, however many seasons point at it.
  // deno-lint-ignore no-explicit-any
  const asked = new Map<string, Promise<any>>();
  const record = (claim: { kind: 'movie' | 'tv'; tmdbId: number }) => {
    const key = `${claim.kind}:${claim.tmdbId}`;
    if (!asked.has(key)) asked.set(key, tmdbTitle(claim.kind, claim.tmdbId, tmdbKey));
    return asked.get(key)!;
  };
  const namesOf = (item: Item) => [item.title, ...(item.altTitles ?? [])];
  // deno-lint-ignore no-explicit-any
  const confirmed: { link: any; names: string[]; year: number | null }[] = [];
  // deno-lint-ignore no-explicit-any
  const first: any[] = await Promise.all(subject.others.map(async (item: Item) => {
    for (const claim of claims[String(anilistId(item))] ?? []) {
      const link = confirmAnimeOnTmdb({ ...claim, names: namesOf(item), year: item.year }, await record(claim));
      if (!link) continue;
      confirmed.push({ link, names: namesOf(item), year: item.year });
      return link;
    }
    return item;
  }));
  // A season Wikidata has no entry for yet is still the show an earlier
  // season was confirmed as: it has that season's name and did not start
  // before it. It must not be listed beside the show as a title of its own.
  const shown = first.map((entry) => {
    if (entry.source !== 'anilist') return entry;
    const show = confirmed.find((known) => known.link.kind === 'tv' && sameAnimeName(namesOf(entry), known.names)
      && (entry.year == null || known.year == null || entry.year >= known.year));
    return show ? show.link : entry;
  });
  const own = await anilistLinks(admin, shown.filter((entry) => entry.source === 'anilist'));
  const seen = new Set<string>();
  const links = shown.flatMap((entry) => {
    const link = entry.source === 'anilist' ? own.shift() : entry;
    const key = `${link.kind}:${link.id ?? link.tmdbId}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [link];
  });
  return { links, games: true };
}

/**
 * The games for a title, or null when they could not be worked out. Games are
 * an extra here: IGDB being down must not take a book's movies with it.
 */
// deno-lint-ignore no-explicit-any
async function gamesOrNull(igdb: Igdb, find: (igdb: NonNullable<Igdb>) => Promise<any[]>): Promise<any[] | null> {
  if (!igdb) return null;
  try {
    return await find(igdb);
  } catch (reason) {
    reportError('catalog-search', '[catalog-search] also-as games lookup failed', String(reason));
    return null;
  }
}

/**
 * A book's movies and shows (newest first), then the games made from it.
 * `title` is the catalog's title for the book, which is Open Library's: the
 * Wikidata entry carrying this Open Library id counts only when that is one
 * of its names. Wikidata's entry for a novel has carried its sequel's id,
 * which would give the sequel the novel's movies.
 */
// deno-lint-ignore no-explicit-any
async function linksOfBook(admin: any, olid: string, title: string, tmdbKey: string, igdb: Igdb): Promise<Found> {
  // deno-lint-ignore no-explicit-any
  const ofThisBook = (rows: any[]) => rows.filter((row: any) => sameGameName(String(row?.workNames?.value ?? '').split('|'), title));
  const [screens, games] = await Promise.all([
    wikidata(screenQuery(olid)).then((rows) => confirmedScreens(wikidataScreenClaims(ofThisBook(rows)), tmdbKey)),
    gamesOrNull(igdb, async (asked) => gameLinks(admin, asked, wikidataGameClaims(ofThisBook(await wikidata(gamesOfBookQuery(olid)))))),
  ]);
  return { links: [...screens, ...(games ?? [])], games: games !== null };
}

/** The manga behind a movie or show, or else its books (oldest first), its other screen versions (newest first), then its games. */
// deno-lint-ignore no-explicit-any
async function linksOfScreen(admin: any, kind: 'movie' | 'tv', tmdbId: number, tmdbKey: string, igdb: Igdb): Promise<Found> {
  const [bookRows, otherRows, animeRows, gameRows] = await Promise.all([
    wikidata(bookQuery(kind, tmdbId)),
    wikidata(otherScreensQuery(kind, tmdbId)),
    wikidata(animeOfScreenQuery(kind, tmdbId)),
    gamesOrNull(igdb, () => wikidata(gamesOfScreenQuery(kind, tmdbId))),
  ]);
  if (!bookRows.length && !animeRows.length && !gameRows?.length) return { links: [], games: gameRows !== null };
  const body = await tmdbTitle(kind, tmdbId, tmdbKey);
  const [books, manga, screens, games] = await Promise.all([
    booksFor(admin, wikidataBookWorks(bookRows, kind, tmdbId, body), wikidataWorkNames(bookRows, 'workNames') as Record<string, string[]>),
    mangaOfScreen(admin, kind, tmdbId, body, animeRows),
    // The entry carrying this TMDB id must be this title, as for its books and games.
    confirmedScreens(wikidataOtherScreenClaims(otherRows, kind, tmdbId, body), tmdbKey),
    gameRows === null ? null : gamesOrNull(igdb, (asked) =>
      // deno-lint-ignore no-explicit-any
      gameLinks(admin, asked, wikidataGameClaims(gameRows, (row: any) => wikidataRowIsTmdbTitle(row, kind, tmdbId, body)))),
  ]);
  // An anime's manga stands in for its books: what Wikidata and Open Library
  // hold for a manga is its volumes one by one ("ONE PIECE 1" to "ONE PIECE 8").
  const print = manga?.length ? manga : books;
  return { links: [...print, ...screens, ...(games ?? [])], games: games !== null && manga !== null };
}

/** What a game is based on and what was made from it: books (oldest first), then movies and shows. */
// deno-lint-ignore no-explicit-any
async function linksOfGame(admin: any, igdbId: string, tmdbKey: string, igdb: NonNullable<Igdb>): Promise<Found> {
  const [game] = await igdb.ask(`fields name,slug; where id = ${igdbId}; limit 1;`);
  const slug = String(game?.slug ?? '');
  if (slug.length > 120 || !IGDB_SLUG.test(slug)) return { links: [], games: true };
  const rows = await wikidata(gameSourcesQuery(slug));
  const { screens, olids } = wikidataGameSources(rows, game.name);
  const [books, shown] = await Promise.all([booksFor(admin, olids, wikidataWorkNames(rows) as Record<string, string[]>), confirmedScreens(screens, tmdbKey)]);
  return { links: [...books, ...shown], games: true };
}

export type AlsoAsAnswer = { links: unknown[]; failed: string[]; rateLimited?: boolean; notFound?: boolean };

type FormatItem = { id: string; kind: string; title: string; creators?: unknown };

/**
 * The other format of a book or audiobook the catalog holds: at most one,
 * the first match that has a cover, else the first. Never throws, and a
 * failed read is no link: the link is an extra.
 */
// deno-lint-ignore no-explicit-any
async function otherFormat(admin: any, item: FormatItem | null): Promise<any[]> {
  try {
    if (!item || (item.kind !== 'book' && item.kind !== 'audiobook') || typeof item.title !== 'string') return [];
    const other = item.kind === 'book' ? { kind: 'audiobook', source: 'hardcover' } : { kind: 'book', source: 'openlibrary' };
    // The title exactly, whatever its case (`ilike` with its wildcards escaped);
    // sameWorkOtherFormat then compares it and the authors properly.
    const exact = item.title.replace(/[\\%_]/g, (c: string) => `\\${c}`);
    const { data: rows } = await admin.from('media_items')
      .select('id, kind, title, year, cover_url, creators')
      .eq('kind', other.kind).eq('source', other.source).ilike('title', exact).limit(20);
    // deno-lint-ignore no-explicit-any
    const matches = (Array.isArray(rows) ? rows : []).filter((row: any) => sameWorkOtherFormat(item, row));
    // deno-lint-ignore no-explicit-any
    const best = matches.find((row: any) => row.cover_url) ?? matches[0];
    return best
      ? [{ kind: best.kind, id: best.id, title: best.title, year: best.year, coverUrl: best.cover_url, creators: best.creators ?? [] }]
      : [];
  } catch {
    return [];
  }
}

/** The catalog item with this id, as otherFormat reads it. Null when missing or unreadable. */
// deno-lint-ignore no-explicit-any
async function formatItem(admin: any, id: string): Promise<FormatItem | null> {
  try {
    const { data } = await admin.from('media_items').select('id, kind, title, creators').eq('id', id).maybeSingle();
    return data ?? null;
  } catch {
    return null;
  }
}

/**
 * The links for one subject. `admit` counts one request for the caller and
 * says whether it may go ahead; it is asked only when Wikidata is. Never
 * throws: a source that fails is named in `failed`, nothing is stored, and the
 * next open tries again. Game, anime and manga links are left out unless the
 * request said the app can draw them.
 */
// deno-lint-ignore no-explicit-any
export async function alsoAs(admin: any, subject: AlsoAsSubject, admit: () => Promise<boolean>, sources: AlsoAsSources = {}): Promise<AlsoAsAnswer> {
  const answer = await withFormats(admin, subject, admit, sources);
  const drawn = (kind: unknown) => (kind === 'game' ? subject.games : kind === 'anime' ? subject.anime : kind === 'manga' ? subject.manga : true);
  // deno-lint-ignore no-explicit-any
  return { ...answer, links: answer.links.filter((link: any) => drawn(link?.kind)) };
}

/**
 * The stored links, with the other format added when the request asked
 * (`formats`): it is one catalog read, worked out on every open. A book's
 * audiobook comes first and is there whether or not the rest could be worked
 * out; anywhere else each book is followed by its audiobook.
 */
// deno-lint-ignore no-explicit-any
async function withFormats(admin: any, subject: AlsoAsSubject, admit: () => Promise<boolean>, sources: AlsoAsSources): Promise<AlsoAsAnswer> {
  if (!subject.formats) return storedLinks(admin, subject, admit, sources);

  if (subject.kind === 'book') {
    const item = await formatItem(admin, subject.id);
    if (item?.kind === 'audiobook') {
      // Wikidata is asked about the book this audiobook was matched to.
      const [book] = await otherFormat(admin, item);
      if (!book) return { links: [], failed: [] };
      const answer = await storedLinks(admin, { kind: 'book', id: book.id }, admit, sources);
      return { ...answer, notFound: false, links: [book, ...answer.links] };
    }
    if (item?.kind === 'book') {
      const [answer, formats] = await Promise.all([storedLinks(admin, subject, admit, sources), otherFormat(admin, item)]);
      return answer.notFound ? answer : { ...answer, links: [...formats, ...answer.links] };
    }
  }

  // A movie, a show or a game: each of its books, followed by its audiobook.
  const answer = await storedLinks(admin, subject, admit, sources);
  // deno-lint-ignore no-explicit-any
  const links = answer.links as any[];
  const audio = await Promise.all(links.map((link) => otherFormat(admin, link)));
  return { ...answer, links: links.flatMap((link, index) => [link, ...audio[index]]) };
}

// deno-lint-ignore no-explicit-any
async function storedLinks(admin: any, subject: AlsoAsSubject, admit: () => Promise<boolean>, sources: AlsoAsSources): Promise<AlsoAsAnswer> {
  const igdb = sources.igdb ?? null;
  let key: string;
  let olid = '';
  let bookTitle = '';
  let igdbId = '';
  let anilist: { kind: 'anime' | 'manga'; id: number } | null = null;
  if (subject.kind === 'book') {
    const { data: item, error } = await admin.from('media_items').select('source, source_id, title').eq('id', subject.id).maybeSingle();
    if (error) {
      reportError('catalog-search', '[catalog-search] also-as item read failed', error.message);
      return { links: [], failed: ['catalog'] };
    }
    if (!item) return { links: [], failed: [], notFound: true };
    if (item.source === 'openlibrary' && OPENLIBRARY_WORK_ID.test(item.source_id)) {
      olid = item.source_id;
      bookTitle = String(item.title ?? '');
      key = `openlibrary:${olid}`;
    } else if (item.source === 'igdb' && /^\d{1,12}$/.test(item.source_id)) {
      igdbId = item.source_id;
      key = `igdb:${igdbId}`;
    } else if (item.source === 'anilist' && /^(anime|manga):\d{1,9}$/.test(item.source_id)) {
      const [kind, id] = item.source_id.split(':');
      anilist = { kind, id: Number(id) };
      key = `anilist:${item.source_id}`;
    } else {
      // Only Open Library books, IGDB games and AniList titles can be linked this way.
      return { links: [], failed: [] };
    }
  } else {
    key = `tmdb:${subject.kind}:${subject.tmdbId}`;
  }

  const { data: stored, error: readError } = await admin.from('media_also_as').select('links, fetched_at, version').eq('subject', key).maybeSingle();
  if (readError) {
    // Without the stored answer every open would go to Wikidata. Refuse instead.
    reportError('catalog-search', '[catalog-search] also-as read failed', readError.message);
    return { links: [], failed: ['catalog'] };
  }
  const fetchedAt = stored?.fetched_at ? new Date(stored.fetched_at).getTime() : 0;
  const keptDays = Number(stored?.version) >= ALSO_AS_VERSION ? ALSO_AS_TTL_DAYS : OLDER_ANSWER_TTL_DAYS;
  if (stored && Date.now() - fetchedAt < keptDays * 86_400_000) {
    return { links: Array.isArray(stored.links) ? stored.links : [], failed: [] };
  }
  const old = Array.isArray(stored?.links) ? stored.links : [];

  const tmdbKey = sources.tmdbKey ?? Deno.env.get('TMDB_API_KEY') ?? '';
  // Not set up: nothing to spend a request on.
  if (!tmdbKey) return { links: old, failed: ['tmdb'] };
  if (igdbId && !igdb) return { links: old, failed: ['game'] };
  if (!(await admit())) return { links: old, failed: [], rateLimited: true };

  let found: Found;
  try {
    if (anilist) found = await linksOfAnilist(admin, anilist.kind, anilist.id, tmdbKey);
    else if (igdbId) found = await linksOfGame(admin, igdbId, tmdbKey, igdb!);
    else if (subject.kind === 'book') found = await linksOfBook(admin, olid, bookTitle, tmdbKey, igdb);
    else found = await linksOfScreen(admin, subject.kind, subject.tmdbId, tmdbKey, igdb);
  } catch (reason) {
    reportError('catalog-search', '[catalog-search] also-as lookup failed', String(reason));
    return { links: old, failed: ['links'] };
  }
  const { links } = found;
  // Without its games the answer is stored as an older one, and tried again sooner.
  const { error: writeError } = await admin.from('media_also_as')
    .upsert({ subject: key, links, fetched_at: new Date().toISOString(), version: found.games ? ALSO_AS_VERSION : 1 }, { onConflict: 'subject' });
  // The answer is still good; it just will be looked up again next time.
  if (writeError) reportError('catalog-search', '[catalog-search] also-as write failed', writeError.message);
  return { links, failed: [] };
}
