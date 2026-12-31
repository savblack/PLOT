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
 *   the entry (same check), so a planted id cannot attach books to a title;
 * - an Open Library id from Wikidata is only used to ask Open Library for
 *   that work, which then goes into the catalog like any search result;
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
 * Answers are kept in media_also_as (20261206130000) for ALSO_AS_TTL_DAYS,
 * "no links" included, so a title is looked up once however often it is
 * opened. Only a lookup that reaches Wikidata is counted against the caller's
 * allowance.
 */
import { reportError } from './posthogLog.ts';
import { adultTitleReason, tmdbKeywordNames } from './adultTitles.js';
import { cacheItems, type Item, lookupWorks, OPENLIBRARY_WORK_ID, userAgent } from './catalogBooks.ts';
// @ts-ignore generated JS bundle, no types
import { confirmTmdbLink, sameWorkOtherFormat, wikidataBookWorks, wikidataScreenClaims } from './mediaCatalog.generated.js';

const ALSO_AS_TTL_DAYS = 30;
const TIMEOUT_MS = 8000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AlsoAsSubject =
  | { kind: 'movie' | 'tv'; tmdbId: number; formats?: boolean }
  // `book` means "a catalog item, by its id": a book or an audiobook.
  | { kind: 'book'; id: string; formats?: boolean };

/** The request's `alsoAs` value as a subject, or null when it is not one. */
export function readAlsoAsSubject(raw: unknown): AlsoAsSubject | null {
  // deno-lint-ignore no-explicit-any
  const value = raw as any;
  if (!value || typeof value !== 'object') return null;
  if (value.kind === 'book') {
    if (typeof value.id !== 'string' || !UUID.test(value.id)) return null;
    return value.formats === true ? { kind: 'book', id: value.id, formats: true } : { kind: 'book', id: value.id };
  }
  if (value.kind === 'movie' || value.kind === 'tv') {
    const tmdbId = value.tmdbId;
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || tmdbId >= 1_000_000_000) return null;
    return value.formats === true ? { kind: value.kind, tmdbId, formats: true } : { kind: value.kind, tmdbId };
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
const screenQuery = (olid: string) => `SELECT ?adapt (SAMPLE(?label) AS ?title) (SAMPLE(?m) AS ?movie) (SAMPLE(?t) AS ?tv) (MIN(?date) AS ?first) WHERE {
  ?work wdt:P648 "${olid}".
  { ?adapt wdt:P144 ?work } UNION { ?work wdt:P179 ?series. ?adapt wdt:P144 ?series }
  OPTIONAL { ?adapt wdt:P4947 ?m } OPTIONAL { ?adapt wdt:P4983 ?t }
  FILTER(BOUND(?m) || BOUND(?t))
  OPTIONAL { ?adapt rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul")) }
  OPTIONAL { ?adapt wdt:P577 ?date } OPTIONAL { ?adapt wdt:P580 ?date }
} GROUP BY ?adapt LIMIT 40`;

const bookQuery = (kind: 'movie' | 'tv', tmdbId: number) => `SELECT ?adapt ?work (SAMPLE(?o) AS ?olid) (MIN(?date) AS ?first) (SAMPLE(?label) AS ?title) (MIN(?shown) AS ?released) WHERE {
  ?adapt wdt:${kind === 'movie' ? 'P4947' : 'P4983'} "${tmdbId}".
  { ?adapt wdt:P144 ?work } UNION { ?adapt wdt:P144 ?series. ?work wdt:P179 ?series }
  ?work wdt:P648 ?o. FILTER(REGEX(?o, "^OL[0-9]+W$"))
  OPTIONAL { ?work wdt:P577 ?date }
  OPTIONAL { ?adapt rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul")) }
  OPTIONAL { ?adapt wdt:P577 ?shown } OPTIONAL { ?adapt wdt:P580 ?shown }
} GROUP BY ?adapt ?work LIMIT 60`;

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

async function screenLinks(olid: string, tmdbKey: string) {
  const claims = wikidataScreenClaims(await wikidata(screenQuery(olid)));
  // deno-lint-ignore no-explicit-any
  const checked = await Promise.all(claims.map(async (claim: any) =>
    confirmTmdbLink(claim, await tmdbTitle(claim.kind, claim.tmdbId, tmdbKey))));
  return checked.filter(Boolean);
}

// deno-lint-ignore no-explicit-any
async function bookLinks(admin: any, kind: 'movie' | 'tv', tmdbId: number, tmdbKey: string) {
  const rows = await wikidata(bookQuery(kind, tmdbId));
  if (!rows.length) return [];
  const olids = wikidataBookWorks(rows, kind, tmdbId, await tmdbTitle(kind, tmdbId, tmdbKey));
  if (!olids.length) return [];
  // Books the catalog already holds need no request: Open Library is the
  // slowest source here, and a book somebody has searched for is already in.
  const { data: held, error } = await admin.from('media_items')
    .select('id, source_id, title, year, cover_url, creators').eq('source', 'openlibrary').in('source_id', olids);
  if (error) throw new Error(`catalog read failed: ${error.message}`);
  // deno-lint-ignore no-explicit-any
  const byOlid = new Map<string, any>((held ?? []).map((r: any) => [r.source_id, {
    kind: 'book', id: r.id, title: r.title, year: r.year, coverUrl: r.cover_url, creators: r.creators ?? [],
  }]));
  const missing = olids.filter((o: string) => !byOlid.has(o));
  if (missing.length) {
    const cached = await cacheItems(admin, await lookupWorks(missing), 'catalog-search');
    // Without a catalog id there is nothing to open. Fail, so it is tried again.
    if (cached.some((i: Item) => !i.id)) throw new Error('catalog write failed');
    for (const i of cached) {
      byOlid.set(i.sourceId, { kind: 'book', id: i.id, title: i.title, year: i.year, coverUrl: i.coverUrl, creators: i.creators });
    }
  }
  // Oldest first, as wikidataBookWorks ordered them.
  return olids.map((o: string) => byOlid.get(o)).filter(Boolean);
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
 * next open tries again. The other format (otherFormat) comes first and is
 * there whether or not the rest could be worked out.
 */
// deno-lint-ignore no-explicit-any
export async function alsoAs(admin: any, subject: AlsoAsSubject, admit: () => Promise<boolean>): Promise<AlsoAsAnswer> {
  if (!subject.formats) return screenAndBookLinks(admin, subject, admit);

  if (subject.kind !== 'book') {
    // A movie or show: its books, each followed by its audiobook.
    const answer = await screenAndBookLinks(admin, subject, admit);
    // deno-lint-ignore no-explicit-any
    const books = answer.links as any[];
    const audio = await Promise.all(books.map((book) => otherFormat(admin, book)));
    return { ...answer, links: books.flatMap((book, index) => [book, ...audio[index]]) };
  }

  const item = await formatItem(admin, subject.id);
  if (item?.kind === 'audiobook') {
    // Wikidata is asked about the book this audiobook was matched to.
    const [book] = await otherFormat(admin, item);
    if (!book) return { links: [], failed: [] };
    const answer = await screenAndBookLinks(admin, { kind: 'book', id: book.id }, admit);
    return { ...answer, notFound: false, links: [book, ...answer.links] };
  }
  const [answer, formats] = await Promise.all([screenAndBookLinks(admin, subject, admit), otherFormat(admin, item)]);
  return answer.notFound ? answer : { ...answer, links: [...formats, ...answer.links] };
}

// deno-lint-ignore no-explicit-any
async function screenAndBookLinks(admin: any, subject: AlsoAsSubject, admit: () => Promise<boolean>): Promise<AlsoAsAnswer> {
  let key: string;
  let olid = '';
  if (subject.kind === 'book') {
    const { data: item, error } = await admin.from('media_items').select('source, source_id').eq('id', subject.id).maybeSingle();
    if (error) {
      reportError('catalog-search', '[catalog-search] also-as item read failed', error.message);
      return { links: [], failed: ['catalog'] };
    }
    if (!item) return { links: [], failed: [], notFound: true };
    // Only Open Library books can be found in Wikidata this way.
    if (item.source !== 'openlibrary' || !OPENLIBRARY_WORK_ID.test(item.source_id)) return { links: [], failed: [] };
    olid = item.source_id;
    key = `openlibrary:${olid}`;
  } else {
    key = `tmdb:${subject.kind}:${subject.tmdbId}`;
  }

  const { data: stored, error: readError } = await admin.from('media_also_as').select('links, fetched_at').eq('subject', key).maybeSingle();
  if (readError) {
    // Without the stored answer every open would go to Wikidata. Refuse instead.
    reportError('catalog-search', '[catalog-search] also-as read failed', readError.message);
    return { links: [], failed: ['catalog'] };
  }
  const fetchedAt = stored?.fetched_at ? new Date(stored.fetched_at).getTime() : 0;
  if (Date.now() - fetchedAt < ALSO_AS_TTL_DAYS * 86_400_000) {
    return { links: Array.isArray(stored.links) ? stored.links : [], failed: [] };
  }
  const old = Array.isArray(stored?.links) ? stored.links : [];

  const tmdbKey = Deno.env.get('TMDB_API_KEY') ?? '';
  // Not set up: nothing to spend a request on.
  if (!tmdbKey) return { links: old, failed: ['tmdb'] };
  if (!(await admit())) return { links: old, failed: [], rateLimited: true };

  let links: unknown[];
  try {
    links = subject.kind === 'book' ? await screenLinks(olid, tmdbKey) : await bookLinks(admin, subject.kind, subject.tmdbId, tmdbKey);
  } catch (reason) {
    reportError('catalog-search', '[catalog-search] also-as lookup failed', String(reason));
    return { links: old, failed: ['links'] };
  }
  const { error: writeError } = await admin.from('media_also_as')
    .upsert({ subject: key, links, fetched_at: new Date().toISOString() }, { onConflict: 'subject' });
  // The answer is still good; it just will be looked up again next time.
  if (writeError) reportError('catalog-search', '[catalog-search] also-as write failed', writeError.message);
  return { links, failed: [] };
}
