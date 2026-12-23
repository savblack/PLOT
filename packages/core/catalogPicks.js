// For You picks for books, games and anime (Savannah, 23 Dec 2026). Pure
// rules, shared by web and iPhone: what to ask catalog-search's `picks` mode
// for (one call per device per day), how each answer becomes a For You card
// with an honest reason, how many of them go under "All", and which ones a
// free plan locks behind Premium. Fetching and the daily keep are in
// useCatalogPicks.js.
//
// The decisions behind it:
// - Under All, about one pick in four is a book, game or anime, leaning
//   further that way for someone who saves more of them (catalogShare).
// - Book picks are "the book behind a film you loved", "more by authors you
//   finished", and popular books so the shelf is never empty.
// - Anime from TMDB and from the anime and manga catalogue share the one
//   Anime chip.
// - A free account sees picks from every kind as a prompt to upgrade. What its
//   plan cannot save is locked (forYouLocked), and its own picks lead
//   (leadWithTrackable).

import { hidesTrackControls, typeGroupFor } from './freeType.js';

/** At most this many seeds of each kind go into one request (the function's own caps). */
export const PICK_SEED_LIMITS = Object.freeze({ games: 5, anime: 5, authors: 3, screen: 3 });
/** The share of All that is books, games and anime for someone who saves none. */
export const CATALOG_SHARE_BASE = 0.25;
/** Never more than this, so movies and TV stay in the deck. */
export const CATALOG_SHARE_MAX = 0.6;
/** Picks a free account can act on before the first locked one. */
export const TRACKABLE_LEAD = 3;
/** After that, one locked pick in this many. */
export const LOCKED_EVERY = 4;

/** The chip a catalog kind counts under (Books holds audiobooks, Anime holds manga). */
const CHIP_OF_KIND = { book: 'book', audiobook: 'book', game: 'game', anime: 'anime', manga: 'anime' };

/**
 * @typedef {object} CatalogPicksRequest The body of catalog-search's `picks` mode.
 * @property {string[]} games IGDB ids of games played
 * @property {Array<{ kind: 'anime' | 'manga', id: string }>} anime AniList ids
 * @property {string[]} authors names of authors whose books were finished or loved
 * @property {Array<{ kind: 'movie' | 'tv', tmdbId: number }>} screen movies and shows loved (ids TMDB gave)
 * @property {Array<'book' | 'game' | 'anime'>} popular
 */

const positiveStars = (row) => Number(row?.rating) || 0;
const loved = (row) => row?.status === 'finished' || row?.status === 'in_progress' || positiveStars(row) >= 4;

/**
 * What to ask for: the person's own games, anime and manga, the authors of
 * books they finished or rated four stars or more, the movies and shows they
 * rated highest (for the books behind them), and the popular lists as a
 * floor. Most recently touched first, within each kind's cap.
 *
 * @param {{ mediaRows?: any[], history?: any[] }} input `mediaRows` are
 *   loadMediaLibrary rows; `history` the watched movies and shows (rating out
 *   of 10, newest first).
 * @returns {CatalogPicksRequest}
 */
export function catalogPickSeeds({ mediaRows = [], history = [] } = {}) {
  const games = [];
  const anime = [];
  const authors = [];
  for (const row of Array.isArray(mediaRows) ? mediaRows : []) {
    const item = row?.media_items;
    if (!item || !loved(row)) continue;
    const id = String(item.source_id ?? '');
    if (item.kind === 'game' && item.source === 'igdb' && /^[1-9]\d{0,11}$/.test(id)) {
      if (games.length < PICK_SEED_LIMITS.games && !games.includes(id)) games.push(id);
    } else if ((item.kind === 'anime' || item.kind === 'manga') && item.source === 'anilist' && /^[1-9]\d{0,11}$/.test(id)) {
      if (anime.length < PICK_SEED_LIMITS.anime && !anime.some(a => a.id === id)) anime.push({ kind: item.kind, id });
    } else if ((item.kind === 'book' || item.kind === 'audiobook') && (row.status === 'finished' || positiveStars(row) >= 4)) {
      const name = (Array.isArray(item.creators) ? item.creators : []).find(c => c?.role === 'author' || !c?.role)?.name;
      const clean = typeof name === 'string' ? name.trim() : '';
      if (clean.length >= 2 && clean.length <= 100 && authors.length < PICK_SEED_LIMITS.authors
        && !authors.some(a => a.toLowerCase() === clean.toLowerCase())) authors.push(clean);
    }
  }
  // The movies and shows behind "the book behind a film you loved": the
  // highest rated first, then the most recent.
  const watched = (Array.isArray(history) ? history : [])
    .map((row, at) => ({ row, at, tmdbId: Number(row?.tmdb_id) }))
    .filter(({ tmdbId }) => Number.isInteger(tmdbId) && tmdbId > 0)
    .sort((a, b) => (Number(b.row.rating) || 0) - (Number(a.row.rating) || 0) || a.at - b.at);
  const screen = [];
  for (const { row, tmdbId } of watched) {
    const kind = row.media_type === 'tv' ? 'tv' : 'movie';
    if (screen.some(s => s.kind === kind && s.tmdbId === tmdbId)) continue;
    screen.push({ kind, tmdbId });
    if (screen.length >= PICK_SEED_LIMITS.screen) break;
  }
  return { games, anime, authors, screen, popular: ['book', 'game', 'anime'] };
}

/**
 * A stable fingerprint of a request, so the day's keep is asked again when
 * the person's taste changed enough to change the question.
 * @param {CatalogPicksRequest} request
 */
export function catalogPicksRequestKey(request) {
  return JSON.stringify([
    request.games, request.anime.map(a => `${a.kind}:${a.id}`), request.authors.map(a => a.toLowerCase()),
    request.screen.map(s => `${s.kind}:${s.tmdbId}`),
  ]);
}

/** Per account, per device: the day's picks. @param {string} userId */
export function catalogPicksStorageKey(userId) {
  return `plot.forYou.catalogPicks.${userId}`;
}

/**
 * @param {string | null | undefined} raw
 * @param {{ day: string, request: string }} want today's day and request key
 * @returns {any[] | null} the kept picks when they are today's answer to the same request
 */
export function parseCatalogPicksKeep(raw, { day, request }) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value?.day === day && value?.request === request && Array.isArray(value?.picks) ? value.picks : null;
  } catch {
    return null;
  }
}

/** @param {{ day: string, request: string, picks: any[] }} keep */
export function serialiseCatalogPicksKeep(keep) {
  return JSON.stringify({ day: keep.day, request: keep.request, picks: keep.picks });
}

/**
 * The name each seed goes by, for the reason line: a game, anime or manga by
 * its provider id, a movie or show by its TMDB id.
 * @param {{ mediaRows?: any[], history?: any[] }} input
 * @returns {Map<string, string>} `game:<id>`, `anime:<id>`, `manga:<id>`, `movie:<id>`, `tv:<id>`
 */
export function seedTitles({ mediaRows = [], history = [] } = {}) {
  const out = new Map();
  for (const row of Array.isArray(mediaRows) ? mediaRows : []) {
    const item = row?.media_items;
    if (item?.kind && item.source_id != null && typeof item.title === 'string') out.set(`${item.kind}:${item.source_id}`, item.title);
  }
  for (const row of Array.isArray(history) ? history : []) {
    const id = Number(row?.tmdb_id);
    if (Number.isInteger(id) && row?.title) {
      const key = `${row.media_type === 'tv' ? 'tv' : 'movie'}:${id}`;
      if (!out.has(key)) out.set(key, String(row.title));
    }
  }
  return out;
}

/**
 * @typedef {{ type: 'similar', seedKind: 'game' | 'anime' | 'manga', title: string }
 *   | { type: 'author', name: string }
 *   | { type: 'adapted', title: string }
 *   | { type: 'popular', kind: 'book' | 'game' | 'anime' }} CatalogReason
 */

/**
 * A plain line of text from a catalog description, which AniList sends as
 * HTML.
 * @param {string | null | undefined} text
 */
export function plainDescription(text) {
  let s = String(text ?? '').replace(/<br\s*\/?>/gi, ' ');
  // Strip tags until none are left, then drop any stray angle bracket, so a
  // nested or broken tag can't leave markup behind.
  let prev;
  do { prev = s; s = s.replace(/<[^<>]*>/g, ''); } while (s !== prev);
  s = s.replace(/[<>]/g, '');
  // `&amp;` last, so "&amp;quot;" stays the literal text "&quot;".
  return s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

/**
 * The picks catalog-search answered, as For You cards. A pick the person
 * already has, or turned down, is never dealt; a pick whose seed has no name
 * here says it is popular instead of naming nothing.
 *
 * @param {any[]} picks `{ item, from, seed }` from loadCatalogPicks
 * @param {{ titles?: Map<string, string>, owned?: Set<string>, hidden?: Set<string> }} [opts]
 *   `owned` holds catalog item ids already in the library; `hidden` card keys.
 * @returns {import('./forYou.js').ForYouCard[]}
 */
export function catalogCards(picks, { titles = new Map(), owned = new Set(), hidden = new Set() } = {}) {
  const out = [];
  const seen = new Set();
  for (const pick of Array.isArray(picks) ? picks : []) {
    const raw = pick?.item;
    const chip = CHIP_OF_KIND[raw?.kind];
    if (!raw?.id || !chip || !raw.coverUrl || !raw.title) continue;
    const key = `media:${raw.id}`;
    if (seen.has(key) || owned.has(raw.id) || hidden.has(key)) continue;
    seen.add(key);
    /** @type {CatalogReason} */
    let reason = { type: 'popular', kind: chip };
    const seed = pick.seed;
    if (pick.from === 'similar' && seed && titles.has(`${seed.kind}:${seed.id}`)) {
      reason = { type: 'similar', seedKind: seed.kind, title: /** @type {string} */ (titles.get(`${seed.kind}:${seed.id}`)) };
    } else if (pick.from === 'author' && seed?.name) {
      reason = { type: 'author', name: String(seed.name) };
    } else if (pick.from === 'adapted' && seed && titles.has(`${seed.kind}:${seed.tmdbId}`)) {
      reason = { type: 'adapted', title: /** @type {string} */ (titles.get(`${seed.kind}:${seed.tmdbId}`)) };
    }
    out.push({
      key,
      catalog: true,
      kind: chip,
      item: {
        ...raw,
        // The card is drawn by the same view as a movie's: no TMDB poster, a whole cover address.
        poster_path: null,
        media_type: raw.kind,
        year: Number(raw.year) || null,
        creator: raw.creators?.[0]?.name ?? null,
        overview: plainDescription(raw.description),
      },
      reason,
    });
  }
  return /** @type {any} */ (out);
}

/**
 * How much of All is books, games and anime: about one in four, more for
 * someone whose library leans that way (their share of everything they
 * saved), never more than CATALOG_SHARE_MAX.
 * @param {{ mediaCount?: number, screenCount?: number }} counts
 */
export function catalogShare({ mediaCount = 0, screenCount = 0 } = {}) {
  const media = Math.max(0, Number(mediaCount) || 0);
  const screen = Math.max(0, Number(screenCount) || 0);
  if (!media) return CATALOG_SHARE_BASE;
  const theirs = media / (media + screen);
  return Math.min(CATALOG_SHARE_MAX, Math.max(CATALOG_SHARE_BASE, theirs));
}

/**
 * Books, games and anime in the order the person's library leans: whichever
 * of the three they save most of comes up most often, taking turns by
 * weight, so someone with twenty books and one game mostly sees books.
 * @param {import('./forYou.js').ForYouCard[]} cards catalog cards, each kind in its own best-first order
 * @param {any[]} mediaRows loadMediaLibrary rows
 */
export function orderByTaste(cards, mediaRows) {
  const weight = { book: 1, game: 1, anime: 1 };
  for (const row of Array.isArray(mediaRows) ? mediaRows : []) {
    const chip = CHIP_OF_KIND[row?.media_items?.kind];
    if (chip) weight[chip] += 1;
  }
  const queues = { book: [], game: [], anime: [] };
  for (const card of cards ?? []) queues[card.kind]?.push(card);
  const dealt = { book: 0, game: 0, anime: 0 };
  const out = [];
  while (out.length < (cards ?? []).length) {
    // The kind furthest behind its share goes next.
    let best = null;
    for (const kind of /** @type {const} */ (['book', 'game', 'anime'])) {
      if (!queues[kind].length) continue;
      const behind = dealt[kind] / weight[kind];
      if (best == null || behind < dealt[best] / weight[best]) best = kind;
    }
    if (best == null) break;
    out.push(queues[best].shift());
    dealt[best] += 1;
  }
  return out;
}

/**
 * Under All: the movie and TV deck with books, games and anime dealt in at
 * `share`, spread evenly so the first catalog pick comes early. Either side
 * running out leaves the rest of the other.
 * @param {import('./forYou.js').ForYouCard[]} screenCards
 * @param {import('./forYou.js').ForYouCard[]} catalog
 * @param {number} share 0 to 1
 */
export function mixForYouDeck(screenCards, catalog, share = CATALOG_SHARE_BASE) {
  const out = [];
  let s = 0;
  let c = 0;
  const a = screenCards ?? [];
  const b = catalog ?? [];
  while (s < a.length || c < b.length) {
    // A catalog card goes next whenever the deck so far holds fewer than its share.
    const wantCatalog = c < b.length && (s >= a.length || (c + 1) / (out.length + 1) <= share + 1e-9);
    if (wantCatalog) out.push(b[c++]);
    else out.push(a[s++]);
  }
  return out;
}

/**
 * Whether a pick is locked behind Premium: the person's free plan keeps
 * something else, so a save would be refused. Movies and TV follow the
 * Screen group whatever a card calls them.
 * @param {import('./forYou.js').ForYouCard} card
 * @param {import('./freeType.js').TypeAccess | null | undefined} access
 */
export function forYouLocked(card, access) {
  if (!card) return false;
  const kind = /** @type {any} */ (card).catalog ? card.item.kind : (card.item.media_type === 'movie' ? 'movie' : 'tv');
  return hidesTrackControls(access, kind);
}

/**
 * A free account's own picks lead: the first TRACKABLE_LEAD are ones it can
 * save, then a locked one in every LOCKED_EVERY, as the prompt to upgrade.
 * Everything else keeps its order.
 * @template T
 * @param {T[]} cards
 * @param {(card: T) => boolean} isLocked
 * @returns {T[]}
 */
export function leadWithTrackable(cards, isLocked) {
  const open = [];
  const locked = [];
  for (const card of cards ?? []) (isLocked(card) ? locked : open).push(card);
  if (!locked.length || !open.length) return [...open, ...locked];
  const out = [];
  let o = 0;
  let l = 0;
  while (o < open.length || l < locked.length) {
    const position = out.length + 1;
    const lockedTurn = position > TRACKABLE_LEAD && (position - TRACKABLE_LEAD - 1) % LOCKED_EVERY === 0;
    if (l < locked.length && (lockedTurn || o >= open.length)) out.push(locked[l++]);
    else out.push(open[o++]);
  }
  return out;
}

/** The free-plan group a pick belongs to, for the locked line. @param {import('./forYou.js').ForYouCard} card */
export function forYouGroup(card) {
  return typeGroupFor(/** @type {any} */ (card).catalog ? card.item.kind : 'movie');
}

/**
 * Home's For You card, from the same day's picks as For You: the movie and
 * TV picks (homeStageB.js homeForYouPicks) with books, games and anime dealt
 * in at `share`, and a free plan's own picks leading.
 * @param {{
 *   picks?: Array<{ item: any, because: string | null }>,
 *   catalog?: import('./forYou.js').ForYouCard[],
 *   share?: number,
 *   access?: import('./freeType.js').TypeAccess | null,
 * }} input
 * @returns {Array<{ key: string, item: any, because?: string | null, catalog?: boolean, reason?: CatalogReason, kind: string }>}
 */
export function homeForYouMixed({ picks = [], catalog = [], share = CATALOG_SHARE_BASE, access = null } = {}) {
  const screen = picks.map(p => ({ key: `${p.item.media_type}:${p.item.id}`, kind: p.item.media_type, item: p.item, because: p.because }));
  const mixed = mixForYouDeck(/** @type {any[]} */ (screen), catalog, share);
  return leadWithTrackable(mixed, card => forYouLocked(/** @type {any} */ (card), access));
}
