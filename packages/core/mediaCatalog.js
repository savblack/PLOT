/**
 * Shared catalog shapes for the stage D/E content types (books, audiobooks,
 * games, anime and manga). Pure functions only: no network, no env, no Supabase. The edge
 * function that talks to each provider calls these to turn a provider's
 * response into one `MediaItem` row, so web and mobile read the same shape.
 *
 * Sources (see the Plot pivot strategy, Notion):
 *   books      Open Library (search.json)
 *   games      IGDB (/v4/games)
 *   anime, manga  AniList (GraphQL Media)
 *   audiobooks Hardcover (GraphQL `search`, then the book's default audio edition)
 *
 * Never invent an external ID. Every `sourceId` here came from a provider
 * response, never from a hardcoded list.
 */

/**
 * @typedef {'book'|'audiobook'|'game'|'anime'|'manga'} MediaKind
 * @typedef {'books'|'games'|'anime'} MediaGroup
 *
 * @typedef {Object} MediaItem
 * @property {MediaKind} kind
 * @property {MediaGroup} group    Drives the free-type rule and the search chips.
 * @property {string} source       Provider name, e.g. 'openlibrary', 'igdb', 'anilist', 'hardcover'.
 * @property {string} sourceId     The provider's own ID, as a string.
 * @property {string} title
 * @property {string|null} releaseDate  ISO date (YYYY-MM-DD) or null.
 * @property {number|null} year
 * @property {string|null} coverUrl
 * @property {string|null} description
 * @property {string[]} genres
 * @property {Array<{name: string, role: string}>} creators
 * @property {Record<string, string|string[]>} externalIds
 * @property {Object} extension    Fields for the per-type table (media_book, media_audiobook, media_game, media_anime, media_manga).
 * @property {number|null} [reach]  How many people have rated or logged it at its source
 *   (IGDB `total_rating_count`, Open Library `readinglog_count`,
 *   AniList `popularity`, Hardcover `users_count`). Sent with search results
 *   so the list can be ordered (search.js resultReach); not stored in the catalog.
 * @property {string[]} [altTitles]  AniList only, search only: its other names, used to
 *   hide an anime TMDB already has (search.js anilistIsOnTmdb).
 */

/** Internal status scale. Every kind shares it; the UI shows the word that fits. */
export const MEDIA_STATUSES = ['planned', 'in_progress', 'finished', 'paused', 'dropped'];

/**
 * The word shown for each internal status, by kind. Mirrors the "Status vocab
 * by type" table in the strategy.
 */
export const STATUS_LABELS = {
  book: {
    planned: 'Want to read', in_progress: 'Reading', finished: 'Read',
    paused: 'Paused', dropped: "Didn't finish",
  },
  audiobook: {
    planned: 'Want to listen', in_progress: 'Listening', finished: 'Listened',
    paused: 'Paused', dropped: "Didn't finish",
  },
  game: {
    planned: 'Want to play', in_progress: 'Playing', finished: 'Finished',
    paused: 'Shelved', dropped: 'Dropped',
  },
  anime: {
    planned: 'Want to watch', in_progress: 'Watching', finished: 'Watched',
    paused: 'Paused', dropped: 'Dropped',
  },
  manga: {
    planned: 'Want to read', in_progress: 'Reading', finished: 'Read',
    paused: 'Paused', dropped: 'Dropped',
  },
};

/** The unit each kind's progress is stored in. */
export const PROGRESS_UNITS = {
  book: 'percent', audiobook: 'minutes', game: 'hours', anime: 'episodes', manga: 'chapters',
};

/** Estimated reading time, used only by stats and labeled as an estimate. */
export const MINUTES_PER_PAGE = 1.5;

/**
 * @param {MediaKind} kind
 * @param {string} status
 * @returns {string}
 */
export function statusLabel(kind, status) {
  return STATUS_LABELS[kind]?.[status] || '';
}

/**
 * @param {MediaKind} kind
 * @returns {MediaGroup}
 */
export function groupForKind(kind) {
  if (kind === 'anime' || kind === 'manga') return 'anime';
  return kind === 'game' ? 'games' : 'books';
}

// Open Library's "subjects" are library catalog headings, not genres: "Brothers
// and sisters", "Fiction, Romance, Historical, Regency", "series:Harry_Potter",
// "genre:tragedy", "Great Gatsby (Fitzgerald, F. Scott)". A tag row built from
// the first five was unreadable. So a subject only counts when it names one of
// these genres, and the tag is the genre's own name. More specific first.
const BOOK_GENRES = [
  ['Science fiction', ['science fiction', 'sci-fi', 'ciencia-ficcion', 'ciencia ficcion']],
  ['Historical fiction', ['historical fiction', 'fiction, historical']],
  ['Fantasy', ['fantasy']],
  ['Horror', ['horror']],
  ['Romance', ['romance', 'love stories']],
  ['Mystery', ['mystery', 'detective']],
  ['Thriller', ['thriller', 'suspense']],
  ['Crime', ['crime']],
  ['Dystopian', ['dystopia']],
  ['Adventure', ['adventure']],
  ['Tragedy', ['tragedy', 'tragedies']],
  ['Gothic', ['gothic']],
  ['Young adult', ['young adult']],
  ["Children's", ["children's", 'childrens', 'juvenile']],
  ['Comics', ['comic books', 'comics', 'graphic novel']],
  ['Poetry', ['poetry']],
  ['Short stories', ['short stories']],
  ['Biography', ['biography', 'autobiography']],
  ['Memoir', ['memoir']],
  ['Humor', ['humor', 'humour', 'satire']],
  ['Classics', ['classic']],
  ['Literary criticism', ['literary criticism', 'criticism and interpretation', 'history and criticism', 'study guides']],
  ['Drama', ['drama']],
  ['Nonfiction', ['nonfiction', 'non-fiction']],
];
/** The most genre tags a book shows. */
export const BOOK_GENRE_MAX = 4;

/**
 * A book's genre tags from Open Library subjects (or from tags stored before
 * this existed: it is safe to run on its own output). At most BOOK_GENRE_MAX,
 * in the order the subjects first name them. "Fiction" is kept only when
 * nothing more specific was found. A subject that names no known genre is
 * dropped, so a book can end up with none: no tags beats wrong ones.
 * @param {unknown} subjects
 * @returns {string[]}
 */
export function bookGenres(subjects) {
  const found = [];
  let fiction = false;
  for (const raw of Array.isArray(subjects) ? subjects : []) {
    if (typeof raw !== 'string') continue;
    // "genre:tragedy" names one; any other "word:" prefix is a catalog key.
    const prefixed = /^([a-z_]+):(.*)$/i.exec(raw.trim());
    if (prefixed && prefixed[1].toLowerCase() !== 'genre') continue;
    const text = (prefixed ? prefixed[2] : raw).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/_/g, ' ').trim();
    if (!text) continue;
    if (text === 'fiction') { fiction = true; continue; }
    const match = BOOK_GENRES.find(([, words]) => words.some((word) => text.includes(word)));
    if (match && !found.includes(match[0])) found.push(match[0]);
  }
  if (!found.length && fiction) return ['Fiction'];
  return found.slice(0, BOOK_GENRE_MAX);
}

/**
 * A cover sized for a small row (search results), from the full-size address
 * the catalog stores. Open Library's "-L" is about 500px wide and its "-M"
 * about 180; AniList's "/cover/large/" is about 230px and "/cover/medium/" 100; IGDB's "t_cover_big" is 264px and "t_cover_small" 90. A 30pt
 * thumb on a 3x screen is 90px, so the smaller file is enough and arrives
 * several times sooner. Any other address is returned as it is.
 * @param {string|null|undefined} url
 * @returns {string|null}
 */
export function coverThumbUrl(url) {
  if (typeof url !== 'string' || !url) return null;
  if (url.startsWith('https://covers.openlibrary.org/')) return url.replace(/-L\.jpg$/, '-M.jpg');
  if (url.startsWith('https://images.igdb.com/')) return url.replace('/t_cover_big/', '/t_cover_small/');
  // AniList's "large" is about 230px wide and its "medium" about 100.
  if (url.startsWith('https://s4.anilist.co/')) return url.replace('/cover/large/', '/cover/medium/');
  return url;
}

function cleanString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function yearFrom(value) {
  const year = Number(value);
  return Number.isInteger(year) && year > 0 && year < 3000 ? year : null;
}

/**
 * One document from Open Library's search.json. A document is a *work*; the
 * ISBN list is every edition's, so keep them as a list.
 * @param {Object} doc
 * @returns {MediaItem|null}
 */
export function normalizeOpenLibraryBook(doc) {
  const title = cleanString(doc?.title);
  const key = cleanString(doc?.key); // "/works/OL45883W"
  if (!title || !key) return null;
  const olid = key.split('/').filter(Boolean).pop();
  const year = yearFrom(doc.first_publish_year);
  const authors = Array.isArray(doc.author_name) ? doc.author_name.filter(cleanString) : [];
  const isbns = Array.isArray(doc.isbn) ? doc.isbn.filter((i) => typeof i === 'string' && i.length === 13) : [];
  const pages = Number(doc.number_of_pages_median);
  return {
    kind: 'book',
    group: 'books',
    source: 'openlibrary',
    sourceId: olid,
    title,
    releaseDate: year ? `${year}-01-01` : null,
    year,
    coverUrl: Number.isInteger(doc.cover_i) ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null,
    description: null, // search.json carries none; the work page does.
    genres: bookGenres(doc.subject),
    creators: authors.map((name) => ({ name, role: 'author' })),
    externalIds: { olid, ...(isbns.length ? { isbn13: isbns.slice(0, 20) } : {}) },
    extension: {
      pageCount: Number.isFinite(pages) && pages > 0 ? Math.round(pages) : null,
    },
    reach: reachCount(doc.readinglog_count),
  };
}

/** A count of people from a provider, or null when it gave none. */
function reachCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** The most narrators one audiobook keeps (a full-cast recording can list dozens). */
const NARRATORS_MAX = 12;

/**
 * Names from Hardcover's contributor lists (a search document's
 * `contributions`, an edition's `cached_contributors`): each entry is
 * `{ author: { name }, contribution }`, where `contribution` is null or
 * "Author" for the writer and "Narrator" for the reader.
 * @param {unknown} list
 * @param {(role: string) => boolean} wanted Given the role in lower case ('' when none).
 * @returns {string[]}
 */
function hardcoverNames(list, wanted) {
  const out = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const name = cleanString(entry?.author?.name);
    const role = typeof entry?.contribution === 'string' ? entry.contribution.trim().toLowerCase() : '';
    if (name && wanted(role) && !out.includes(name)) out.push(name);
  }
  return out;
}
const hardcoverAuthor = (role) => role === '' || role === 'author';
const hardcoverNarrator = (role) => role.includes('narrat');

/** Whole minutes from Hardcover's `audio_seconds`, or null. */
function minutesFromSeconds(value) {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 60 ? Math.round(seconds / 60) : null;
}

/**
 * One book document from Hardcover's `search` (query_type "Book"), kept only
 * when Hardcover knows an audiobook of it: Plot's books come from Open Library,
 * and Hardcover is asked for audiobooks alone. The item is the *book* on
 * Hardcover (`sourceId` is its book id); the narrator and exact length belong
 * to its default audio edition and are filled in when the item is opened
 * (hardcoverAudioDetail).
 *
 * Hardcover's rules for a product that charges: facts about books and editions
 * may be used, other people's reviews, ratings and lists may not, and its
 * images must be copied and served from Plot, never linked. So the cover's
 * address is carried as `sourceCoverUrl` for the server to copy
 * (catalogHardcover.ts) and `coverUrl` stays null here: nothing built from
 * this mapping can show an image from Hardcover's servers. `users_count` (how
 * many readers have saved it, an aggregate Hardcover allows with credit) is
 * only used to order search results.
 * @param {Object} doc
 * @returns {(MediaItem & { sourceCoverUrl: string|null })|null}
 */
export function normalizeHardcoverAudiobook(doc) {
  const title = cleanString(doc?.title);
  const id = doc?.id == null ? '' : String(doc.id);
  if (!title || !/^\d{1,12}$/.test(id)) return null;
  const lengthMinutes = minutesFromSeconds(doc.audio_seconds);
  if (doc.has_audiobook !== true && !lengthMinutes) return null;
  const date = typeof doc.release_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(doc.release_date) ? doc.release_date : null;
  const year = yearFrom(doc.release_year) ?? (date ? yearFrom(date.slice(0, 4)) : null);
  let authors = hardcoverNames(doc.contributions, hardcoverAuthor);
  if (!authors.length && Array.isArray(doc.author_names)) authors = doc.author_names.filter(cleanString).map((name) => name.trim());
  const narrators = hardcoverNames(doc.contributions, hardcoverNarrator).slice(0, NARRATORS_MAX);
  const isbns = Array.isArray(doc.isbns) ? doc.isbns.filter((i) => typeof i === 'string' && /^\d{13}$/.test(i)) : [];
  const slug = cleanString(doc.slug);
  const cover = cleanString(doc.image?.url);
  return {
    kind: 'audiobook',
    group: 'books',
    source: 'hardcover',
    sourceId: id,
    title,
    releaseDate: date ?? (year ? `${year}-01-01` : null),
    year,
    coverUrl: null,
    sourceCoverUrl: cover && cover.startsWith('https://') ? cover : null,
    // Written by Hardcover's members, sometimes with a little HTML: the same
    // bounded clean-up as AniList's.
    description: anilistDescription(doc.description),
    genres: bookGenres(doc.genres),
    creators: authors.map((name) => ({ name, role: 'author' })),
    externalIds: { hardcover: id, ...(slug ? { hardcoverSlug: slug } : {}), ...(isbns.length ? { isbn13: isbns.slice(0, 20) } : {}) },
    extension: { narrators, lengthMinutes },
    reach: reachCount(doc.users_count),
  };
}

/**
 * What opening an audiobook adds, from Hardcover's book record with its
 * `default_audio_edition { audio_seconds asin edition_format cached_contributors }`:
 * who reads it, how long it runs, its Audible id, and whether it is abridged
 * (only when the edition's format says so). Each is null or empty when
 * Hardcover does not know it, so the caller keeps what is stored.
 * @param {Object|null|undefined} book
 * @returns {{ narrators: string[], lengthMinutes: number|null, asin: string|null, abridged: boolean|null, description: string|null }}
 */
export function hardcoverAudioDetail(book) {
  const edition = book?.default_audio_edition;
  const format = typeof edition?.edition_format === 'string' ? edition.edition_format.toLowerCase() : '';
  const asin = cleanString(edition?.asin);
  return {
    narrators: hardcoverNames(edition?.cached_contributors, hardcoverNarrator).slice(0, NARRATORS_MAX),
    lengthMinutes: minutesFromSeconds(edition?.audio_seconds) ?? minutesFromSeconds(book?.audio_seconds),
    asin: asin && /^[A-Z0-9]{10}$/i.test(asin) ? asin.toUpperCase() : null,
    abridged: format.includes('unabridged') ? false : format.includes('abridged') ? true : null,
    description: anilistDescription(book?.description),
  };
}

/**
 * One game from IGDB's /v4/games, requested with
 * `fields name,summary,first_release_date,cover.image_id,genres.name,
 *  platforms.name,involved_companies.company.name,involved_companies.developer,
 *  involved_companies.publisher,total_rating_count,url`.
 * `first_release_date` is Unix seconds.
 * @param {Object} game
 * @returns {MediaItem|null}
 */
export function normalizeIgdbGame(game) {
  const title = cleanString(game?.name);
  if (!title || game?.id == null) return null;
  const iso = Number.isFinite(game.first_release_date)
    ? new Date(game.first_release_date * 1000).toISOString().slice(0, 10)
    : null;
  const companies = Array.isArray(game.involved_companies) ? game.involved_companies : [];
  const names = (flag) => companies
    .filter((c) => c?.[flag] && cleanString(c?.company?.name))
    .map((c) => c.company.name);
  const developers = names('developer');
  const publishers = names('publisher');
  const imageId = cleanString(game.cover?.image_id);
  return {
    kind: 'game',
    group: 'games',
    source: 'igdb',
    sourceId: String(game.id),
    title,
    releaseDate: iso,
    year: iso ? Number(iso.slice(0, 4)) : null,
    coverUrl: imageId ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${imageId}.jpg` : null,
    description: cleanString(game.summary),
    genres: Array.isArray(game.genres) ? game.genres.map((g) => g?.name).filter(cleanString) : [],
    creators: [
      ...developers.map((name) => ({ name, role: 'developer' })),
      ...publishers.map((name) => ({ name, role: 'publisher' })),
    ],
    externalIds: { igdb: String(game.id) },
    extension: {
      platforms: Array.isArray(game.platforms) ? game.platforms.map((p) => p?.name).filter(cleanString) : [],
      developers,
      publishers,
    },
    reach: reachCount(game.total_rating_count),
  };
}

/** A longer description is cut here. Open Library's run to a few paragraphs. */
export const DESCRIPTION_MAX = 4000;

/**
 * The description from an Open Library work record (/works/OL…W.json). The
 * field is either a string or `{ type, value }`. Editors often append a
 * source credit and a block of reference links below a rule; those are not
 * part of the description and are dropped.
 * @param {Object} work
 * @returns {string|null}
 */
export function openLibraryWorkDescription(work) {
  const raw = typeof work?.description === 'string' ? work.description : work?.description?.value;
  if (typeof raw !== 'string') return null;
  // Open Library is publicly editable, so this text is not trusted. Cut it
  // before any pattern runs, and keep every pattern bounded (no `\s*` that
  // can swallow newlines, no unbounded bracket contents): each is linear in
  // the input, whatever somebody plants in a description.
  const text = raw.slice(0, DESCRIPTION_MAX * 3)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ \n/g, '\n')
    .split(/\n ?-{4,}/)[0]                                  // everything below a "----------" rule
    .split(/\n ?\[\d{1,3}\]: /)[0]                          // a trailing "[1]: https://…" reference list
    .replace(/\(?\[[^\]\n]{0,200}\]\[\d{1,3}\]\)?/g, '')        // "([source][1])"
    .replace(/\(?\[([^\]\n]{0,200})\]\([^)\n]{0,500}\)\)?/g, '$1') // "[text](url)" keeps its text
    .replace(/ \n/g, '\n')                                  // a space the removals left behind
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? text.slice(0, DESCRIPTION_MAX) : null;
}

/**
 * One row from IGDB's /v4/game_time_to_beats, requested with
 * `fields game_id,hastily,normally,completely`. Each figure is in seconds:
 * `hastily` is the main story, `normally` the story plus extras, `completely`
 * everything. Returned in whole minutes; a missing or zero figure is null.
 * @param {Object} row
 * @returns {{ mainMinutes: number|null, extrasMinutes: number|null, completeMinutes: number|null }}
 */
export function normalizeIgdbTimeToBeat(row) {
  const minutes = (seconds) => (Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds / 60) : null);
  return {
    mainMinutes: minutes(row?.hastily),
    extrasMinutes: minutes(row?.normally),
    completeMinutes: minutes(row?.completely),
  };
}

/**
 * AniList's description is a little HTML (`<br>`, `<i>`, `<b>`, links) plus
 * `~!spoiler!~` blocks, written by anyone who edits the entry. Returns plain
 * text: breaks become newlines, tags go, spoilers go, the few entities
 * AniList uses are decoded. Cut before any pattern runs and every pattern is
 * bounded, so it is linear in the input whatever is planted in it.
 * @param {unknown} raw
 * @returns {string|null}
 */
export function anilistDescription(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.slice(0, DESCRIPTION_MAX * 3)
    .replace(/\r\n?/g, '\n')
    .replace(/<br ?\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/~!(?:(?!!~)[\s\S]){0,2000}!~/g, '')              // a spoiler block
    .replace(/~!|!~/g, '')                                  // a marker with no partner
    .replace(/<[^<>]{0,200}>/g, '')                         // any other tag
    .replace(/&(?:nbsp|#160);/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&(?:#39|apos|rsquo);/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')                                 // last, so "&amp;lt;" stays "&lt;"
    .replace(/[ \t]+/g, ' ')
    .replace(/ \n/g, '\n')
    .replace(/\n /g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? text.slice(0, DESCRIPTION_MAX) : null;
}

const MANGA_FORMATS = ['MANGA', 'NOVEL', 'ONE_SHOT'];

/** A positive whole number, or null. */
function wholeCount(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * One Media from AniList's GraphQL API (POST https://graphql.anilist.co),
 * requested with `genre_not_in: ["Hentai"]` and the fields `id idMal type format status
 * title{romaji english native} description(asHtml: true) startDate{year month
 * day} season seasonYear episodes duration chapters volumes isAdult genres
 * popularity coverImage{large} studios(isMain: true){nodes{name}}
 * staff(perPage: 10){edges{role node{name{full}}}}`.
 *
 * Returns kind `anime` for type ANIME and `manga` for type MANGA (which holds
 * manga, light novels and one-shots). A Hentai entry is null: Plot never
 * surfaces pornography, whatever the request asked for. AniList's wider
 * isAdult flag is not used: it also marks broadcast TV series with sexual
 * content (Ecchi), which Plot shows (Savannah, 24 Dec 2026). The release date is set
 * only when AniList knows the year, month and day; a partial date keeps its
 * year and has no release day.
 * @param {Object} media
 * @returns {MediaItem|null}
 */
/** An AniList cover, only from its own image host (the one the CSP allows). */
function anilistCover(url) {
  const clean = cleanString(url);
  return clean && clean.startsWith('https://s4.anilist.co/') ? clean : null;
}

export function normalizeAnilistMedia(media) {
  // Fail closed: without a genre list there is no telling it is not Hentai.
  if (!media || !Array.isArray(media.genres)) return null;
  if (media.genres.some((g) => typeof g === 'string' && g.trim().toLowerCase() === 'hentai')) return null;
  const id = Number(media.id);
  if (!Number.isInteger(id) || id < 1) return null;
  const t = media.title || {};
  const title = cleanString(t.english) || cleanString(t.romaji) || cleanString(t.native);
  if (!title) return null;
  const format = cleanString(media.format);
  const isManga = media.type === 'MANGA' || (media.type !== 'ANIME' && MANGA_FORMATS.includes(format));
  const start = media.startDate || {};
  const startYear = yearFrom(start.year);
  const month = Number(start.month);
  const day = Number(start.day);
  const releaseDate = startYear && Number.isInteger(month) && month >= 1 && month <= 12
    && Number.isInteger(day) && day >= 1 && day <= 31
    ? `${startYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : null;
  const mal = wholeCount(media.idMal);
  const genres = Array.isArray(media.genres) ? media.genres.filter(cleanString) : [];
  const studios = (Array.isArray(media.studios?.nodes) ? media.studios.nodes : [])
    .map((n) => cleanString(n?.name)).filter(Boolean);
  const base = {
    group: 'anime',
    source: 'anilist',
    // AniList numbers anime and manga separately (anime 30 and manga 30 are
    // different titles), but media_items is unique on (source, source_id).
    sourceId: `${isManga ? 'manga' : 'anime'}:${id}`,
    title,
    releaseDate,
    year: startYear ?? yearFrom(media.seasonYear),
    coverUrl: anilistCover(media.coverImage?.large),
    description: anilistDescription(media.description),
    genres,
    externalIds: { anilist: String(id), ...(mal ? { mal: String(mal) } : {}) },
    reach: reachCount(media.popularity),
    // Search only (like reach): the other names it goes by, so search.js can
    // tell it is the same title TMDB already has. Not stored in the catalog.
    altTitles: [t.english, t.romaji, t.native].map(cleanString).filter((x) => x && x !== title),
  };
  if (isManga) {
    const creators = [];
    const seen = new Set();
    for (const edge of Array.isArray(media.staff?.edges) ? media.staff.edges : []) {
      const name = cleanString(edge?.node?.name?.full);
      const role = typeof edge?.role === 'string' ? edge.role.toLowerCase() : '';
      if (!name) continue;
      for (const [word, kind] of [['story', 'author'], ['art', 'artist']]) {
        if (role.includes(word) && !seen.has(`${kind}:${name}`)) {
          seen.add(`${kind}:${name}`);
          creators.push({ name, role: kind });
        }
      }
    }
    return {
      ...base,
      kind: 'manga',
      creators,
      extension: {
        format,
        chapters: wholeCount(media.chapters),
        volumes: wholeCount(media.volumes),
        publishingStatus: cleanString(media.status),
      },
    };
  }
  return {
    ...base,
    kind: 'anime',
    creators: studios.map((name) => ({ name, role: 'studio' })),
    extension: {
      format,
      episodes: wholeCount(media.episodes),
      durationMinutes: wholeCount(media.duration),
      season: cleanString(media.season),
      seasonYear: yearFrom(media.seasonYear),
      studios,
      airingStatus: cleanString(media.status),
    },
  };
}

/**
 * Hours a finished item adds to stats. Pages are an estimate; audiobook length
 * and game hours are as recorded. An anime is episodes x minutes per episode,
 * an estimate; a manga adds none. Returns 0 when there is nothing to count.
 * @param {MediaKind} kind
 * @param {{pageCount?: number|null, lengthMinutes?: number|null, hoursPlayed?: number|null, episodes?: number|null, durationMinutes?: number|null}} facts
 * @returns {number}
 */
export function hoursForItem(kind, facts = {}) {
  if (kind === 'book') return facts.pageCount > 0 ? (facts.pageCount * MINUTES_PER_PAGE) / 60 : 0;
  if (kind === 'audiobook') return facts.lengthMinutes > 0 ? facts.lengthMinutes / 60 : 0;
  if (kind === 'game') return facts.hoursPlayed > 0 ? facts.hoursPlayed : 0;
  if (kind === 'anime') return facts.episodes > 0 && facts.durationMinutes > 0 ? (facts.episodes * facts.durationMinutes) / 60 : 0;
  return 0;
}

/* ── "Also as": a book's screen adaptations, and the books behind a movie or
 * show. The links come from Wikidata ("based on"), which anyone can edit, so
 * nothing here is trusted until it is checked: a TMDB id from Wikidata is used
 * only to ask TMDB for that title, and the link is kept only when TMDB's own
 * answer agrees with what Wikidata described (confirmTmdbLink). The id, title
 * and poster that are stored are the ones TMDB returned.
 */

/** The most links one title shows. */
export const ALSO_AS_MAX = 8;

const matchKey = (value) => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Whether a book and an audiobook in the catalog are the same work in two
 * formats, for "Also as". They come from different sources (Open Library and
 * Hardcover) that share no id Plot stores in full, so the test is the one a
 * reader would make: the same title and an author in common, ignoring case,
 * accents-as-written, punctuation and spacing ("J.R.R. Tolkien" is "J. R. R.
 * Tolkien"). A summary or study guide has a different title and author, so it
 * never matches the book it is about. Two items of the same kind never match.
 * @param {{ kind?: string, title?: string, creators?: Array<{ name?: string, role?: string }> }} a
 * @param {{ kind?: string, title?: string, creators?: Array<{ name?: string, role?: string }> }} b
 * @returns {boolean}
 */
export function sameWorkOtherFormat(a, b) {
  const kinds = [a?.kind, b?.kind].sort().join('+');
  if (kinds !== 'audiobook+book') return false;
  const title = matchKey(a.title);
  if (!title || title !== matchKey(b.title)) return false;
  const authors = (item) => (Array.isArray(item.creators) ? item.creators : [])
    .filter((c) => c?.role === 'author').map((c) => matchKey(c?.name)).filter(Boolean);
  const theirs = new Set(authors(b));
  return authors(a).some((name) => theirs.has(name));
}

/**
 * A movie or show to link from a book, as Wikidata described it. Not yet
 * checked with TMDB.
 * @typedef {{ kind: 'movie'|'tv', tmdbId: number, title: string|null, year: number|null }} ScreenLinkClaim
 * The same link once TMDB has confirmed it.
 * @typedef {{ kind: 'movie'|'tv', tmdbId: number, title: string, year: number|null, posterPath: string|null }} ScreenLink
 */

/**
 * Rows of the "adaptations of this book" query (`adapt`, `title`, `movie`,
 * `tv`, `first`) as claims to check, newest first, at most ALSO_AS_MAX.
 * @param {Array<Record<string, { value?: string }>>} bindings
 * @returns {ScreenLinkClaim[]}
 */
export function wikidataScreenClaims(bindings) {
  const seen = new Set();
  const claims = [];
  for (const row of Array.isArray(bindings) ? bindings : []) {
    const movie = String(row?.movie?.value ?? '');
    const tv = String(row?.tv?.value ?? '');
    const kind = /^\d{1,9}$/.test(movie) ? 'movie' : /^\d{1,9}$/.test(tv) ? 'tv' : null;
    if (!kind) continue;
    const tmdbId = Number(kind === 'movie' ? movie : tv);
    if (tmdbId < 1 || seen.has(`${kind}:${tmdbId}`)) continue;
    seen.add(`${kind}:${tmdbId}`);
    claims.push({
      kind,
      tmdbId,
      title: cleanString(row?.title?.value),
      year: yearFrom(String(row?.first?.value ?? '').slice(0, 4)),
    });
  }
  return claims.sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, ALSO_AS_MAX);
}

/**
 * Rows of the "books behind this movie or show" query (`olid`, `first`, and
 * the adaptation's own `title` and `released`) as Open Library work ids,
 * oldest first, at most ALSO_AS_MAX.
 *
 * Each row says "the Wikidata entry with this TMDB id is based on this book".
 * A row counts only when that entry really is the title TMDB has under the
 * id (confirmTmdbLink), so a wrong or planted TMDB id on some other entry
 * cannot attach its books to this one.
 * @param {Array<Record<string, { value?: string }>>} bindings
 * @param {'movie'|'tv'} kind
 * @param {number} tmdbId The id the app was given by TMDB.
 * @param {Object} tmdbBody TMDB's record for that id.
 * @returns {string[]}
 */
export function wikidataBookWorks(bindings, kind, tmdbId, tmdbBody) {
  const years = new Map();
  for (const row of Array.isArray(bindings) ? bindings : []) {
    const olid = String(row?.olid?.value ?? '');
    if (!/^OL\d{1,12}W$/.test(olid) || years.has(olid)) continue;
    const claim = {
      kind, tmdbId, title: cleanString(row?.title?.value),
      year: yearFrom(String(row?.released?.value ?? '').slice(0, 4)),
    };
    if (!confirmTmdbLink(claim, tmdbBody)) continue;
    years.set(olid, yearFrom(String(row?.first?.value ?? '').slice(0, 4)) ?? 9999);
  }
  return [...years.keys()].sort((a, b) => years.get(a) - years.get(b)).slice(0, ALSO_AS_MAX);
}

/**
 * Check a claim against TMDB's own record for that id (/movie/{id} or
 * /tv/{id}). Kept only when TMDB describes the same thing Wikidata did: the
 * same title (or original title), and, when both give a date, a release
 * within a year of Wikidata's. The date only ever rules a link out: a remake
 * shares its title, and a year alone would let any title of that year through.
 * A claim with no title cannot be checked and is dropped, as is anything TMDB
 * flags as adult (the function applies the rest of Plot's adult rule).
 * Everything in the result is TMDB's.
 * @param {ScreenLinkClaim} claim
 * @param {Object} body TMDB's response.
 * @returns {ScreenLink|null}
 */
export function confirmTmdbLink(claim, body) {
  if (!claim || Number(body?.id) !== claim.tmdbId || body.adult) return null;
  const movie = claim.kind === 'movie';
  const title = cleanString(movie ? body.title : body.name);
  if (!title) return null;
  const year = yearFrom(String((movie ? body.release_date : body.first_air_date) ?? '').slice(0, 4));
  const wanted = matchKey(claim.title);
  const sameTitle = Boolean(wanted)
    && [title, movie ? body.original_title : body.original_name].some((t) => matchKey(t) === wanted);
  const farYear = claim.year != null && year != null && Math.abs(claim.year - year) > 1;
  if (!sameTitle || farYear) return null;
  return { kind: claim.kind, tmdbId: claim.tmdbId, title, year, posterPath: cleanString(body.poster_path) };
}

/* ── "Also as" for games. Wikidata records a game's IGDB page by its slug
 * ("the-last-of-us"), and says what the game is based on or what was made
 * from it. As with TMDB, nothing is shown unchecked: the slug is only used to
 * ask IGDB for that game, and the link is kept only when IGDB's own name for
 * it is one Wikidata gave (confirmIgdbLink).
 */

/** An IGDB slug as IGDB writes them. Anything else is never put in a query. */
export const IGDB_SLUG = /^[a-z0-9]+(?:-+[a-z0-9]+)*$/;

/** A Wikidata entry's name and its English aliases ("a|b"), as one list. */
function wikidataNames(label, aliases) {
  return [label, ...String(aliases ?? '').split('|')].map(cleanString).filter(Boolean);
}

/**
 * Whether IGDB's name for a game is one of the names Wikidata gave its entry
 * (the label or an English alias), ignoring case, punctuation and spacing.
 * @param {string[]} titles
 * @param {unknown} name
 * @returns {boolean}
 */
export function sameGameName(titles, name) {
  const wanted = matchKey(name);
  return Boolean(wanted) && (Array.isArray(titles) ? titles : []).some((t) => matchKey(t) === wanted);
}

/**
 * The names Wikidata has for each Open Library work in these rows, by work
 * id: its labels in every language, its English aliases and its original
 * title, as one `|`-separated field. Wikidata's Open Library ids are
 * sometimes wrong (its entry for one novel has carried its sequel's id), so a
 * book is linked only when Open Library's title for the id is one of these
 * names (sameGameName). Every language counts because Open Library often
 * holds a translated book under its original title. A work Wikidata gave no
 * name cannot be checked, and has no entry here.
 *
 * @param {any[]} bindings Rows with `olid` and the work's names.
 * @param {string} [field] The row field that holds the names.
 * @returns {Record<string, string[]>}
 */
export function wikidataWorkNames(bindings, field = 'names') {
  /** @type {Record<string, string[]>} */
  const names = {};
  for (const row of Array.isArray(bindings) ? bindings : []) {
    const olid = String(row?.olid?.value ?? '');
    if (!/^OL\d{1,12}W$/.test(olid)) continue;
    const found = wikidataNames(null, row?.[field]?.value);
    if (found.length) names[olid] = [...new Set([...(names[olid] ?? []), ...found])];
  }
  return names;
}

/**
 * A game to link, as Wikidata described it. Not yet checked with IGDB.
 * @typedef {{ slug: string, titles: string[], year: number|null }} GameLinkClaim
 */

/**
 * Rows of a "games linked to this title" query (`igdb`, `title`, `aliases`,
 * `first`) as claims to check, newest first, at most ALSO_AS_MAX. `accept`
 * can refuse a row before it counts (a row whose subject is not the title
 * TMDB has, wikidataRowIsTmdbTitle).
 * @param {Array<Record<string, { value?: string }>>} bindings
 * @param {(row: Record<string, { value?: string }>) => boolean} [accept]
 * @returns {GameLinkClaim[]}
 */
export function wikidataGameClaims(bindings, accept) {
  const seen = new Set();
  const claims = [];
  for (const row of Array.isArray(bindings) ? bindings : []) {
    const slug = String(row?.igdb?.value ?? '');
    if (slug.length > 120 || !IGDB_SLUG.test(slug) || seen.has(slug)) continue;
    if (accept && !accept(row)) continue;
    const titles = wikidataNames(row?.title?.value, row?.aliases?.value);
    // Without a name there is nothing to check IGDB's answer against.
    if (!titles.length) continue;
    seen.add(slug);
    claims.push({ slug, titles, year: yearFrom(String(row?.first?.value ?? '').slice(0, 4)) });
  }
  return claims.sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, ALSO_AS_MAX);
}

/**
 * Whether a row's subject (`subject`, `released`: the Wikidata entry carrying
 * the TMDB id the app sent) really is the title TMDB has under that id. The
 * same test wikidataBookWorks applies, for the same reason: a wrong or
 * planted TMDB id on some other entry must not attach its games to this one.
 * @param {Record<string, { value?: string }>} row
 * @param {'movie'|'tv'} kind
 * @param {number} tmdbId
 * @param {Object} tmdbBody TMDB's record for that id.
 * @returns {boolean}
 */
export function wikidataRowIsTmdbTitle(row, kind, tmdbId, tmdbBody) {
  return Boolean(confirmTmdbLink({
    kind, tmdbId, title: cleanString(row?.subject?.value),
    year: yearFrom(String(row?.released?.value ?? '').slice(0, 4)),
  }, tmdbBody));
}

/**
 * Wikidata rows for the other movies and shows made from the book a movie or
 * show was made from (`adapt`, `title`, `movie`, `tv`, `first`, plus `subject`
 * and `released` for the entry that carries the page's own TMDB id) as claims
 * to check, newest first. A row counts only when that entry is the page's
 * title by TMDB's record, and the page itself is never one of its own links.
 *
 * @param {any[]} bindings
 * @param {'movie'|'tv'} kind The page's own kind.
 * @param {number} tmdbId The page's own TMDB id.
 * @param {any} tmdbBody TMDB's record for that id.
 * @returns {Array<{ kind: 'movie'|'tv', tmdbId: number, title: string, year: number|null }>}
 */
export function wikidataOtherScreenClaims(bindings, kind, tmdbId, tmdbBody) {
  const rows = (Array.isArray(bindings) ? bindings : []).filter((row) => wikidataRowIsTmdbTitle(row, kind, tmdbId, tmdbBody));
  return wikidataScreenClaims(rows).filter((claim) => !(claim.kind === kind && claim.tmdbId === tmdbId));
}

/**
 * Check a claim against IGDB's own record for that slug (requested with
 * normalizeIgdbGame's fields plus `slug`). Kept only when IGDB calls the game
 * by a name Wikidata gave, and, when both give a year, they are within a year
 * of each other (a remake keeps its name). Everything in the result is IGDB's.
 * @param {GameLinkClaim} claim
 * @param {Object} game IGDB's game.
 * @returns {MediaItem|null}
 */
export function confirmIgdbLink(claim, game) {
  if (!claim || !game || game.slug !== claim.slug || !sameGameName(claim.titles, game.name)) return null;
  const item = normalizeIgdbGame(game);
  if (!item) return null;
  if (claim.year != null && item.year != null && Math.abs(claim.year - item.year) > 1) return null;
  return item;
}

/**
 * Rows of the "what this game is based on, and what was made from it" query
 * (`gameTitle`, `gameAliases`, then for each linked title `title`, `movie`,
 * `tv`, `olid`, `first`). Nothing counts unless the Wikidata entry carrying
 * the slug is the game IGDB has: `name` is IGDB's name for it.
 * @param {Array<Record<string, { value?: string }>>} bindings
 * @param {unknown} name IGDB's name for the game.
 * @returns {{ screens: ScreenLinkClaim[], olids: string[] }}
 *   Movies and shows to check with TMDB (newest first), and Open Library
 *   work ids (oldest first), each at most ALSO_AS_MAX.
 */
export function wikidataGameSources(bindings, name) {
  const rows = (Array.isArray(bindings) ? bindings : [])
    .filter((row) => sameGameName(wikidataNames(row?.gameTitle?.value, row?.gameAliases?.value), name));
  const years = new Map();
  for (const row of rows) {
    const olid = String(row?.olid?.value ?? '');
    if (!/^OL\d{1,12}W$/.test(olid) || years.has(olid)) continue;
    years.set(olid, yearFrom(String(row?.first?.value ?? '').slice(0, 4)) ?? 9999);
  }
  return {
    screens: wikidataScreenClaims(rows),
    olids: [...years.keys()].sort((a, b) => years.get(a) - years.get(b)).slice(0, ALSO_AS_MAX),
  };
}

// ---- "Also as" for anime and manga ----

// What counts as the same story in the other medium. An anime's OVA, special
// or music video is not the show; a manga's anthology or side story is
// related differently and never reaches here.
const ANILIST_ANIME_FORMATS = new Set(['TV', 'MOVIE', 'ONA']);
const ANILIST_MANGA_FORMATS = new Set(['MANGA', 'NOVEL', 'ONE_SHOT']);
// AniList marks the link between a manga and its anime ADAPTATION from both sides, or SOURCE on the anime.
const ANILIST_ADAPTED = new Set(['ADAPTATION', 'SOURCE']);

// A later season is its own AniList entry ("... Season 2", "... 2nd Season",
// "... Part 2"); TMDB has one entry for the whole show.
const ANIME_SEASON_SUFFIX = /\s+(?:season \d{1,2}|\d{1,2}(?:st|nd|rd|th) season|part \d{1,2}|cour \d{1,2}|(?:the )?final season)$/;
const animeKey = (name) => {
  let out = String(name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  for (let i = 0; i < 3 && ANIME_SEASON_SUFFIX.test(out); i++) out = out.replace(ANIME_SEASON_SUFFIX, '');
  return out.replace(/ /g, '');
};

/**
 * Whether two anime share a name once a trailing "Season 2" is ignored: a
 * later season of the same show. AniList keeps each season as its own entry.
 * @param {unknown[]} names
 * @param {unknown[]} others
 * @returns {boolean}
 */
export function sameAnimeName(names, others) {
  const mine = new Set((Array.isArray(names) ? names : []).map(animeKey).filter(Boolean));
  return (Array.isArray(others) ? others : []).some((name) => mine.has(animeKey(name)));
}

/**
 * One AniList title with the same story in the other medium, from AniList's
 * own relations: a manga's anime (TV, film or web series), or an anime's
 * manga or light novel. These are exact relationships AniList records, not
 * title matches. Hentai is dropped by normalizeAnilistMedia.
 *
 * AniList also relates an anime to one-shots and short collections a few of
 * its episodes drew on. When a manga carries the anime's own name (a trailing
 * "Season 2" ignored), that is the one the anime is, and only those are kept.
 *
 * @param {any} media An AniList Media with `id`, `type`, `title`, `startDate` and `relations.edges[].node` carrying the search fields.
 * @returns {{ id: number, kind: 'anime'|'manga', names: string[], year: number|null, others: any[] } | null}
 *   `others` are catalog items (oldest first, at most ALSO_AS_MAX). Null when it is not an anime or manga.
 */
export function anilistOtherMedium(media) {
  const isManga = media?.type === 'MANGA';
  const id = Number(media?.id);
  if ((!isManga && media?.type !== 'ANIME') || !Number.isInteger(id) || id < 1) return null;
  const wanted = isManga ? 'ANIME' : 'MANGA';
  const formats = isManga ? ANILIST_ANIME_FORMATS : ANILIST_MANGA_FORMATS;
  const seen = new Set();
  const others = [];
  for (const edge of Array.isArray(media?.relations?.edges) ? media.relations.edges : []) {
    const node = edge?.node;
    if (node?.type !== wanted || !ANILIST_ADAPTED.has(edge.relationType) || !formats.has(node.format)) continue;
    const item = normalizeAnilistMedia(node);
    if (!item || seen.has(item.sourceId)) continue;
    seen.add(item.sourceId);
    others.push(item);
  }
  others.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  const t = media.title ?? {};
  const names = [t.english, t.romaji, t.native].map(cleanString).filter(Boolean);
  const mine = new Set(names.map(animeKey).filter(Boolean));
  const namesakes = isManga ? [] : others.filter((item) => [item.title, ...(item.altTitles ?? [])].some((name) => mine.has(animeKey(name))));
  return {
    id,
    kind: isManga ? 'manga' : 'anime',
    names,
    year: yearFrom(media.startDate?.year),
    others: (namesakes.length ? namesakes : others).slice(0, ALSO_AS_MAX),
  };
}

/**
 * Is TMDB's record for this id the anime AniList describes? Wikidata says
 * which TMDB title an AniList anime is, and Wikidata is publicly editable, so
 * the link is kept only when TMDB agrees: one of AniList's names for the
 * anime (English, romaji or native, a trailing "Season 2" ignored) is TMDB's
 * title or original title; TMDB files it under Animation when it lists
 * genres; and the years fit (a show's later seasons may be any year after it
 * began, one year earlier allowed; a film must be within a year). What comes
 * back is TMDB's own id, title, year and poster.
 *
 * @param {{ kind: 'movie'|'tv', tmdbId: number, names: string[], year: number|null }} claim
 * @param {any} body TMDB's record for that id.
 * @returns {{ kind: 'movie'|'tv', tmdbId: number, title: string, year: number|null, posterPath: string|null } | null}
 */
export function confirmAnimeOnTmdb(claim, body) {
  if (!claim || Number(body?.id) !== claim.tmdbId || body.adult) return null;
  const movie = claim.kind === 'movie';
  const title = cleanString(movie ? body.title : body.name);
  if (!title) return null;
  const theirs = [title, movie ? body.original_title : body.original_name].map(animeKey).filter(Boolean);
  const ours = (Array.isArray(claim.names) ? claim.names : []).map(animeKey).filter(Boolean);
  if (!ours.some((name) => theirs.includes(name))) return null;
  if (Array.isArray(body.genres) && body.genres.length && !body.genres.some((genre) => genre?.id === 16)) return null;
  const year = yearFrom(String((movie ? body.release_date : body.first_air_date) ?? '').slice(0, 4));
  if (claim.year != null && year != null && (movie ? Math.abs(claim.year - year) > 1 : claim.year < year - 1)) return null;
  return { kind: claim.kind, tmdbId: claim.tmdbId, title, year, posterPath: cleanString(body.poster_path) };
}

/**
 * Wikidata rows saying which TMDB title each AniList anime is (`anilist`,
 * `movie`, `tv`, and `own`: "true" when the entry that carries the AniList id
 * carries the TMDB id itself, rather than the series it is a season of), as
 * claims to check with confirmAnimeOnTmdb, by AniList id. The entry's own id
 * comes first.
 *
 * @param {any[]} bindings
 * @returns {Record<string, Array<{ kind: 'movie'|'tv', tmdbId: number }>>}
 */
export function wikidataAnimeScreens(bindings) {
  /** @type {Record<string, Array<{ kind: 'movie'|'tv', tmdbId: number, own: boolean }>>} */
  const found = {};
  for (const row of Array.isArray(bindings) ? bindings : []) {
    const anilist = String(row?.anilist?.value ?? '');
    if (!/^\d{1,9}$/.test(anilist)) continue;
    for (const kind of ['tv', 'movie']) {
      const value = String(row?.[kind]?.value ?? '');
      if (!/^\d{1,9}$/.test(value) || Number(value) < 1) continue;
      const list = found[anilist] ??= [];
      if (list.some((claim) => claim.kind === kind && claim.tmdbId === Number(value))) continue;
      list.push({ kind, tmdbId: Number(value), own: row?.own?.value === 'true' });
    }
  }
  /** @type {Record<string, Array<{ kind: 'movie'|'tv', tmdbId: number }>>} */
  const claims = {};
  for (const [anilist, list] of Object.entries(found)) {
    claims[anilist] = list.sort((a, b) => Number(b.own) - Number(a.own)).slice(0, 3).map(({ kind, tmdbId }) => ({ kind, tmdbId }));
  }
  return claims;
}

/**
 * Wikidata rows for the AniList anime a movie or show is (`anilist`), as
 * AniList ids, lowest (usually the first season) first, at most ALSO_AS_MAX.
 *
 * @param {any[]} bindings
 * @returns {number[]}
 */
export function wikidataScreenAnime(bindings) {
  const ids = new Set();
  for (const row of Array.isArray(bindings) ? bindings : []) {
    const value = String(row?.anilist?.value ?? '');
    if (/^\d{1,9}$/.test(value) && Number(value) > 0) ids.add(Number(value));
  }
  return [...ids].sort((a, b) => a - b).slice(0, ALSO_AS_MAX);
}

