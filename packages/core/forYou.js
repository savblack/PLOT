// For You (issue #1872, Figma "For You" frames): one pick at a time, each
// with an honest one-line reason. Movies, shows and anime from TMDB, and
// since 23 Dec 2026 books, games and anime from the catalog
// (catalogPicks.js), mixed under All.
//
// Everything in the feed is free, and there are no Premium controls on it.
// The feed itself is never blocked.
//
// Pure rules live here; useForYou.js fetches and saves. Shared by web and
// iPhone.

import { pickKind } from './onboardingPick5.js';
import { runtimeLabel } from './homeStageB.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';
import { forYouLocked, leadWithTrackable, mixForYouDeck, CATALOG_SHARE_BASE } from './catalogPicks.js';

/**
 * The media chips, in order. `all` is the default. Books and Games while the
 * catalog is on; Anime holds anime from TMDB and from the anime and manga
 * catalogue alike (Savannah, 23 Dec 2026).
 *
 * `new` is not a kind: it is the old New Releases page folded into For You
 * (24 Dec 2026). It deals its own deck of movies and shows out in the last
 * FOR_YOU_NEW_DAYS (buildForYouNewCards), loaded only when it is chosen.
 */
export const FOR_YOU_FILTERS = /** @type {const} */ (['all', 'new', 'movie', 'tv', 'anime', ...(MEDIA_CATALOG_ENABLED ? /** @type {const} */ (['book', 'game']) : [])]);

/** How far back the New chip looks, in days (tmdb.getRecentReleases). */
export const FOR_YOU_NEW_DAYS = 30;

/**
 * The original languages the New chip keeps beyond English, by the viewer's
 * region (profiles.region, the same code as the watch region for providers).
 * New is English-language only by default, so a Turkish series does not lead
 * an American viewer's New; a region where another language is what people
 * watch adds it here (Savannah, 24 Dec 2026: Japan adds Japanese). KR or IN
 * can join later with one line each.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const FOR_YOU_NEW_EXTRA_LANGUAGES = Object.freeze({
  JP: Object.freeze(['ja']),
});

/**
 * The original languages (TMDB `original_language`, ISO 639-1) the New chip
 * keeps for a region: English, plus that region's own from
 * FOR_YOU_NEW_EXTRA_LANGUAGES.
 * @param {string | null | undefined} region ISO 3166-1 alpha-2, any case.
 * @returns {string[]}
 */
export function forYouNewLanguages(region) {
  const extra = FOR_YOU_NEW_EXTRA_LANGUAGES[String(region || '').toUpperCase()] ?? [];
  return ['en', ...extra];
}

/**
 * The chip a link asks for (`/for-you?filter=new`), or `all` when it names
 * no chip this build has.
 * @param {unknown} value
 * @returns {typeof FOR_YOU_FILTERS[number]}
 */
export function forYouFilterFrom(value) {
  const id = Array.isArray(value) ? value[0] : value;
  return /** @type {readonly string[]} */ (FOR_YOU_FILTERS).includes(/** @type {string} */ (id))
    ? /** @type {typeof FOR_YOU_FILTERS[number]} */ (id)
    : 'all';
}

const KIND_IDS = ['movie', 'tv', 'anime', 'book', 'game'];

// No Premium controls. Until 22 Dec 2026 a Free viewer saw four locked chips
// here (Advanced filters, Mood, Media mix, The titles behind each pick). None
// was ever built, so a member who paid got nothing in their place. Plot does
// not advertise what it does not have: a control comes back only in the change
// that builds it and makes it work for Premium.

/** After "Seen it", how long the stars stay before the feed moves on. */
export const RATE_LINGER_MS = 3000;
/** The swipe hint shows for this many moves of a first session. */
export const SWIPE_HINT_MOVES = 3;
/** Cards listed under "Coming up". */
export const COMING_UP_COUNT = 3;
/** Hidden titles remembered per device. Oldest drop off first. */
const HIDDEN_CAP = 500;

/**
 * @typedef {'movie' | 'tv' | 'anime' | 'book' | 'game'} ForYouKind the chip a card counts under
 * @typedef {{ type: 'watched', title: string, stars: number }
 *   | { type: 'saved', titles: string[] }
 *   | { type: 'trending', kind: ForYouKind }
 *   | { type: 'new', kind: ForYouKind, date: string, cinema: boolean }
 *   | import('./catalogPicks.js').CatalogReason} ForYouReason
 * `watched`: TMDB recommends it from a title the viewer watched (`stars` is
 * their rating out of five, 0 when unrated). `saved`: from titles on their
 * watchlist, before there is any history. `trending`: taste is not known yet.
 * `new`: out in the last few weeks (the New chip); `date` is YYYY-MM-DD and
 * `cinema` says a movie opened in theaters rather than at home.
 * `similar`, `author`, `adapted` and `popular` are a book, game or anime
 * (catalogPicks.js catalogCards).
 */

/**
 * @typedef {object} ForYouCard
 * @property {string} key `${media_type}:${id}`, or `media:${catalogId}` for a book, game or anime
 * @property {any} item a TMDB title (id, media_type, title, poster_path, …),
 *   or a catalog item (id, kind, title, coverUrl, year, creator, overview)
 * @property {ForYouKind} kind
 * @property {ForYouReason} reason
 * @property {boolean} [catalog] a book, game or anime from the catalog
 */

/**
 * @typedef {object} ForYouPrefs what "Not for me" has taught this device
 * @property {string[]} hidden card keys the viewer turned down
 * @property {number[]} lessGenres TMDB genre ids to show less of
 * @property {ForYouKind[]} fewerKinds kinds to show fewer of
 * @property {number} moves cards moved past, for the first-session hint
 */

/** @param {string} userId */
export function forYouPrefsKey(userId) {
  return `plot.forYou.${userId}`;
}

/** Where a device notes that the swipe-up hint on For You has played. @param {string} userId */
export function forYouSwipeHintSeenKey(userId) {
  return `plot.forYou.swipeHintSeen.${userId}`;
}

/**
 * "Picks are getting personal" waits until someone has moved through this many
 * picks, so it follows something they did (Savannah, 27 Dec 2026). iPhone only so far.
 */
export const FOR_YOU_PERSONAL_AFTER = 3;

/** Where a device notes that "Picks are getting personal" has been shown. @param {string} userId */
export function forYouPersonalSeenKey(userId) {
  return `plot.forYou.personalSeen.${userId}`;
}

/** @returns {ForYouPrefs} */
export function emptyForYouPrefs() {
  return { hidden: [], lessGenres: [], fewerKinds: [], moves: 0 };
}

/**
 * @param {string | null | undefined} value
 * @returns {ForYouPrefs}
 */
export function parseForYouPrefs(value) {
  if (!value) return emptyForYouPrefs();
  try {
    const raw = JSON.parse(value);
    return {
      hidden: Array.isArray(raw?.hidden) ? raw.hidden.filter(k => typeof k === 'string').slice(-HIDDEN_CAP) : [],
      lessGenres: Array.isArray(raw?.lessGenres) ? raw.lessGenres.map(Number).filter(Number.isFinite) : [],
      fewerKinds: Array.isArray(raw?.fewerKinds) ? raw.fewerKinds.filter(k => KIND_IDS.includes(k)) : [],
      moves: Number.isFinite(raw?.moves) ? Math.max(0, Math.floor(raw.moves)) : 0,
    };
  } catch {
    return emptyForYouPrefs();
  }
}

/** @param {ForYouPrefs} prefs */
export function serialiseForYouPrefs(prefs) {
  return JSON.stringify({ ...prefs, hidden: prefs.hidden.slice(-HIDDEN_CAP) });
}

/** @param {ForYouPrefs} prefs @param {string} key */
export function hideCard(prefs, key) {
  return prefs.hidden.includes(key) ? prefs : { ...prefs, hidden: [...prefs.hidden, key] };
}

/**
 * Undo "Not for me": the card comes back, and so does anything its reason
 * chips added.
 * @param {ForYouPrefs} prefs
 * @param {string} key
 * @param {{ genre?: number | null, kind?: ForYouKind | null }} [added]
 */
export function unhideCard(prefs, key, added = {}) {
  return {
    ...prefs,
    hidden: prefs.hidden.filter(k => k !== key),
    lessGenres: added.genre == null ? prefs.lessGenres : prefs.lessGenres.filter(id => id !== added.genre),
    fewerKinds: added.kind == null ? prefs.fewerKinds : prefs.fewerKinds.filter(k => k !== added.kind),
  };
}

/** @param {ForYouPrefs} prefs @param {number} genreId */
export function showLessGenre(prefs, genreId) {
  return prefs.lessGenres.includes(genreId) ? prefs : { ...prefs, lessGenres: [...prefs.lessGenres, genreId] };
}

/** @param {ForYouPrefs} prefs @param {ForYouKind} kind */
export function showFewerKind(prefs, kind) {
  return prefs.fewerKinds.includes(kind) ? prefs : { ...prefs, fewerKinds: [...prefs.fewerKinds, kind] };
}

/** @param {ForYouPrefs} prefs */
export function noteMove(prefs) {
  return prefs.moves >= SWIPE_HINT_MOVES ? prefs : { ...prefs, moves: prefs.moves + 1 };
}

/** Whether the first-session swipe hint still shows. @param {ForYouPrefs} prefs */
export function showSwipeHint(prefs) {
  return prefs.moves < SWIPE_HINT_MOVES;
}

const cardKey = (item) => `${item.media_type === 'movie' ? 'movie' : 'tv'}:${Number(item.id)}`;

/**
 * Build the feed. Personal picks lead; trending fills in behind them and is
 * all there is before taste is known. A title the viewer has, or turned
 * down, is never dealt. "Show less" asks are honoured softly: those cards
 * move to the back instead of vanishing, so the feed cannot run dry.
 *
 * @param {{
 *   forYou?: any[],
 *   because?: { seed: { title: string }, items: any[] } | null,
 *   saved?: { titles: string[], items: any[] } | null,
 *   trending?: any[],
 *   owned?: Set<string>,
 *   prefs?: ForYouPrefs,
 *   starsByTitle?: Map<string, number>,
 * }} input `forYou` and `because` are the recommendation shelves
 *   (recommendations.js); `saved` is TMDB's recommendations for watchlist
 *   titles; `starsByTitle` maps a watched title to the viewer's stars.
 * @returns {ForYouCard[]}
 */
export function buildForYouFeed({ forYou = [], because = null, saved = null, trending = [], owned = new Set(), prefs = emptyForYouPrefs(), starsByTitle = new Map() } = {}) {
  const hidden = new Set(prefs.hidden);
  const seen = new Set();
  /** @type {ForYouCard[]} */
  const front = [];
  /** @type {ForYouCard[]} */
  const back = [];
  const add = (raw, reasonFor) => {
    if (!raw || !raw.poster_path) return;
    const item = { ...raw, id: Number(raw.id), media_type: raw.media_type === 'movie' ? 'movie' : 'tv', title: raw.title || raw.name || '' };
    const key = cardKey(item);
    if (!Number.isFinite(item.id) || item.id === 0 || seen.has(key) || owned.has(key) || hidden.has(key)) return;
    seen.add(key);
    const kind = pickKind(item);
    const card = { key, item, kind, reason: reasonFor(kind) };
    const less = prefs.fewerKinds.includes(kind) || (item.genre_ids ?? []).some(id => prefs.lessGenres.includes(id));
    (less ? back : front).push(card);
  };
  const watched = (title) => () => ({ type: /** @type {const} */ ('watched'), title, stars: starsByTitle.get(title) ?? 0 });
  for (const item of forYou) add(item, item._because ? watched(item._because) : (kind) => ({ type: 'trending', kind }));
  for (const item of because?.items ?? []) add(item, watched(because?.seed?.title ?? ''));
  for (const item of saved?.items ?? []) add(item, () => ({ type: 'saved', titles: saved?.titles ?? [] }));
  for (const item of trending) add(item, (kind) => ({ type: 'trending', kind }));
  return [...front, ...back];
}

/**
 * The New chip's deck: movies and shows out in the last FOR_YOU_NEW_DAYS, from
 * tmdb.getRecentReleases (three TMDB requests through the proxy, made only
 * when New is chosen). Nothing the viewer already has or turned down, nothing
 * dated after today, nothing without a poster, and only the original languages
 * forYouNewLanguages allows for the viewer's region (English everywhere, plus
 * Japanese in Japan). Most popular first. "Show less" asks move a card to the
 * back, and a free plan's own picks lead (leadWithTrackable).
 * Books and games are not part of it: the catalog has no cheap release date.
 *
 * @param {{
 *   movies?: any[],
 *   tv?: any[],
 *   owned?: Set<string>,
 *   prefs?: ForYouPrefs,
 *   today?: string,
 *   access?: import('./freeType.js').TypeAccess | null,
 *   region?: string | null,
 * }} input `movies` carry `_cinema` from getRecentReleases; `today` is YYYY-MM-DD;
 *   `region` is the viewer's (forYouNewLanguages).
 * @returns {ForYouCard[]}
 */
export function buildForYouNewCards({ movies = [], tv = [], owned = new Set(), prefs = emptyForYouPrefs(), today = '', access = null, region = null } = {}) {
  const hidden = new Set(prefs.hidden);
  const languages = new Set(forYouNewLanguages(region));
  const seen = new Set();
  /** @type {ForYouCard[]} */
  const front = [];
  /** @type {ForYouCard[]} */
  const back = [];
  const merged = [
    ...movies.map(m => ({ ...m, media_type: 'movie' })),
    ...tv.map(s => ({ ...s, media_type: 'tv' })),
  ].sort((a, b) => (Number(b.popularity) || 0) - (Number(a.popularity) || 0));
  const dealable = [];
  for (const raw of merged) {
    if (!raw?.poster_path || !languages.has(String(raw.original_language || '').toLowerCase())) continue;
    const date = String(raw.release_date || raw.first_air_date || '').slice(0, 10);
    if (!date || (today && date > today)) continue;
    const item = { ...raw, id: Number(raw.id), title: raw.title || raw.name || '', _date: date };
    const key = cardKey(item);
    if (!Number.isFinite(item.id) || item.id === 0 || seen.has(key) || owned.has(key) || hidden.has(key)) continue;
    seen.add(key);
    dealable.push(item);
  }
  for (const { _date: date, ...item } of dealable) {
    const key = cardKey(item);
    const kind = pickKind(item);
    /** @type {ForYouCard} */
    const card = { key, item, kind, reason: { type: 'new', kind, date, cinema: item.media_type === 'movie' && item._cinema === true } };
    const less = prefs.fewerKinds.includes(kind) || (item.genre_ids ?? []).some(id => prefs.lessGenres.includes(id));
    (less ? back : front).push(card);
  }
  return leadWithTrackable([...front, ...back], card => forYouLocked(card, access));
}

/**
 * The deck For You deals: the movie and TV feed (buildForYouFeed) with books,
 * games and anime dealt in under All at `share` (catalogShare), cards the
 * viewer asked to see fewer of moved to the back, and, on a free plan, the
 * picks it can save leading with a locked one in every few as the prompt to
 * upgrade (leadWithTrackable). With no access known nothing is locked.
 * @param {{ screenCards?: ForYouCard[], catalogCards?: ForYouCard[], share?: number, prefs?: ForYouPrefs, access?: import('./freeType.js').TypeAccess | null }} input
 * @returns {ForYouCard[]}
 */
export function buildForYouDeck({ screenCards = [], catalogCards = [], share = CATALOG_SHARE_BASE, prefs = emptyForYouPrefs(), access = null } = {}) {
  const less = (card) => prefs.fewerKinds.includes(card.kind);
  const catalog = [...catalogCards.filter(c => !less(c)), ...catalogCards.filter(less)];
  const mixed = mixForYouDeck(screenCards, catalog, share);
  return leadWithTrackable(mixed, card => forYouLocked(card, access));
}

/**
 * A refreshed deck (pull down on For You): the picks already shown go to the
 * back, in their order, so the first card after a refresh is one the viewer
 * has not been dealt yet. With nothing new left the order is unchanged.
 * @param {ForYouCard[]} cards
 * @param {Set<string>} passed the keys of the picks already shown
 * @returns {ForYouCard[]}
 */
export function passedToBack(cards, passed) {
  if (!passed?.size) return cards;
  return [...cards.filter(card => !passed.has(card.key)), ...cards.filter(card => passed.has(card.key))];
}

/**
 * @param {ForYouCard[]} cards
 * @param {typeof FOR_YOU_FILTERS[number]} filter
 */
export function filterForYou(cards, filter) {
  return filter === 'all' ? cards : cards.filter(card => card.kind === filter);
}

/**
 * The sentence for a reason, from the copy group the caller passes
 * (FOR_YOU.reason for the line on the card, FOR_YOU.why for "Why this pick").
 * @param {ForYouReason} reason
 * @param {Record<string, (...args: any[]) => string>} copy
 */
export function reasonText(reason, copy) {
  switch (reason?.type) {
    case 'watched': return copy.watched(reason.title, reason.stars);
    case 'saved': return copy.saved(reason.titles);
    case 'similar': return copy.similar(reason.seedKind, reason.title);
    case 'author': return copy.author(reason.name);
    case 'adapted': return copy.adapted(reason.title);
    case 'popular': return copy.popular(reason.kind);
    case 'new': return copy.new(reason.kind, reason.date, reason.cinema);
    default: return copy.trending(/** @type {any} */ (reason)?.kind);
  }
}

/** Whether a card's reason comes from the viewer's own titles. @param {ForYouCard | null | undefined} card */
export function isPersonalPick(card) {
  return ['watched', 'saved', 'similar', 'author', 'adapted'].includes(card?.reason.type ?? '');
}

/**
 * The stars a viewer gave each watched title, out of five, for the reason
 * line ("Because you rated Aftersun ★★★★★").
 * @param {Array<{ title?: string, rating?: number | null }>} history
 * @returns {Map<string, number>}
 */
export function starsByTitle(history) {
  const out = new Map();
  for (const row of history ?? []) {
    const stars = Math.round((Number(row?.rating) || 0) / 2);
    if (row?.title && stars > 0 && stars > (out.get(row.title) ?? 0)) out.set(row.title, stars);
  }
  return out;
}

/**
 * "2023 · 1h 46m · Romance" / "2017 · 3 seasons · Mystery": the parts, for
 * the caller to join. Details add the length; without them it is year and
 * genre.
 * @param {ForYouCard} card
 * @param {{ details?: any, genreNames?: Map<number, string>, seasons: (n: number) => string, episodes: (n: number) => string }} opts
 * @returns {string[]}
 */
export function forYouMeta(card, { details, genreNames, seasons, episodes }) {
  const item = card.item;
  // A book, game or anime from the catalog: its year and who made it.
  if (card.catalog) return [item.year ? String(item.year) : '', item.creator || ''].filter(Boolean);
  const year = String(item.release_date || item.first_air_date || details?.release_date || details?.first_air_date || '').slice(0, 4);
  let length = '';
  if (item.media_type === 'movie') length = runtimeLabel(details?.runtime);
  else if (card.kind === 'anime' && Number(details?.number_of_episodes) > 0) length = episodes(Number(details.number_of_episodes));
  else if (Number(details?.number_of_seasons) > 0) length = seasons(Number(details.number_of_seasons));
  const genre = details?.genres?.[0]?.name || genreNames?.get((item.genre_ids ?? [])[0]) || '';
  return [year, length, genre].filter(Boolean);
}

/**
 * The first sentence of a title's description, for the one line on the card.
 * @param {string | null | undefined} overview
 * @param {number} [max] longest line worth showing; a longer sentence is cut at a word.
 */
export function firstSentence(overview, max = 140) {
  const text = String(overview ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const end = text.search(/[.!?](\s|$)/);
  const sentence = end === -1 ? text : text.slice(0, end + 1);
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[,;:]$/, '')}…`;
}

/**
 * "Your taste so far": the genres that come up most across what the viewer
 * saved and watched, most common first.
 * @param {Array<{ genre_ids?: number[] }>} titles
 * @param {Map<number, string>} genreNames
 * @param {number} [limit]
 * @returns {string[]}
 */
export function tasteTags(titles, genreNames, limit = 5) {
  const counts = new Map();
  for (const title of titles ?? []) {
    for (const id of title?.genre_ids ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([id]) => genreNames.get(id))
    .filter(Boolean)
    .slice(0, limit);
}

/**
 * The reason chips under "Not for me": one for the card's first genre, one
 * for its kind.
 * @param {ForYouCard} card
 * @param {Map<number, string>} genreNames
 * @returns {{ genre: { id: number, name: string } | null, kind: ForYouKind }}
 */
export function notForMeChips(card, genreNames) {
  // The catalog's genres are words, not TMDB ids: a catalog card offers the kind only.
  const id = card.catalog ? undefined : (card.item.genre_ids ?? []).find(g => genreNames.has(g));
  return { genre: id == null ? null : { id, name: /** @type {string} */ (genreNames.get(id)) }, kind: card.kind };
}

/**
 * Where a signed-in person lands when the app opens (issue #1872): Home when
 * Up next has something, otherwise For You.
 * @param {{ upNextCount: number }} input
 * @returns {'home' | 'for-you'}
 */
export function stageBLanding({ upNextCount }) {
  return upNextCount > 0 ? 'home' : 'for-you';
}
