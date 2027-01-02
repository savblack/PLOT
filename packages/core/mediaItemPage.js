/**
 * What a book's, audiobook's, game's, anime's or manga's own page shows, worked out from the
 * rows loadCatalogItem and loadLibraryRow return (mediaLibrary.js). Pure
 * functions: no fetching, so web and mobile draw the same facts.
 *
 * The cover on that page is the same 2:3 poster every media gets ("One poster
 * for every media", docs/design/shared-design-system.md), so nothing here
 * depends on the cover's own shape.
 */
import { CATALOG_SEARCH } from './copy/searchPalette.js';
import { MEDIA_ITEM } from './copy/mediaItemPage.js';
import { bookGenres } from './mediaCatalog.js';

const one = (value) => (Array.isArray(value) ? value[0] : value) || {};
const positive = (value) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };
const names = (list) => (Array.isArray(list) ? list : []).filter((n) => typeof n === 'string' && n.trim());
/** At most three names, so a long credit list does not push the page down. */
const few = (list) => list.slice(0, 3).join(', ');

/**
 * AniList's format code as a word: TV becomes "TV series", ONE_SHOT
 * "One-shot". A code Plot has no word for is left out, never shown raw.
 * @param {unknown} format
 * @returns {string}
 */
function formatLabel(format) {
  return Object.hasOwn(MEDIA_ITEM.formats, String(format)) ? MEDIA_ITEM.formats[String(format)] : '';
}

/**
 * "Fall 2024" from AniList's season and year, or just the year, or nothing.
 * @param {unknown} season
 * @param {unknown} year
 * @returns {string}
 */
function seasonLabel(season, year) {
  const word = Object.hasOwn(MEDIA_ITEM.seasons, String(season)) ? MEDIA_ITEM.seasons[String(season)] : '';
  const y = Number.isInteger(Number(year)) && Number(year) > 0 ? String(Number(year)) : '';
  return [word, y].filter(Boolean).join(' ');
}

/**
 * A description as plain words. Open Library's are written in Markdown, so a
 * title arrives as *Project Hail Mary* and the page, which draws text only,
 * showed the asterisks. The marks around a word or phrase are dropped and the
 * words kept. A lone asterisk (a footnote, 5 * 3) is left alone.
 * @param {unknown} description
 * @returns {string}
 */
export function descriptionText(description) {
  if (typeof description !== 'string') return '';
  return description
    .replace(/(\*{1,3})(?=\S)([^*\n]*?\S)\1(?!\*)/g, '$2')
    .replace(/(^|[^\w])__(?=\S)([^_\n]*?\S)__(?![\w])/g, '$1$2');
}

/**
 * Minutes as "11 h 30 min", "2 h" or "45 min". Empty for nothing or less.
 * @param {number} minutes
 * @returns {string}
 */
export function formatLength(minutes) {
  const total = Math.round(positive(minutes));
  if (!total) return '';
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return [hours ? MEDIA_ITEM.hours(hours) : '', rest ? MEDIA_ITEM.minutes(rest) : ''].filter(Boolean).join(' ');
}

/**
 * The short lines under the title: what it is, when, who made it, how long.
 * A fact the catalog does not have is left out, never shown as a blank.
 * @param {any} item A media_items row with its per-kind row, as loadCatalogItem returns it.
 * `genres` are the tags to draw: a book's are tidied (bookGenres), since rows
 * saved before that existed hold raw library subjects; a game's are IGDB's own
 * and an anime's or manga's are AniList's.
 * @returns {{ kindLabel: string, year: number|null, credits: string[], facts: string[], genres: string[] }}
 */
export function itemFacts(item) {
  const kind = item?.kind;
  const creators = Array.isArray(item?.creators) ? item.creators : [];
  const byRole = (role) => names(creators.filter((c) => c?.role === role).map((c) => c?.name));
  const credits = [];
  const facts = [];

  if (kind === 'book' || kind === 'audiobook') {
    const authors = byRole('author');
    if (authors.length) credits.push(MEDIA_ITEM.by(few(authors)));
  }
  if (kind === 'book') {
    const pages = Math.round(positive(one(item.media_book).page_count));
    if (pages) facts.push(MEDIA_ITEM.pages(pages));
  }
  if (kind === 'audiobook') {
    const audio = one(item.media_audiobook);
    const narrators = names(audio.narrators);
    if (narrators.length) credits.push(MEDIA_ITEM.readBy(few(narrators)));
    const length = formatLength(audio.length_min);
    if (length) facts.push(length);
  }
  if (kind === 'game') {
    const game = one(item.media_game);
    const makers = names(game.developers).length ? names(game.developers) : byRole('developer');
    if (makers.length) credits.push(MEDIA_ITEM.madeBy(few(makers)));
    const platforms = names(game.platforms);
    if (platforms.length) facts.push(platforms.slice(0, 4).join(', '));
    const length = formatLength(game.time_to_beat_main_min);
    if (length) facts.push(MEDIA_ITEM.timeToBeat(length));
  }
  if (kind === 'anime') {
    const anime = one(item.media_anime);
    const studios = names(anime.studios).length ? names(anime.studios) : byRole('studio');
    if (studios.length) credits.push(MEDIA_ITEM.madeBy(few(studios)));
    const format = formatLabel(anime.format);
    if (format) facts.push(format);
    const episodes = Math.round(positive(anime.episodes));
    if (episodes) facts.push(MEDIA_ITEM.episodes(episodes));
    const each = Math.round(positive(anime.duration_min));
    if (each) facts.push(MEDIA_ITEM.perEpisode(each));
    const season = seasonLabel(anime.season, anime.season_year);
    if (season) facts.push(season);
  }
  if (kind === 'manga') {
    const manga = one(item.media_manga);
    const authors = byRole('author');
    if (authors.length) credits.push(MEDIA_ITEM.by(few(authors)));
    const format = formatLabel(manga.format);
    if (format) facts.push(format);
    const volumes = Math.round(positive(manga.volumes));
    if (volumes) facts.push(MEDIA_ITEM.volumes(volumes));
    const chapters = Math.round(positive(manga.chapters));
    if (chapters) facts.push(MEDIA_ITEM.chapters(chapters));
  }
  const year = Number.isInteger(item?.year) && item.year > 0 ? item.year : null;
  const stored = names(item?.genres);
  const genres = kind === 'book' || kind === 'audiobook' ? bookGenres(stored) : stored;
  return { kindLabel: CATALOG_SEARCH.kind[kind] || '', year, credits, facts, genres };
}

/** Who made it, as plain names: a book's or manga's authors, a game's developers, an anime's studios. */
function makersOf(item) {
  const creators = Array.isArray(item?.creators) ? item.creators : [];
  const byRole = (role) => names(creators.filter((c) => c?.role === role).map((c) => c?.name));
  if (item?.kind === 'game') {
    const developers = names(one(item.media_game).developers);
    return developers.length ? developers : byRole('developer');
  }
  if (item?.kind === 'anime') {
    const studios = names(one(item.media_anime).studios);
    return studios.length ? studios : byRole('studio');
  }
  return byRole('author');
}

/**
 * The one line under the title where the page sets it on the artwork: who
 * made it, the year, then the same facts as itemFacts ("Andy Weir · 2021 ·
 * 16 h 10 min"). The names stand alone here, with no "By": the Details table
 * below says who is the author and who the narrator.
 * @param {any} item
 * @returns {string}
 */
export function itemHeroLine(item) {
  const { year, facts } = itemFacts(item);
  return [few(makersOf(item)), year, ...facts].filter(Boolean).join(' · ');
}

/**
 * The rows of the Details table, in the order the design lists them. A fact
 * the catalog does not have gets no row, so the list may be empty.
 * @param {any} item
 * @returns {{ label: string, value: string }[]}
 */
export function itemDetails(item) {
  const kind = item?.kind;
  const label = MEDIA_ITEM.details;
  const count = (value) => { const n = Math.round(positive(value)); return n ? String(n) : ''; };
  const year = Number.isInteger(item?.year) && item.year > 0 ? String(item.year) : '';
  const makers = few(makersOf(item));
  /** @type {[string, string][]} */
  let rows = [];
  if (kind === 'book') {
    rows = [[label.author, makers], [label.pages, count(one(item.media_book).page_count)], [label.published, year]];
  } else if (kind === 'audiobook') {
    const audio = one(item.media_audiobook);
    rows = [[label.author, makers], [label.narrator, few(names(audio.narrators))], [label.length, formatLength(audio.length_min)], [label.published, year]];
  } else if (kind === 'game') {
    rows = [[label.developer, makers], [label.platforms, names(one(item.media_game).platforms).slice(0, 4).join(', ')], [label.released, year]];
  } else if (kind === 'anime') {
    const anime = one(item.media_anime);
    rows = [[label.studio, makers], [label.format, formatLabel(anime.format)], [label.episodes, count(anime.episodes)], [label.released, year]];
  } else if (kind === 'manga') {
    const manga = one(item.media_manga);
    rows = [[label.author, makers], [label.format, formatLabel(manga.format)], [label.volumes, count(manga.volumes)], [label.chapters, count(manga.chapters)], [label.published, year]];
  }
  return rows.filter(([, value]) => value).map(([name, value]) => ({ label: name, value }));
}

/**
 * What the person typed into the progress box, as the number to store.
 * `null` clears it (an empty box). `undefined` means it cannot be saved: not
 * a number, negative, or a percent above 100. The same limits updateMediaItem
 * applies, checked here first so the page can say so beside the box.
 * @param {string} text
 * @param {string|null} unit 'percent' | 'minutes' | 'hours' | 'episodes' | 'chapters'
 * @returns {number|null|undefined}
 */
export function parseProgress(text, unit) {
  const raw = String(text ?? '').trim().replace(',', '.');
  if (!raw) return null;
  if (!/^\d+(\.\d+)?$/.test(raw)) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || (unit === 'percent' && value > 100)) return undefined;
  // Hours keep a tenth; episodes and chapters are whole numbers.
  return unit === 'hours' ? Math.round(value * 10) / 10 : Math.round(value);
}

/**
 * @typedef {{ kind: 'page', pages: number } | { kind: 'unit', unit: string | null }} ProgressInput
 *   How a page's progress box asks. `page`: a book whose page count is known
 *   asks for the page it is on ("Page 120 of 484"), because readers know
 *   that, not a percentage; the row still stores a percent (media_library
 *   keeps `progress_unit` 'percent' for books, and stats and shelves read it).
 *   `unit`: everything else asks in the row's own unit, as parseProgress
 *   reads it. A book with no page count keeps the percent box: with no total
 *   there is nothing to turn a page into a share of the book.
 */

/**
 * @param {any} item the catalog item (loadCatalogItem)
 * @param {{ progress_unit?: string | null } | null | undefined} row
 * @returns {ProgressInput}
 */
export function progressInput(item, row) {
  const unit = row?.progress_unit ?? null;
  const pages = item?.kind === 'book' ? Math.round(positive(one(item?.media_book).page_count)) : 0;
  return unit === 'percent' && pages ? { kind: 'page', pages } : { kind: 'unit', unit };
}

/**
 * What the progress box shows for the saved value: the page for a book asked
 * by page (the nearest whole page to the stored percent), the value itself
 * otherwise. '' when nothing is saved.
 * @param {ProgressInput} input
 * @param {number | string | null | undefined} value the row's progress_value
 * @returns {string}
 */
export function progressText(input, value) {
  if (value == null || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  if (input.kind === 'page') return String(Math.min(input.pages, Math.max(0, Math.round((n / 100) * input.pages))));
  return String(value);
}

/**
 * What was typed, as the number to store in the row's unit. A page becomes
 * the percent of the book it reaches, to two decimals, so the same page
 * shows again (progressText) for any book under 10,000 pages. `null` clears;
 * `undefined` cannot be saved (not a whole page, or past the last page).
 * @param {string} text
 * @param {ProgressInput} input
 * @returns {number | null | undefined}
 */
export function parseProgressInput(text, input) {
  if (input.kind !== 'page') return parseProgress(text, input.unit);
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  if (!/^\d+$/.test(raw)) return undefined;
  const page = Number(raw);
  if (page > input.pages) return undefined;
  return Math.round((page / input.pages) * 10000) / 100;
}

/**
 * A library rating (0.5 to 5 in half steps) on the 1-10 scale the star
 * control draws, and back. 0 and null both mean "not rated".
 * @param {number|null|undefined} rating
 * @returns {number}
 */
export function ratingToTen(rating) {
  const value = Number(rating);
  return Number.isFinite(value) && value >= 0.5 && value <= 5 ? Math.round(value * 2) : 0;
}

/**
 * @param {number} ten 1-10 from the star control; anything else clears.
 * @returns {number|null}
 */
export function ratingFromTen(ten) {
  return Number.isInteger(ten) && ten >= 1 && ten <= 10 ? ten / 2 : null;
}

/**
 * The note on a book's, audiobook's, game's, anime's or manga's own page: the
 * library row's `note`, which only its owner can read, worded as the private
 * note on a movie or show. It can be written at any time (Savannah, 30 Dec
 * 2026): on an item that is not saved yet, saving the note saves the item as
 * 'planned', and `addsToLibrary` tells the page to say so. While the person's
 * free plan keeps another media the page is read-only: a note already saved
 * still shows, and it cannot be written. Both apps' item pages use this, and
 * only for a signed-in person.
 * @param {{ id?: string|null, note?: string|null } | null | undefined} row
 * @param {{ readOnly?: boolean }} [options]
 * @returns {{ show: boolean, canEdit: boolean, note: string, addsToLibrary: boolean }}
 */
export function itemNoteState(row, { readOnly = false } = {}) {
  const saved = Boolean(row?.id);
  const note = saved && typeof row?.note === 'string' && row.note.trim() ? row.note : '';
  return { show: !readOnly || Boolean(note), canEdit: !readOnly, note, addsToLibrary: !saved && !readOnly };
}

/**
 * Whether an "Also as" link opens a catalog item's own page (a book, an
 * audiobook, a game) rather than a movie's or show's.
 * @param {{ kind?: string, id?: string }|null|undefined} link
 * @returns {boolean}
 */
export function alsoAsInCatalog(link) {
  return Boolean(link?.id) && link.kind !== 'movie' && link.kind !== 'tv';
}

/** How many "Also as" links a page shows before "See all". */
export const ALSO_AS_SHORT = 5;

/**
 * Is this "Also as" list long enough to fold? A much-filmed book can have a
 * dozen links. One link over the short count is shown, not folded: a button
 * that reveals a single row costs the same space as the row.
 * @param {ReadonlyArray<unknown>} links
 * @returns {boolean}
 */
export function alsoAsFolds(links) {
  return (links?.length ?? 0) > ALSO_AS_SHORT + 1;
}

/**
 * The "Also as" links to draw: the first few of a long list until the person
 * asks for all of them. The server already orders them (books, then screen
 * versions, then games), so the first few are the closest ones.
 * @template T
 * @param {ReadonlyArray<T>} links
 * @param {boolean} all Whether "See all" is open.
 * @returns {ReadonlyArray<T>}
 */
export function alsoAsShown(links, all) {
  return all || !alsoAsFolds(links) ? links : links.slice(0, ALSO_AS_SHORT);
}

/**
 * The line under an "Also as" link: its format, then its year when known
 * ("Book · 1965", "TV show · 2011"). The same on every page that shows links.
 * @param {{ kind?: string, year?: number|null }} link
 * @returns {string}
 */
export function alsoAsLabel(link) {
  const kind = link?.kind;
  const format = kind === 'movie' || kind === 'tv' ? MEDIA_ITEM.alsoAsKind[kind] : CATALOG_SEARCH.kind[kind] || '';
  return [format, link?.year].filter(Boolean).join(' · ');
}
