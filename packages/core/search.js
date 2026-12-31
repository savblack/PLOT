/**
 * Search query understanding + result ranking, shared by web and mobile.
 *
 * TMDB's /search endpoints match the query string literally, so the way people
 * actually type ("7 up tv series", "dune movie", "the bear 2022") returns zero
 * or nonsense results: every extra word has to appear in the title. We parse
 * that intent out of the query first, point the request at the type-specific
 * endpoint when the user told us the type, and re-rank what comes back so an
 * exact title match beats a popular near-miss.
 */
import { PUBLIC_PROFILES_ENABLED, TALENT_PAGES_ENABLED } from './features.js';

/** Qualifiers that name a media type. Longest first — 'tv series' before 'tv'. */
const TYPE_QUALIFIERS = [
  ['television series', 'tv'],
  ['television show', 'tv'],
  ['limited series', 'tv'],
  ['tv programme', 'tv'],
  ['tv program', 'tv'],
  ['tv series', 'tv'],
  ['tv shows', 'tv'],
  ['tv show', 'tv'],
  ['miniseries', 'tv'],
  ['mini series', 'tv'],
  ['the series', 'tv'],
  ['series', 'tv'],
  ['show', 'tv'],
  ['tv', 'tv'],
  ['feature film', 'movie'],
  ['the movie', 'movie'],
  ['the film', 'movie'],
  ['movies', 'movie'],
  ['movie', 'movie'],
  ['films', 'movie'],
  ['film', 'movie'],
];

/**
 * Only unambiguous multi-word phrases may be stripped from the *front* of a
 * query. A leading bare 'show'/'film'/'the movie' is far more likely to be the
 * title itself ("The Movie Critic", "Show Me a Hero") than an intent.
 */
const LEADING_QUALIFIERS = new Set([
  'television series', 'television show', 'limited series',
  'tv programme', 'tv program', 'tv series', 'tv shows', 'tv show',
]);

/** Stripping down to one of these means the qualifier was the title. */
const BARE_REMAINDERS = new Set(['the', 'a', 'an']);

const EARLIEST_RELEASE_YEAR = 1870;

/**
 * Fold a title down to comparable text: case, accents, punctuation and
 * ampersands all stop mattering, so "WALL·E" matches "wall e" and
 * "Law & Order" matches "law and order".
 *
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeTitle(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const stripTrailingSeason = (text) => text.replace(/\s+seasons?\s+\d{1,3}$/i, '');

/**
 * Pull search intent out of a raw query: the title to actually send to TMDB,
 * plus the media type and year the user mentioned around it.
 *
 * Stripping is deliberately conservative — qualifiers only count at the edges
 * of the query, and a query that is nothing *but* qualifiers is left alone
 * (someone searching "The Movie" means it). Callers should still treat the
 * media type as a hint: see `hasStrongTitleMatch` for the raw-query fallback.
 *
 * @param {string} [raw]
 * @returns {{ title: string, mediaType: 'movie'|'tv'|null, year: number|null, rawQuery: string }}
 */
export function parseSearchQuery(raw = '') {
  const rawQuery = String(raw ?? '').trim().replace(/\s+/g, ' ');
  let text = rawQuery;
  let mediaType = null;
  let year = null;

  // Year first: "(1998)" anywhere, or a bare trailing year. A leading year is
  // left alone — "2012" and "1917" are titles.
  const maxYear = new Date().getFullYear() + 5;
  const inYearRange = (value) => value >= EARLIEST_RELEASE_YEAR && value <= maxYear;

  const parenYear = text.match(/\((\d{4})\)/);
  if (parenYear && inYearRange(Number(parenYear[1]))) {
    year = Number(parenYear[1]);
    text = text.replace(parenYear[0], ' ').replace(/\s+/g, ' ').trim();
  } else {
    const trailingYear = text.match(/\s(\d{4})$/);
    if (trailingYear && inYearRange(Number(trailingYear[1]))) {
      year = Number(trailingYear[1]);
      text = text.slice(0, trailingYear.index).trim();
    }
  }

  // Qualifiers can stack ("the office tv series season 2"), and the order they
  // stack in varies, so keep peeling until a pass changes nothing.
  for (let pass = 0; pass < 3; pass++) {
    const before = text;

    const withoutSeason = stripTrailingSeason(text);
    if (withoutSeason !== text && withoutSeason.trim()) {
      text = withoutSeason.trim();
      mediaType = mediaType || 'tv';
    }

    const lower = text.toLowerCase();
    for (const [phrase, type] of TYPE_QUALIFIERS) {
      const trailing = lower.endsWith(` ${phrase}`);
      const leading = LEADING_QUALIFIERS.has(phrase) && lower.startsWith(`${phrase} `);
      if (!trailing && !leading) continue;

      const stripped = (trailing
        ? text.slice(0, text.length - phrase.length - 1)
        : text.slice(phrase.length + 1)).trim();
      // The qualifier *is* the query ("The Movie") — leave it alone rather
      // than searching for a bare article.
      if (!stripped || BARE_REMAINDERS.has(stripped.toLowerCase())) continue;

      text = stripped;
      mediaType = mediaType || type;
      break;
    }

    if (text === before) break;
  }

  return { title: text || rawQuery, mediaType, year, rawQuery };
}

/**
 * How well a candidate title answers the query, on a coarse ladder: exact
 * match, starts-with, contains-as-whole-words, contains, no relation.
 *
 * Intentionally coarse. Finer-grained scoring (shared-token counts and the
 * like) rewards titles that happen to reuse common words — "Wake Up 7" over
 * "The Up Series" for "7 up" — when TMDB's own relevance and popularity are
 * the better signal for a weak textual match.
 *
 * Articles and "and" are not allowed to sink a match: "fast and furious"
 * answers "The Fast and the Furious" (90, just under a literal exact match)
 * and leads "The Fast and the Furious: Tokyo Drift" (65, just under a literal
 * prefix, so it does not count as a strong match on its own). People drop or
 * add these words freely; TMDB titles keep them.
 *
 * @param {string} candidate Normalized candidate title.
 * @param {string} query Normalized query title.
 * @returns {number} 0–100.
 */
export function titleMatchScore(candidate, query) {
  if (!candidate || !query) return 0;
  if (candidate === query) return 100;
  const loose = looseTitleScore(candidate, query);
  if (loose === LOOSE_EXACT_SCORE) return loose;
  if (candidate.startsWith(`${query} `)) return 70;
  if (loose) return loose;
  if (candidate.includes(` ${query} `) || candidate.endsWith(` ${query}`)) return 45;
  if (candidate.includes(query)) return 25;
  return 0;
}

/** Words whose presence or absence does not change which title was meant. */
const FILLER_WORDS = new Set(['the', 'a', 'an', 'and']);
const LOOSE_EXACT_SCORE = 90;
const LOOSE_PREFIX_SCORE = 65;

const withoutFillerWords = (normalized) =>
  normalized.split(' ').filter(word => !FILLER_WORDS.has(word)).join(' ');

/**
 * Exact or starts-with, once filler words are dropped from both sides. Zero
 * when the query is nothing but filler ("the") or nothing changed, since the
 * literal ladder already covers that case.
 *
 * @param {string} candidate Normalized.
 * @param {string} query Normalized.
 * @returns {number}
 */
const looseTitleScore = (candidate, query) => {
  const looseQuery = withoutFillerWords(query);
  const looseCandidate = withoutFillerWords(candidate);
  if (!looseQuery || !looseCandidate) return 0;
  if (looseQuery === query && looseCandidate === candidate) return 0;
  if (looseCandidate === looseQuery) return LOOSE_EXACT_SCORE;
  if (looseCandidate.startsWith(`${looseQuery} `)) return LOOSE_PREFIX_SCORE;
  return 0;
};

/** The score at which we consider the query genuinely answered (exact or prefix). */
const STRONG_MATCH_SCORE = 70;

const candidateTitles = (result) => [
  result?.title, result?.name, result?.original_title, result?.original_name,
];

const candidateYear = (result) => {
  const date = result?.release_date || result?.first_air_date || '';
  const value = Number(String(date).slice(0, 4));
  return Number.isFinite(value) && value > 0 ? value : null;
};

const bestTitleScore = (result, queries) => {
  let best = 0;
  for (const title of candidateTitles(result)) {
    const normalized = normalizeTitle(title);
    if (!normalized) continue;
    for (const query of queries) best = Math.max(best, titleMatchScore(normalized, query));
  }
  return best;
};

const queryVariants = (intent) => {
  const variants = [normalizeTitle(intent?.title), normalizeTitle(intent?.rawQuery)];
  return [...new Set(variants.filter(Boolean))];
};

/** Below this TMDB popularity, a title with few votes is not new and hyped either. */
const OBSCURE_POPULARITY = 5;
const OBSCURE_PENALTY = 40;
// Kept under the 30-point gap between an exact title and a prefix, so fame
// alone never lifts "Dune: Part Two" over a new "Dune" with no votes yet.
const MAX_STANDING_BONUS = 24;

/**
 * How well known a title is, as a score adjustment. Without it, any title
 * named exactly what was typed beat the one people mean: "fast and furious"
 * led with three silent films of that name (2 to 11 votes each) and pushed
 * the 2001 film (11,000+ votes) off the list.
 *
 * Votes earn up to +24 on a log scale (10,000 votes ≈ +24, 100 ≈ +12), so
 * fame separates titles whose text match is close but cannot lift an
 * unrelated title over a real match. A title almost nobody has rated
 * (under MIN_RATED_VOTES) and nobody is looking at (low popularity) loses 40,
 * enough to drop an obscure exact match below a famous near-exact one. An
 * unreleased title with no votes yet is usually popular, so it is spared.
 * No vote count at all (not a TMDB search row) is neutral.
 *
 * @param {Record<string, any>} result
 * @returns {number}
 */
const standingScore = (result) => {
  const votes = Number(result?.vote_count);
  if (!Number.isFinite(votes) || votes < 0) return 0;
  const bonus = Math.min(MAX_STANDING_BONUS, 6 * Math.log10(votes + 1));
  const popularity = Number(result?.popularity) || 0;
  const obscure = votes < MIN_RATED_VOTES && popularity < OBSCURE_POPULARITY;
  return bonus - (obscure ? OBSCURE_PENALTY : 0);
};

/**
 * Score one result against the parsed intent. Title match dominates; media type
 * and year adjust within it, so a title the user clearly typed still wins even
 * when it contradicts the type they asked for. How well known the title is
 * (standingScore) breaks near-ties and sinks obscure exact matches.
 *
 * @param {Record<string, any>} result
 * @param {{ title?: string, rawQuery?: string, mediaType?: 'movie'|'tv'|null, year?: number|null }} intent
 * @returns {number}
 */
export function scoreSearchResult(result, intent = {}) {
  let score = bestTitleScore(result, queryVariants(intent)) + standingScore(result);

  if (intent.mediaType && result?.media_type) {
    score += result.media_type === intent.mediaType ? 30 : -15;
  }

  if (intent.year) {
    const year = candidateYear(result);
    if (year) score += year === intent.year ? 25 : -5;
  }

  return score;
}

/**
 * Does anything here actually look like what was typed? Used to decide whether
 * a stripped qualifier was really part of the title ("The Truman Show") and the
 * raw query deserves a second look.
 *
 * @param {Record<string, any>[]} results
 * @param {string} title
 * @returns {boolean}
 */
export function hasStrongTitleMatch(results = [], title = '') {
  return hasTitleMatch(results, title, STRONG_MATCH_SCORE);
}

/**
 * Does any result's title at least contain what was typed? Looser than
 * `hasStrongTitleMatch` on purpose: a half-typed word ("game of thr") is
 * contained in its title without being a whole-word prefix of it.
 *
 * @param {Record<string, any>[]} results
 * @param {string} title
 * @param {number} [minScore] On the titleMatchScore ladder; any match by default.
 * @returns {boolean}
 */
export function hasTitleMatch(results = [], title = '', minScore = 1) {
  const query = normalizeTitle(title);
  if (!query) return false;
  return (Array.isArray(results) ? results : [])
    .some(result => bestTitleScore(result, [query]) >= minScore);
}

/**
 * Re-rank TMDB results against the parsed intent, using popularity only to
 * break ties. TMDB orders by popularity alone, which buries the exact title
 * someone typed under whatever is trending.
 *
 * @param {Record<string, any>[]} results
 * @param {{ title?: string, rawQuery?: string, mediaType?: 'movie'|'tv'|null, year?: number|null }} [intent]
 * @returns {Record<string, any>[]} A new, sorted array.
 */
export function rankSearchResults(results = [], intent = {}) {
  return (Array.isArray(results) ? results : [])
    .map((result, index) => ({ result, index, score: scoreSearchResult(result, intent) }))
    .sort((a, b) =>
      b.score - a.score ||
      (b.result?.popularity ?? 0) - (a.result?.popularity ?? 0) ||
      a.index - b.index)
    .map(entry => entry.result);
}

/* ── Title + person ("falling kj apa", "kj apa falling") ──
   People add an actor or director beside a title to say which one they mean.
   TMDB matches the whole string against titles, so that finds nothing. These
   three helpers let tmdb.searchTitles read one end of it as a name instead. */

/** A name is rarely longer than this, and each extra length is a request. */
const MAX_NAME_WORDS = 3;
/** A lone "up" or "it" is a title word far more often than a surname. */
const MIN_LONE_NAME_LENGTH = 3;

/**
 * The ways a query could be a title with a name beside it, longest name
 * first, and for each length the name after the title before the name in
 * front of it. "falling kj apa" gives ("falling", "kj apa"), then
 * ("apa", "falling kj"), then ("falling kj", "apa"); "kj" alone is too short
 * to be a name. The name only ever comes off one end, and at least one real
 * title word (not just "the") has to be left.
 *
 * @param {string} [title] The parsed title (parseSearchQuery().title).
 * @returns {{ title: string, name: string }[]}
 */
export function titleNameSplits(title = '') {
  const words = String(title ?? '').trim().split(/\s+/).filter(Boolean);
  const splits = [];
  const add = (titleWords, nameWords) => {
    const titlePart = titleWords.join(' ');
    const name = nameWords.join(' ');
    const normalizedName = normalizeTitle(name);
    if (!withoutFillerWords(normalizeTitle(titlePart))) return;
    if (!/[a-z]/.test(normalizedName) || !withoutFillerWords(normalizedName)) return;
    if (nameWords.length === 1 && normalizedName.length < MIN_LONE_NAME_LENGTH) return;
    splits.push({ title: titlePart, name });
  };
  for (let count = Math.min(MAX_NAME_WORDS, words.length - 1); count >= 1; count--) {
    add(words.slice(0, words.length - count), words.slice(words.length - count));
    add(words.slice(count), words.slice(0, count));
  }
  return splits;
}

/** Does `query` begin the title, or begin one of its words? Both normalized. */
const startsAWord = (candidate, query) =>
  candidate.startsWith(query) || candidate.includes(` ${query}`);

const squash = (normalized) => normalized.replace(/ /g, '');

/**
 * Is this the person the typed name means? Every typed word has to be one of
 * the name's words ("kapa" or "aj kapa" for "AJ Kapa"), or the two agree once
 * spaces are ignored, so "aj" still finds "A.J.".
 *
 * @param {string} personName
 * @param {string} typedName
 * @returns {boolean}
 */
export function personNameMatches(personName, typedName) {
  const candidate = normalizeTitle(personName);
  const typed = normalizeTitle(typedName);
  if (!candidate || !typed) return false;
  const candidateWords = new Set(candidate.split(' '));
  if (typed.split(' ').every(word => candidateWords.has(word))) return true;
  return squash(candidate) === squash(typed);
}

/**
 * The titles in a person's credits (TMDB combined_credits: cast and crew)
 * that answer the title half of the query. One row per title, however many
 * jobs the person had on it. The typed title has to start a word of the
 * title: "kj apa fal" already finds "Falling" while it is being typed, but
 * "her spike jonze" does not bring up "Where the Wild Things Are" for the
 * "her" inside "Where". An empty list means that end of the query was not a
 * name after all, or not this person, and the caller should change nothing.
 *
 * @param {{ cast?: any[], crew?: any[] } | null | undefined} credits
 * @param {string} title
 * @param {{ mediaType?: 'movie'|'tv'|null }} [options]
 * @returns {Record<string, any>[]}
 */
export function creditsMatchingTitle(credits, title, { mediaType = null } = {}) {
  const query = normalizeTitle(title);
  if (!query) return [];
  const seen = new Set();
  return [...(Array.isArray(credits?.cast) ? credits.cast : []), ...(Array.isArray(credits?.crew) ? credits.crew : [])]
    .filter(row => row?.id && !row.adult && (row.media_type === 'movie' || row.media_type === 'tv'))
    .filter(row => !mediaType || row.media_type === mediaType)
    .filter(row => candidateTitles(row).some(candidate => startsAWord(normalizeTitle(candidate), query)))
    .filter(row => {
      const key = `${row.media_type}:${row.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function classifySearchResults(rawResults = []) {
  const results = Array.isArray(rawResults) ? rawResults : [];
  const filtered = results
    .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
    .filter(r => r.poster_path || r.name || r.title);

  if (filtered.length > 0) {
    return { filtered, emptyMode: 'none' };
  }

  if (results.some(r => r.media_type === 'person')) {
    return { filtered, emptyMode: 'title-guidance' };
  }

  return { filtered, emptyMode: 'generic' };
}

export const MIN_RATED_VOTES = 50;

/**
 * The facts that tell one "Dune" from another without opening the panel:
 * year, genres, an audience score, and the original title when it differs.
 * All of it is already on the TMDB search payload — nothing here
 * costs a request. Genres come as ids on search results, so callers pass the
 * genre list they already hold (see useGenres).
 *
 * The score is suppressed below MIN_RATED_VOTES: a 9.5 from six votes says
 * nothing, and showing it would rank an obscure short above the film the
 * user meant.
 *
 * @param {any} item
 * @param {Array<{id:number,name:string}>} [genres]
 * @returns {{ year: string, genres: string[], rating: string|null, originalTitle: string|null }}
 */
export function describeSearchResult(item, genres = []) {
  const year = String(item?.release_date || item?.first_air_date || '').slice(0, 4);

  const byId = new Map((genres || []).map(g => [g.id, g.name]));
  const ids = Array.isArray(item?.genre_ids) ? item.genre_ids : [];
  const genreNames = ids.map(id => byId.get(id)).filter(Boolean).slice(0, 2);

  const votes = Number(item?.vote_count) || 0;
  const score = Number(item?.vote_average);
  const rating = votes >= MIN_RATED_VOTES && Number.isFinite(score) && score > 0
    ? score.toFixed(1)
    : null;

  const title = item?.title || item?.name || '';
  const original = item?.original_title || item?.original_name || '';
  const originalTitle = original && normalizeTitle(original) !== normalizeTitle(title) ? original : null;

  return { year, genres: genreNames, rating, originalTitle };
}

/* ═══════════════════════════════════════
   Unified search (the palette)
═══════════════════════════════════════ */

/**
 * Prefixes that scope a query to one kind of thing, command-palette style.
 * "@sam" is a friend; "/damon" is a person. Anything else searches everything.
 * A prefix whose results are hidden (accounts with public profiles, people
 * with talent pages; features.js) is not a scope: it is searched as typed.
 */
/** Every scope prefix, whatever is hidden. Tests pass it to check the full rule. */
export const ALL_SCOPE_PREFIXES = Object.freeze({ '@': 'friends', '/': 'people' });

const SCOPE_PREFIXES = {
  ...(PUBLIC_PROFILES_ENABLED ? { '@': 'friends' } : {}),
  ...(TALENT_PAGES_ENABLED ? { '/': 'people' } : {}),
};

/**
 * @typedef {'all'|'friends'|'people'} SearchScope
 */

/**
 * Split a typed query into its scope and the text to actually search for.
 *
 * @param {string} [raw]
 * @param {Record<string, string>} [prefixes] the prefixes in use; defaults to the ones not hidden
 * @returns {{ scope: SearchScope, term: string }}
 */
export function parseSearchScope(raw = '', prefixes = SCOPE_PREFIXES) {
  const text = String(raw ?? '').trim();
  const scope = Object.hasOwn(prefixes, text.charAt(0)) ? prefixes[text.charAt(0)] : null;
  if (!scope) return { scope: 'all', term: text };
  return { scope: /** @type {SearchScope} */ (scope), term: text.slice(1).trim() };
}

/** How many of each kind the merged list carries when searching everything. */
export const UNIFIED_SEARCH_LIMITS = { collections: 2, titles: 8, people: 4, friends: 4 };

/**
 * @typedef {object} UnifiedSearchItem
 * @property {'collection'|'title'|'person'|'friend'|'library'|'catalog'} kind
 * @property {string} key Stable React key, unique across kinds.
 * @property {Record<string, any>} data The raw record: a TMDB collection hit,
 *   a TMDB title (with media_type), a TMDB person, a search_users row, or
 *   (kind 'catalog') a book, audiobook, game, anime or manga from catalog-search.
 */

/**
 * Fold the four result sets into the one list the palette renders, in a
 * fixed order: the franchise (if the name matched), then titles, then people,
 * then friends. Each bucket is already ranked by its own source; this does
 * not re-rank across kinds, because a popularity score and a username prefix
 * match are not comparable numbers.
 *
 * Two exceptions to the fixed order. A person or friend whose name answers
 * the query outright leads when no title does (pickLeadingMatch). And titles
 * listed in `exclude` (`"<media_type>-<id>"`) are skipped, so a title the
 * viewer already has (matchLibrary) is not shown twice.
 *
 * A scoped query ("@", "/") returns only that bucket, uncapped to its
 * source's own limit.
 *
 * @param {{ collections?: any[], titles?: any[], people?: any[], friends?: any[] }} buckets
 * @param {{ scope?: SearchScope, limits?: Partial<typeof UNIFIED_SEARCH_LIMITS>, term?: string, exclude?: string[] }} [options]
 * @returns {UnifiedSearchItem[]}
 */
export function mergeSearchResults(buckets = {}, { scope = 'all', limits = {}, term = '', exclude = [] } = {}) {
  const caps = { ...UNIFIED_SEARCH_LIMITS, ...limits };
  const list = (value) => (Array.isArray(value) ? value : []);
  const excluded = new Set(list(exclude));

  const friends = list(buckets.friends)
    .filter(u => u?.id && u?.username)
    .map(u => ({ kind: 'friend', key: `friend-${u.id}`, data: u }));
  const people = list(buckets.people)
    .filter(p => p?.id && p?.name && !p.adult)
    .map(p => ({ kind: 'person', key: `person-${p.id}`, data: p }));

  if (scope === 'friends') return friends;
  if (scope === 'people') return people;

  // A franchise leads only when its name contains what was typed. TMDB's
  // collection search matches loosely: "dune" returned The Princess Diaries
  // Collection, which then sat above every Dune title.
  const query = normalizeTitle(term);
  const collections = list(buckets.collections)
    .filter(c => c?.id && c?.name)
    .filter(c => !query || titleMatchScore(normalizeTitle(c.name), query) > 0)
    .slice(0, caps.collections)
    .map(c => ({ kind: 'collection', key: `collection-${c.id}`, data: c }));
  const titles = list(buckets.titles)
    .filter(t => t?.id && (t.media_type === 'movie' || t.media_type === 'tv'))
    .filter(t => !excluded.has(`${t.media_type}-${t.id}`))
    .slice(0, caps.titles)
    .map(t => ({ kind: 'title', key: `title-${t.media_type}-${t.id}`, data: t }));

  const lead = pickLeadingMatch({ titles: list(buckets.titles), people: people.map(p => p.data), friends: friends.map(f => f.data) }, term);
  const leadKey = lead ? `${lead.kind}-${lead.data.id}` : null;
  const leading = lead ? [{ kind: lead.kind, key: leadKey, data: lead.data }] : [];

  return [
    ...leading,
    ...collections,
    ...titles,
    ...people.filter(p => p.key !== leadKey).slice(0, caps.people),
    ...friends.filter(f => f.key !== leadKey).slice(0, caps.friends),
  ];
}

/**
 * How many people have rated or logged a title, at the point where its source
 * has nothing better known. Each source counts different people on a
 * different scale, so a raw count cannot be compared across them: 6,000
 * ratings is the most-played game on IGDB and an unremarkable movie on TMDB.
 * Taken from live searches on 14 Dec 2026 (the best-known title of each:
 * TMDB about 30,000 votes, IGDB about 6,000 ratings, Open Library about
 * 25,000 reading-log entries). AniList's `popularity` (how many people have
 * the title on a list) tops out near 150,000 for the best-known anime; manga
 * share the ceiling.
 */
export const REACH_CEILING = Object.freeze({ screen: 30000, game: 6000, book: 25000, anime: 150000 });
/** TMDB's popularity figure for a title everybody is looking up this week. */
const SCREEN_POPULARITY_CEILING = 200;
/** A title nobody has rated yet still ranks by how well its name matches. */
const REACH_FLOOR = 0.15;
/** A title whose name does not match at all keeps this much of its reach. */
const NO_MATCH_WEIGHT = 0.35;
/** titleMatchScore from here up means the whole name was typed (give or take "the"). */
const WHOLE_NAME_SCORE = 90;
/** What a whole-name match ranks at least: just above the best a name that does not match can reach. */
const WHOLE_NAME_RANK = NO_MATCH_WEIGHT + 0.01;

const logShare = (count, ceiling) => {
  const n = Number(count);
  return Number.isFinite(n) && n > 0 ? Math.min(1, Math.log1p(n) / Math.log1p(ceiling)) : 0;
};

/**
 * How well known a result is among its own kind, 0 to 1, so a movie, a book
 * and a game can be put side by side. Logarithmic: the step from 10 ratings
 * to 100 says as much as the step from 1,000 to 10,000.
 *
 * - A movie or show: TMDB's `vote_count`. One that is not out yet has no
 *   votes, so its `popularity` (what people are looking up now) counts too,
 *   for a little less.
 * - A game: IGDB's `total_rating_count`, as `reach` (mediaCatalog.js).
 * - A book or audiobook: Open Library's `readinglog_count`, as `reach`.
 *
 * - An anime or manga: AniList's `popularity`, as `reach`.
 *
 * @param {'screen'|'game'|'book'|'audiobook'|'anime'|'manga'} kind
 * @param {{ vote_count?: number, popularity?: number, reach?: number|null }} data
 * @returns {number}
 */
export function resultReach(kind, data = {}) {
  if (kind === 'screen') {
    return Math.max(
      logShare(data?.vote_count, REACH_CEILING.screen),
      0.85 * logShare(data?.popularity, SCREEN_POPULARITY_CEILING),
    );
  }
  if (kind === 'anime' || kind === 'manga') return logShare(data?.reach, REACH_CEILING.anime);
  return logShare(data?.reach, kind === 'game' ? REACH_CEILING.game : REACH_CEILING.book);
}

/**
 * One number for "is this what they meant": how well the name answers what
 * was typed, scaled by how well known the result is among its own kind.
 *
 * One exception to the scaling: a result whose whole name was typed never
 * ranks below one whose name does not match at all, however famous that one
 * is. "citizen kim" put the book Citizen Kim, which nobody has shelved yet,
 * eighth, under seven well-known movies and shows that only share the word
 * "Kim" (Savannah, 31 Dec 2026). A well-known result whose name partly
 * matches can still lead a little-known exact one.
 * @param {number} match titleMatchScore, 0 to 100.
 * @param {number} reach resultReach, 0 to 1.
 * @returns {number}
 */
export function resultRank(match, reach) {
  const weight = NO_MATCH_WEIGHT + (1 - NO_MATCH_WEIGHT) * (Math.max(0, Math.min(100, match)) / 100);
  const rank = weight * (REACH_FLOOR + (1 - REACH_FLOOR) * reach);
  return match >= WHOLE_NAME_SCORE ? Math.max(rank, WHOLE_NAME_RANK) : rank;
}


// A sequel season carries a suffix TMDB's one entry for the whole show does not.
const SEASON_SUFFIX = /\s+(?:season \d{1,2}|\d{1,2}(?:st|nd|rd|th) season|part \d{1,2}|cour \d{1,2}|final season|the final season)$/;
const baseTitle = (text) => {
  let out = normalizeTitle(text);
  for (let i = 0; i < 3 && SEASON_SUFFIX.test(out); i++) out = out.replace(SEASON_SUFFIX, '');
  return out;
};

/**
 * Is this AniList anime a title TMDB already has (Savannah, 16 Dec 2026: hide
 * the AniList copy when TMDB has the same title, so mainstream anime stays
 * under Movies and TV and AniList fills in what TMDB lacks)?
 *
 * Yes when one of its names (English, romaji or native, with a trailing
 * "Season 2" / "Part 2" / "Final Season" ignored) equals a name of a movie or
 * show in the same results, and the years fit: a show's later seasons may be
 * any year after it began (one year earlier allowed), a movie must be within a
 * year. A TMDB result that carries genres must include Animation (16), so an
 * ordinary film with the same name does not hide an anime. Matching only sees
 * the TMDB results in this search; one that did not come back hides nothing.
 * Manga and every other kind are never hidden.
 *
 * @param {any} entry A catalog-search result.
 * @param {UnifiedSearchItem[]} items The movies and shows in the same results.
 * @returns {boolean}
 */
export function anilistIsOnTmdb(entry, items = []) {
  if (entry?.kind !== 'anime' || entry.source !== 'anilist') return false;
  const names = new Set([entry.title, ...(Array.isArray(entry.altTitles) ? entry.altTitles : [])]
    .map(baseTitle).filter(Boolean));
  if (!names.size) return false;
  return items.some((item) => {
    if (item.kind !== 'title' && item.kind !== 'library') return false;
    const d = item.data || {};
    const genres = d.genre_ids ?? d.genreIds;
    if (Array.isArray(genres) && genres.length && !genres.includes(16)) return false;
    const theirs = [d.title, d.name, d.original_title, d.original_name].map(baseTitle).filter(Boolean);
    if (!theirs.some((n) => names.has(n))) return false;
    const year = Number(String(d.release_date || d.first_air_date || d.year || '').slice(0, 4));
    if (!entry.year || !year) return true;
    const tv = d.media_type === 'tv' || Boolean(d.first_air_date || d.name);
    return tv ? entry.year >= year - 1 : Math.abs(entry.year - year) <= 1;
  });
}

/**
 * Put books, audiobooks, games, anime and manga into the one list (Savannah, 13 Dec 2026:
 * one list ordered by relevance, not a second section under it), so that
 * what most people mean by the search comes first whatever kind of thing it
 * is (Savannah, 14 Dec 2026: "grand theft auto" is a game before it is a
 * 1977 movie or a strategy guide).
 *
 * Each result gets a rank from two things (resultRank): how well its name
 * answers what was typed, and how well known it is among its own kind
 * (resultReach). Everything from the catalog is sorted by that rank. Movies and TV keep
 * the order their source gave them, which is already tuned (mergeSearchResults),
 * and the two runs are woven: a book or game goes above the next movie or
 * show only when it outranks that one and every movie and show after it. So
 * a weak first movie never holds the well-known ones behind it under a run
 * of books: "harry potter" opens with a series that has no votes yet, and
 * without this all eight films sat below eight books. On a tie the two take
 * turns (best movie, best book, second movie, second book), which is also
 * what happens when no result carries any numbers. The viewer's own saved titles stay first. Franchises,
 * people and accounts stay where they were: with no movie or show in the
 * list, everything from the catalog goes after the franchises and before people.
 *
 * @param {UnifiedSearchItem[]} items mergeSearchResults' list (with the viewer's own titles first, if any).
 * @param {any[]} catalog Results from catalog-search; one with no id is skipped (it can be neither opened nor saved).
 * @param {string} term
 * @returns {UnifiedSearchItem[]}
 */
export function weaveCatalogResults(items = [], catalog = [], term = '') {
  const found = (Array.isArray(catalog) ? catalog : [])
    .filter(c => c?.id && typeof c.title === 'string' && c.title && !anilistIsOnTmdb(c, items));
  if (!found.length) return items;
  const query = normalizeTitle(term);
  const match = (text) => titleMatchScore(normalizeTitle(text), query);
  const isTitle = (item) => item.kind === 'title' || item.kind === 'library';

  // A merge, not a sort of everything: the movie side keeps its own order. At
  // every step the next book or game goes first only if it ranks above every
  // movie still to come, or equally and it has had fewer turns.
  const titles = items.filter(isTitle).map(item => ({
    item,
    score: item.kind === 'library'
      ? Infinity
      : resultRank(match(item.data.title || item.data.name), resultReach('screen', item.data)),
  }));
  // What each movie or show stands for in the weave: the best rank from it
  // to the end of the run.
  for (let i = titles.length - 2; i >= 0; i--) titles[i].score = Math.max(titles[i].score, titles[i + 1].score);
  const books = found
    .map((c, index) => ({
      item: { kind: 'catalog', key: `catalog-${c.id}`, data: c },
      score: resultRank(match(c.title), resultReach(c.kind, c)),
      index,
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const woven = [];
  let t = 0;
  let b = 0;
  while (t < titles.length || b < books.length) {
    const bookNext = t >= titles.length
      || (b < books.length && (books[b].score > titles[t].score || (books[b].score === titles[t].score && b < t)));
    woven.push(bookNext ? books[b++].item : titles[t++].item);
  }

  // The woven run takes the place the movies and shows held.
  const first = items.findIndex(isTitle);
  if (first === -1) {
    const people = items.findIndex(item => item.kind === 'person' || item.kind === 'friend');
    const at = people === -1 ? items.length : people;
    return [...items.slice(0, at), ...woven, ...items.slice(at)];
  }
  return [...items.slice(0, first), ...woven, ...items.slice(first).filter(item => !isTitle(item))];
}

/**
 * TMDB search pads its results with stubs: entries with no poster, no
 * release date and a vote count you can count on one hand ("Jason Bourne 6",
 * a "Severance" with no year). They are real database rows, but nobody
 * typing a title means them, and they took three of eight slots in testing.
 *
 * @param {Record<string, any>} result
 * @returns {boolean}
 */
export function isPlaceholderTitle(result) {
  if (!result) return true;
  const hasPoster = !!result.poster_path;
  const hasDate = !!(result.release_date || result.first_air_date);
  const votes = Number(result.vote_count) || 0;
  return !hasPoster && (!hasDate || votes < 5);
}

/**
 * Stable partition: everything that looks like a real title first, stubs
 * after, each group in its incoming order. Nothing is dropped, so a stub is
 * still reachable when it is the only thing that matched.
 *
 * @param {Record<string, any>[]} results
 * @returns {Record<string, any>[]}
 */
export function demotePlaceholderTitles(results = []) {
  const list = Array.isArray(results) ? results : [];
  return [...list.filter(r => !isPlaceholderTitle(r)), ...list.filter(isPlaceholderTitle)];
}

/**
 * Does this name answer the query on its own? Exact or prefix, on the
 * person's name or a friend's username / display name.
 *
 * @param {string[]} names
 * @param {string} term
 * @returns {boolean}
 */
const nameAnswersQuery = (names, term) => {
  const query = normalizeTitle(term);
  if (!query) return false;
  return names.some(name => titleMatchScore(normalizeTitle(name), query) >= STRONG_MATCH_SCORE);
};

/**
 * Which of the merged list's leading candidates should go first. The buckets
 * come in a fixed order (franchise, titles, people, friends) because their
 * scores are not comparable, but one signal is: an exact name. Type "greta
 * gerwig" and no title answers that, while a person does, so she leads.
 * A title that answers the query keeps its place, but only a title anyone
 * has actually rated (MIN_RATED_VOTES, the same floor the rows use before
 * showing a score). TMDB has an obscure short called "Greta Gerwig"; nobody
 * typing her name is after it, and the same goes for its poster-less stubs.
 *
 * @param {{ titles: any[], people: any[], friends: any[] }} buckets
 * @param {string} term
 * @returns {{ kind: 'person'|'friend', data: any } | null}
 */
export function pickLeadingMatch({ titles = [], people = [], friends = [] } = {}, term = '') {
  const ratedTitles = (Array.isArray(titles) ? titles : [])
    .filter(t => !isPlaceholderTitle(t) && (Number(t?.vote_count) || 0) >= MIN_RATED_VOTES);
  if (!term || hasStrongTitleMatch(ratedTitles, term)) return null;
  const friend = friends.find(f => nameAnswersQuery([f?.username, f?.display_name], term));
  if (friend) return { kind: 'friend', data: friend };
  const person = people.find(p => nameAnswersQuery([p?.name], term));
  if (person) return { kind: 'person', data: person };
  return null;
}

/** How many of the viewer's own titles lead the list. */
export const LIBRARY_MATCH_LIMIT = 3;

/**
 * @typedef {object} LibraryRow One row from watching_progress, the watchlist
 *   or history: `tmdb_id`, `media_type`, `title`, `poster_path`, plus the
 *   status the caller tags it with.
 * @property {number} tmdb_id
 * @property {string} [media_type]
 * @property {string} [title]
 * @property {string|null} [poster_path]
 * @property {'watching'|'saved'|'watched'} status
 */

/**
 * The viewer's own titles that answer the query. These are already in memory,
 * so they can lead the list before TMDB replies, and most searches are for
 * something the viewer already knows about. Contains-match or better; one
 * row per title, the first status wins (pass rows in priority order).
 *
 * @param {string} term
 * @param {LibraryRow[]} rows
 * @param {{ limit?: number }} [options]
 * @returns {import('./search.js').UnifiedSearchItem[]}
 */
export function matchLibrary(term, rows = [], { limit = LIBRARY_MATCH_LIMIT } = {}) {
  const query = normalizeTitle(term);
  if (!query || query.length < 2) return [];
  const seen = new Set();
  return (Array.isArray(rows) ? rows : [])
    .map((row, index) => ({ row, index, score: titleMatchScore(normalizeTitle(row?.title), query) }))
    .filter(({ row, score }) => score > 0 && row?.tmdb_id)
    .filter(({ row }) => {
      const key = `${row.media_type || 'movie'}-${row.tmdb_id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ row }) => ({
      kind: 'library',
      key: `library-${row.media_type || 'movie'}-${row.tmdb_id}`,
      data: row,
    }));
}

/** How many recent searches to keep. */
export const RECENT_SEARCH_LIMIT = 5;

/**
 * Add a term to the front of a recent-searches list: trimmed, deduplicated
 * case-insensitively, capped. Pure, so each app persists the result its own
 * way (web: localStorage).
 *
 * @param {string[]} recent
 * @param {string} term
 * @returns {string[]}
 */
export function pushRecentSearch(recent = [], term = '') {
  const clean = String(term ?? '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2) return Array.isArray(recent) ? recent : [];
  const lower = clean.toLowerCase();
  return [clean, ...(Array.isArray(recent) ? recent : []).filter(t => String(t).toLowerCase() !== lower)]
    .slice(0, RECENT_SEARCH_LIMIT);
}

/* ═══════════════════════════════════════
   Search in one place
═══════════════════════════════════════ */

/**
 * Where the palette can be told to look. "everywhere" is the unified search;
 * the others only match titles the viewer already has on that page, so they
 * answer from memory and never ask TMDB.
 *
 * @typedef {'everywhere'|'home'|'calendar'|'lists'|'smart'|'history'} SearchPlace
 */

/** In the order the chips are shown. */
export const SEARCH_PLACES = /** @type {SearchPlace[]} */ (['everywhere', 'home', 'calendar', 'lists', 'smart', 'history']);

/** A page can hold many matches; the unified list only leads with three. */
export const PLACE_MATCH_LIMIT = 30;

const placeRow = (item, extra = {}) => ({
  ...extra,
  tmdb_id: item?.tmdb_id ?? item?.id,
  media_type: extra.media_type || item?.media_type || 'movie',
  title: item?.title || item?.name || '',
  poster_path: item?.poster_path ?? null,
});

/**
 * The titles one page holds, as rows matchLibrary can search. Each app
 * gathers the page's data its own way and passes it in; this owns which
 * rows count and how they are labelled, so web and mobile agree.
 *
 * - `lists`: every list on My Lists, in page order. `where` is the list's
 *   name, so a match says which list it is in.
 * - `smart`: every smart list's matches (loadSmartListTitles), in the same
 *   shape as `lists`. Each app offers it only when the viewer has smart lists.
 * - `history`: everything watched.
 * - `calendar`: dated events from today on. `date` is the event's day and
 *   `where` its label ("Streaming", "S2 E4"). Reminders have no TMDB title
 *   to open and are left out.
 * - `home`: the titles on Home's shelves (TMDB results; people are skipped).
 *
 * @param {SearchPlace} place
 * @param {{
 *   lists?: { name: string, items?: any[], status?: LibraryRow['status'], mediaType?: string }[],
 *   history?: any[],
 *   calendarEvents?: { date: string, label?: string, item?: any }[],
 *   todayStr?: string,
 *   shelves?: any[][],
 * }} [sources]
 * @returns {(LibraryRow & { where?: string, date?: string })[]}
 */
export function placeSearchRows(place, sources = {}) {
  if (place === 'lists' || place === 'smart') {
    return (sources.lists || []).flatMap(list => (list.items || []).map(item => placeRow(item, {
      where: list.name,
      ...(list.status ? { status: list.status } : {}),
      ...(list.mediaType ? { media_type: list.mediaType } : {}),
    })));
  }
  if (place === 'history') {
    return (sources.history || []).map(item => placeRow(item, { status: 'watched' }));
  }
  if (place === 'calendar') {
    const today = sources.todayStr || '';
    return (sources.calendarEvents || [])
      .filter(ev => ev?.item?.tmdb_id && ev.date >= today)
      .map(ev => placeRow(ev.item, { where: ev.label, date: ev.date }));
  }
  if (place === 'home') {
    return (sources.shelves || []).flat()
      .filter(item => item?.id && item.media_type !== 'person')
      .map(item => placeRow(item));
  }
  return [];
}

/**
 * The lists My Lists holds, in the page's own order, as `placeSearchRows`
 * takes them for the "lists" place: Watching, the two Top 5s, the watchlist,
 * favorites, then every custom list. Shared so web and mobile search the
 * same lists under the same names. Each app passes the labels it shows.
 *
 * Favorites carry no name: theirs is spelled per region at the call site,
 * and the row's kind label is enough.
 *
 * @param {{
 *   watching?: any[], topMovies?: any[], topTv?: any[],
 *   want?: any[], favorites?: any[] | null,
 *   customLists?: { name: string, items?: any[] }[],
 *   labels?: { top?: string, want?: string },
 *   topSize?: number,
 * }} sources `want` is wantToWatchItems(); `favorites` is null when the
 *   feature is off; `topSize` is TOP_LIST_SIZE.
 * @returns {{ name: string, items?: any[], status?: LibraryRow['status'], mediaType?: string }[]}
 */
export function listsPlaceSources({ watching, topMovies, topTv, want, favorites, customLists, labels = {}, topSize = 5 } = {}) {
  const top = (items, mediaType) => ({
    name: labels.top || '',
    mediaType,
    items: (items || []).filter(item => item.rank <= topSize),
  });
  return [
    { name: '', status: 'watching', mediaType: 'tv', items: watching },
    top(topMovies, 'movie'),
    top(topTv, 'tv'),
    { name: labels.want || '', items: want },
    ...(favorites ? [{ name: '', items: favorites }] : []),
    ...(customLists || []).map(list => ({ name: list.name, items: list.items })),
  ];
}

/**
 * Home's shelves as `placeSearchRows` takes them for the "home" place: what
 * the viewer is watching, then the Discover shelves (loadDiscoverData).
 *
 * @param {any} discover loadDiscoverData()'s result, or its `onPrimary` half.
 * @param {any[]} [watching]
 * @returns {any[][]}
 */
export function homePlaceShelves(discover, watching = []) {
  const d = discover || {};
  return [
    (watching || []).map(item => ({ ...item, id: item.tmdb_id, media_type: 'tv' })),
    ...[[d.hero], d.hotRail, d.weekly, d.bingedShows, d.cinemaMovies, d.anticipatedMovies]
      .map(shelf => (shelf || []).filter(Boolean)),
  ];
}
