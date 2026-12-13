/**
 * What a book's, audiobook's or game's own page shows, worked out from the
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
 * saved before that existed hold raw library subjects; a game's are IGDB's own.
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
  const year = Number.isInteger(item?.year) && item.year > 0 ? item.year : null;
  const stored = names(item?.genres);
  const genres = kind === 'book' || kind === 'audiobook' ? bookGenres(stored) : stored;
  return { kindLabel: CATALOG_SEARCH.kind[kind] || '', year, credits, facts, genres };
}

/**
 * What the person typed into the progress box, as the number to store.
 * `null` clears it (an empty box). `undefined` means it cannot be saved: not
 * a number, negative, or a percent above 100. The same limits updateMediaItem
 * applies, checked here first so the page can say so beside the box.
 * @param {string} text
 * @param {string|null} unit 'percent' | 'minutes' | 'hours'
 * @returns {number|null|undefined}
 */
export function parseProgress(text, unit) {
  const raw = String(text ?? '').trim().replace(',', '.');
  if (!raw) return null;
  if (!/^\d+(\.\d+)?$/.test(raw)) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || (unit === 'percent' && value > 100)) return undefined;
  return unit === 'hours' ? Math.round(value * 10) / 10 : Math.round(value);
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
