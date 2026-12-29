// News on Home: reading a publication's public feed and deciding which movie
// or show a headline is about. Pure functions only (no network, no env), so
// apps/web/tests/unit/newsFeed.test.js can run them in Node. The news-refresh
// Edge Function does the fetching and the writes.
//
// WHAT A POST IS
// The publication's own headline, unedited, its name, and a link straight to
// its article. Plot adds its own artwork and facts for the title the story is
// about. Nothing else of theirs is kept: not the description, not the body,
// not an image. Only the feed is read, never the article page.
//
// WHY THE MATCHING IS STRICT
// A post is shown with a title's artwork, so a wrong match puts the wrong
// poster on someone else's story. A headline with no confident match is
// recorded as 'unmatched' and never shown: no post beats a wrong one. The same
// reasoning as tmdbMatch.js.

import { normalizeTitle, titleFrom, yearFrom } from './tmdbMatch.js';

/**
 * The publications read, in no particular order. Removing an entry takes its
 * posts off Home on the next run (news-refresh deletes rows whose source is
 * not listed), which is how a publication that asks to be left out is handled.
 *
 * `newsOnly`: for a feed that mixes reporting with features and lists, an item
 * must carry a category containing the word "news". No current entry needs it.
 *
 * Not listed on purpose: Variety answers automated readers with a redirect to
 * a paid gate, and a block is not worked around. TV Insider and /Film were
 * tried against a day of real headlines on 2026-12-28: the first is mostly
 * lists and celebrity items, and the second labels almost nothing as news, so
 * neither added a post worth showing. IGN and the book outlets wait for the
 * non-film media types.
 *
 * @typedef {{ id: string, name: string, feed: string, hosts: string[], newsOnly?: boolean }} NewsSource
 * @type {readonly NewsSource[]}
 */
export const NEWS_SOURCES = Object.freeze([
  { id: 'deadline', name: 'Deadline', feed: 'https://deadline.com/feed/', hosts: ['deadline.com'] },
  { id: 'thr', name: 'The Hollywood Reporter', feed: 'https://www.hollywoodreporter.com/feed/', hosts: ['hollywoodreporter.com'] },
  { id: 'indiewire', name: 'IndieWire', feed: 'https://www.indiewire.com/feed/', hosts: ['indiewire.com'] },
]);

/** The longest headline and link news_posts accepts (20261228120000). */
export const NEWS_HEADLINE_MAX = 300;
export const NEWS_URL_MAX = 2000;

/**
 * A headline cut to what the table holds, counted in characters as Postgres
 * counts them, so an emoji at the limit is kept whole or dropped, never halved.
 * @param {string} headline
 */
export function storedHeadline(headline) {
  return [...String(headline ?? '')].slice(0, NEWS_HEADLINE_MAX).join('').trim();
}

/** Says who is asking. A publication that wants Plot gone can block this by name. */
export const NEWS_USER_AGENT = 'PlotNewsReader/1.0 (+https://theplot.tv)';

/** A story older than this is not news any more and is not picked up. */
export const NEWS_MAX_AGE_DAYS = 3;
/** Rows are deleted after this long. */
export const NEWS_KEEP_DAYS = 30;

/**
 * How well known a title must be before a headline is believed to be about
 * it, as TMDB's vote_count. A title named in quotes needs less than one that
 * only shares its name with a feed category. A title released in the last
 * year or not out yet has few votes by nature and is accepted without them.
 */
export const MIN_VOTES_QUOTED = 25;
export const MIN_VOTES_CATEGORY = 150;

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201C', rdquo: '\u201D',
  ndash: '\u2013', mdash: '\u2014', hellip: '\u2026',
};

function codePoint(value) {
  // Half of a surrogate pair is not a character, and Postgres refuses it.
  const usable = Number.isInteger(value) && value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff);
  return usable ? String.fromCodePoint(value) : '';
}

/** Decode the HTML entities a feed uses. Unknown names are left as they are. */
export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => codePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name) => NAMED_ENTITIES[name.toLowerCase()] ?? whole);
}

/** A feed field as plain text: CDATA unwrapped, markup removed, whitespace collapsed. */
export function plainText(raw) {
  const unwrapped = String(raw ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // Decoded twice: a field outside CDATA carries its markup as entities
  // ("&lt;i&gt;"), and an ampersand inside that is escaped again.
  return decodeEntities(decodeEntities(unwrapped).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function firstTag(block, name) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return match ? match[1] : '';
}

function allTags(block, name) {
  const pattern = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
  return [...block.matchAll(pattern)].map(match => match[1]);
}

/**
 * The stories in an RSS 2.0 feed. Reads the headline, link, date and category
 * labels only. The description and body are never read, so they cannot be
 * stored or shown by mistake.
 *
 * @param {string} xml
 * @returns {{ headline: string, url: string, publishedAt: string | null, categories: string[] }[]}
 */
export function parseFeed(xml) {
  const items = String(xml ?? '').match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  return items.map((block) => {
    const published = Date.parse(plainText(firstTag(block, 'pubDate')));
    return {
      headline: plainText(firstTag(block, 'title')),
      url: plainText(firstTag(block, 'link')),
      publishedAt: Number.isNaN(published) ? null : new Date(published).toISOString(),
      categories: allTags(block, 'category').map(plainText).filter(Boolean),
    };
  }).filter(item => item.headline && item.url);
}

/**
 * Is this link the publication's own article? A feed item pointing anywhere
 * else (a partner site, a tracker, plain http) is not stored.
 * @param {NewsSource} source
 * @param {string} url
 */
export function isSourceUrl(source, url) {
  // The link is stored as the feed wrote it, so it must already be in the
  // shape news_posts.url accepts. A URL parser is more forgiving than that
  // ("HTTPS://", "https:/host"), and one refused row would fail a whole write.
  if (typeof url !== 'string' || !url.startsWith('https://') || url.length > NEWS_URL_MAX) return false;
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
  return source.hosts.some(host => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`));
}

// Sections that are not about a movie or a show, whatever the headline quotes.
const OFF_TOPIC = new Set([
  'politics', 'sports', 'music', 'theater', 'theatre', 'broadway', 'fashion',
  'royals', 'lifestyle', 'shopping', 'deals', 'obituaries',
]);

const OBITUARY = /\b(dies|dead at \d+|obituary)\b/i;

/**
 * Why a story is not for Home, or null when it may be. Checked before any
 * TMDB call is spent on it.
 * @param {{ headline?: string, categories: string[], publishedAt: string | null }} item
 * @param {NewsSource} source
 * @param {Date} now
 * @returns {'undated' | 'old' | 'off_topic' | 'not_news' | null}
 */
export function skipReason(item, source, now) {
  if (!item.publishedAt) return 'undated';
  const age = now.getTime() - Date.parse(item.publishedAt);
  // A date a day or more ahead is a broken feed, not a scoop.
  if (age > NEWS_MAX_AGE_DAYS * 86_400_000 || age < -86_400_000) return 'old';
  const labels = item.categories.map(label => label.toLowerCase());
  if (labels.some(label => OFF_TOPIC.has(label))) return 'off_topic';
  // A death notice names the person's films in quotes. It is about the person,
  // and a poster over it would be wrong whichever title was picked.
  if (OBITUARY.test(String(item.headline ?? ''))) return 'off_topic';
  if (source.newsOnly && !labels.some(label => /\bnews\b/.test(label))) return 'not_news';
  return null;
}

// Category labels that are sections, companies or services, never the title a
// story is about, even though a film or show with that exact name may exist.
const GENERIC_LABELS = new Set([
  'news', 'tv', 'film', 'movies', 'movie', 'television', 'streaming', 'box office',
  'awards', 'reviews', 'review', 'features', 'interviews', 'trailers', 'casting',
  'international', 'business', 'breaking news', 'exclusive', 'festivals', 'animation',
  'documentary', 'horror', 'comedy', 'drama', 'reality tv', 'celebrity',
  'netflix', 'hulu', 'max', 'hbo', 'hbo max', 'disney', 'disney plus', 'apple tv',
  'apple tv plus', 'prime video', 'amazon', 'paramount', 'paramount plus', 'peacock',
  'marvel', 'dc', 'pixar', 'universal', 'warner bros', 'sony', 'lionsgate', 'neon', 'a24',
  'bbc', 'cnn', 'abc', 'nbc', 'cbs', 'fox', 'fox news', 'espn', 'oscars', 'emmys',
  'golden globes', 'cannes', 'sundance',
].map(normalizeTitle));

/** Lower-case words of a string, accents and punctuation removed, articles kept. */
function wordsOf(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * The names in a headline that could be the title it is about, most trusted
 * first. For each name in single quotes (how the trade press sets a title),
 * in headline order:
 *   1. the one feed label that contains it, when it is a shortened form: the
 *      press writes 'Doomsday' for a film the feed labels "Avengers: Doomsday",
 *      and the short form alone would find a different, older film;
 *   2. the quoted name itself, marked `labelled` when a feed label says the
 *      same thing.
 * Then any feed label that appears word for word in the headline.
 * Double quotes are speech in these publications and are not read as titles.
 *
 * `expanded` marks a label standing in for a shortened quoted name (1), and
 * `short` the quoted name that follows it (2): see preferCurrentMatch. `season`
 * is the season number the headline names ("Season 3", "Season Two"), or null.
 * `kind` is 'tv' or 'movie' when the headline says which (kindNamed), or null.
 *
 * @param {{ headline: string, categories: string[] }} item
 * @returns {{ text: string, quoted: boolean, labelled: boolean, expanded: boolean, short: boolean, season: number | null, kind: 'movie' | 'tv' | null }[]}
 */
export function headlineCandidates(item) {
  const headline = String(item.headline ?? '');
  const quoted = [];
  // The closing mark must not be followed by a letter or digit, so the
  // apostrophe in 'Grey's Anatomy' does not end the title early.
  for (const pattern of [
    /\u2018([^\u2018\u201C\u201D]{2,80}?)\u2019(?![\p{L}\p{N}])/gu,
    /(?<![\p{L}\p{N}])'([^']{2,80}?)'(?![\p{L}\p{N}])/gu,
  ]) {
    for (const match of headline.matchAll(pattern)) {
      const text = match[1].trim();
      if (normalizeTitle(text).length >= 2) quoted.push({ text, at: match.index ?? 0 });
    }
  }
  quoted.sort((a, b) => a.at - b.at);

  const labelKeys = new Map();
  for (const label of item.categories ?? []) {
    const key = normalizeTitle(label);
    if (key.length >= 3 && !GENERIC_LABELS.has(key) && !labelKeys.has(key)) labelKeys.set(key, label);
  }

  const out = [];
  const seen = new Set();
  const season = seasonNamed(headline);
  const kind = kindNamed(headline);
  const add = (text, isQuoted, labelled, expanded = false, short = false) => {
    const key = normalizeTitle(text);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    out.push({ text, quoted: isQuoted, labelled, expanded, short, season, kind });
    return true;
  };
  for (const q of quoted) {
    const key = normalizeTitle(q.text);
    const longer = [...labelKeys].filter(([labelKey]) => labelKey !== key && ` ${labelKey} `.includes(` ${key} `));
    // Two labels containing it (a film and its sequel, say) settle nothing.
    const expanded = longer.length === 1 && add(longer[0][1], true, true, true);
    add(q.text, true, labelKeys.has(key), false, expanded);
  }
  // normalizeTitle drops a leading article, so the headline is folded with
  // every word kept: a label is matched as whole words anywhere in it.
  const words = ` ${wordsOf(headline)} `;
  for (const [key, label] of labelKeys) {
    if (words.includes(` ${key} `)) add(label, false, true);
  }
  return out;
}

// Among little-known current titles sharing a name, the most popular is
// believed only when it has some popularity of its own and several times the
// next one's. Measured on 2026-12-28: 22.3 against 2.8 and 6.1 against 1.3 for
// two right answers; 0.18 against 0.02 for a wrong one.
const LEAD_MIN_POPULARITY = 3;
const LEAD_FACTOR = 4;

const SEASON_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** The season number a headline names ("Season 3", "Season Two"), or null. */
function seasonNamed(headline) {
  const found = /\bseason\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.exec(String(headline ?? ''));
  if (!found) return null;
  const word = found[1].toLowerCase();
  const number = /^\d+$/.test(word) ? Number(word) : SEASON_WORDS.indexOf(word) + 1;
  return number >= 1 ? number : null;
}

/**
 * Whether a show could be the one whose season `season` is in the news. A
 * series rarely takes more than three years a season, so one that began long
 * before that is a different show of the same name: "'One Piece' Season 3" is
 * the 2023 series, not the anime that began in 1999.
 */
function fitsSeason(result, season, now) {
  if (result?.media_type !== 'tv') return false;
  const year = yearFrom(result.first_air_date);
  return year === null || year >= now.getUTCFullYear() - (season * 3 + 2);
}

const TV_WORDS = /\b(?:seasons?|series|episodes?|showrunners?|finale|renew(?:s|ed|al)?|tv|television|sitcom|miniseries)\b/i;
const MOVIE_WORDS = /\b(?:box office|films?|movies?|screenplay|theatrical|biopic|pic|feature|sequel)\b/i;

/**
 * What kind of title a headline says it is about, when it says: 'tv' for
 * "series", "season", "episode"; 'movie' for "film", "box office",
 * "screenplay". Null when it says neither, or both.
 */
function kindNamed(headline) {
  const text = String(headline ?? '');
  const tv = TV_WORDS.test(text);
  const movie = MOVIE_WORDS.test(text);
  if (tv === movie) return null;
  return tv ? 'tv' : 'movie';
}

function isRecent(result, now) {
  const year = yearFrom(result?.release_date ?? result?.first_air_date);
  // No date yet means announced and not out: as current as a title gets.
  return year === null || year >= now.getUTCFullYear() - 1;
}

/**
 * The movie or show a candidate name refers to, from TMDB /search/multi
 * results, or null. The name must equal the title exactly once both are
 * normalised, and the title must be either established (enough votes) or
 * current. One word is too easily something else, so it is held to more:
 *   - a one-word feed label ("Cuba", "Alone") may be a place or a plain word,
 *     so the title has to be established, and being current is not enough;
 *   - one quoted word the feed does not also label may be a scare quote
 *     ('Relentless' scrutiny) or a shortened title ('Jumanji' for this year's
 *     sequel), so the title has to be current, and an old one is not believed.
 * A current title with too few votes to be established is believed only when
 * it is the one such title of that name, or plainly the one people are looking
 * at (LEAD_MIN_POPULARITY, LEAD_FACTOR): seven little-known films called
 * 'Thoughts and Prayers' cannot say which one a headline means, while this
 * month's 'Artificial' stands well clear of a namesake.
 * A headline that says what kind of thing it is about ("series", "box
 * office": kindNamed) or names a season (fitsSeason) rules out titles of the
 * same name that are not that. When several still qualify, the most popular
 * is believed only when it is the one current title among them or stands well
 * clear of the next; otherwise the answer is null. The rule throughout: a
 * story left out costs nothing, and a story on the wrong title is a mistake
 * people see.
 *
 * @param {any[]} results
 * @param {{ text: string, quoted: boolean, labelled?: boolean, season?: number | null, kind?: 'movie' | 'tv' | null }} candidate
 * @param {Date} now
 * @returns {any | null}
 */
export function selectNewsMatch(results, candidate, now) {
  const wanted = normalizeTitle(candidate.text);
  if (!wanted) return null;
  const minVotes = candidate.quoted ? MIN_VOTES_QUOTED : MIN_VOTES_CATEGORY;
  const oneWord = !wanted.includes(' ');
  const currentCounts = candidate.quoted || !oneWord;
  const oldCounts = !(oneWord && candidate.quoted && !candidate.labelled);
  const isEstablished = (result) => (Number(result.vote_count) || 0) >= minVotes;
  const named = (results ?? []).filter((result) => {
    if (result?.media_type !== 'movie' && result?.media_type !== 'tv') return false;
    if (result.adult || !Number.isInteger(result.id) || result.id <= 0) return false;
    const names = [titleFrom(result), result.original_title, result.original_name].map(normalizeTitle);
    return names.includes(wanted);
  });
  const popularityOf = (result) => Number(result.popularity) || 0;
  const littleKnown = named.filter((result) => isRecent(result, now) && !isEstablished(result))
    .sort((a, b) => popularityOf(b) - popularityOf(a));
  const leads = littleKnown.length === 1 || (littleKnown.length > 1
    && popularityOf(littleKnown[0]) >= LEAD_MIN_POPULARITY
    && popularityOf(littleKnown[0]) >= LEAD_FACTOR * popularityOf(littleKnown[1]));
  const qualifying = named.filter((result) => {
    if (isEstablished(result)) return isRecent(result, now) ? true : oldCounts;
    return currentCounts && leads && result === littleKnown[0];
  });
  // What the headline itself says narrows it, and never widens it: a story
  // about a series is not about a film of the same name, and a story about
  // season 3 is not about a show that could not be on its third season.
  let accepted = qualifying;
  if (candidate.kind) accepted = accepted.filter((result) => result.media_type === candidate.kind);
  if (candidate.season) accepted = accepted.filter((result) => fitsSeason(result, candidate.season, now));
  if (accepted.length <= 1) return accepted[0] ?? null;
  // Several titles of this name qualify. The story is believed to be about
  // the most popular one only when nothing else is a serious rival: it is the
  // one current title among them, or it stands well clear of the next. If
  // not, the story is left out.
  const ranked = [...accepted].sort((a, b) => popularityOf(b) - popularityOf(a));
  const [first, second] = ranked;
  const onlyCurrent = isRecent(first, now) && ranked.slice(1).every((result) => !isRecent(result, now));
  const wellClear = popularityOf(first) >= LEAD_MIN_POPULARITY && popularityOf(first) >= LEAD_FACTOR * popularityOf(second);
  return onlyCurrent || wellClear ? first : null;
}

/**
 * Which match to believe when a quoted name was shortened: the one found under
 * the longer feed label (`expandedMatch`), or the one found under the name as
 * the headline wrote it (`shortMatch`). The label wins, except when it found
 * an old title and the name as written is a current one: the feed labels this
 * year's 'Harry Potter' series with its first season's name, which is also
 * the 2001 film.
 *
 * @param {any | null} expandedMatch
 * @param {any | null} shortMatch
 * @param {Date} now
 * @returns {any | null}
 */
export function preferCurrentMatch(expandedMatch, shortMatch, now) {
  if (!expandedMatch) return shortMatch ?? null;
  if (shortMatch && !isRecent(expandedMatch, now) && isRecent(shortMatch, now)) return shortMatch;
  return expandedMatch;
}
