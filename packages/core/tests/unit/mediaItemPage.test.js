import assert from 'node:assert/strict';
import test from 'node:test';

import { ALSO_AS_SHORT, alsoAsFolds, alsoAsInCatalog, alsoAsLabel, alsoAsShown, descriptionText, formatLength, itemDetails, itemFacts, itemHeroLine, itemNoteState, parseProgress, ratingFromTen, ratingToTen } from '../../mediaItemPage.js';
import { mediaItemPath } from '../../navigation.js';

// Inline rows stand in for catalog items; nothing here names a real title.
test('formatLength reads minutes as hours and minutes', () => {
  assert.equal(formatLength(690), '11 h 30 min');
  assert.equal(formatLength(120), '2 h');
  assert.equal(formatLength(45), '45 min');
  assert.equal(formatLength(0), '');
  assert.equal(formatLength(null), '');
});

test('itemFacts for a book: author and pages', () => {
  const facts = itemFacts({
    kind: 'book', year: 2021, creators: [{ name: 'Author One', role: 'author' }, { name: 'Author Two', role: 'author' }],
    media_book: { page_count: 476 },
  });
  assert.deepEqual(facts, { kindLabel: 'Book', year: 2021, credits: ['By Author One, Author Two'], facts: ['476 pages'], genres: [] });
});

test('itemFacts for an audiobook: author, narrator and length', () => {
  const facts = itemFacts({
    kind: 'audiobook', year: 2020, creators: [{ name: 'Author One', role: 'author' }],
    media_audiobook: [{ narrators: ['Reader One'], length_min: 970 }],
  });
  assert.deepEqual(facts.credits, ['By Author One', 'Read by Reader One']);
  assert.deepEqual(facts.facts, ['16 h 10 min']);
});

test('itemFacts for a game: makers, platforms and time to finish', () => {
  const facts = itemFacts({
    kind: 'game', year: 2025, creators: [{ name: 'Studio One', role: 'developer' }, { name: 'Label One', role: 'publisher' }],
    media_game: { platforms: ['PC', 'Console A', 'Console B', 'Console C', 'Console D'], developers: [], time_to_beat_main_min: 1320 },
  });
  assert.equal(facts.kindLabel, 'Game');
  assert.deepEqual(facts.credits, ['Made by Studio One']);
  assert.deepEqual(facts.facts, ['PC, Console A, Console B, Console C', 'About 22 h to finish']);
});

test('itemFacts leaves out what the catalog does not have, and never throws', () => {
  assert.deepEqual(itemFacts({ kind: 'book', creators: [] }), { kindLabel: 'Book', year: null, credits: [], facts: [], genres: [] });
  assert.deepEqual(itemFacts(null), { kindLabel: '', year: null, credits: [], facts: [], genres: [] });
  assert.deepEqual(itemFacts({ kind: 'podcast', year: 0 }), { kindLabel: '', year: null, credits: [], facts: [], genres: [] });
});

test('parseProgress: empty clears, a bad entry is refused, the unit sets the limits', () => {
  assert.equal(parseProgress('', 'percent'), null);
  assert.equal(parseProgress('  ', 'hours'), null);
  assert.equal(parseProgress('45', 'percent'), 45);
  assert.equal(parseProgress('100', 'percent'), 100);
  assert.equal(parseProgress('101', 'percent'), undefined);
  assert.equal(parseProgress('-3', 'minutes'), undefined);
  assert.equal(parseProgress('abc', 'minutes'), undefined);
  assert.equal(parseProgress('12.5', 'hours'), 12.5);
  assert.equal(parseProgress('12,5', 'hours'), 12.5);
  assert.equal(parseProgress('250', 'minutes'), 250);
  assert.equal(parseProgress('33.6', 'percent'), 34);
});

test('a library rating maps onto the ten half-star steps and back', () => {
  assert.equal(ratingToTen(4.5), 9);
  assert.equal(ratingToTen(0.5), 1);
  assert.equal(ratingToTen(null), 0);
  assert.equal(ratingToTen(7), 0);
  assert.equal(ratingFromTen(9), 4.5);
  assert.equal(ratingFromTen(10), 5);
  assert.equal(ratingFromTen(0), null);
  assert.equal(ratingFromTen(11), null);
});

test('an item page is addressed by its catalog id', () => {
  assert.equal(mediaItemPath('0b6c1f6e-1111-4222-8333-444455556666'), '/media/0b6c1f6e-1111-4222-8333-444455556666');
  assert.equal(mediaItemPath('a/b'), '/media/a%2Fb');
});

test('itemFacts tidies a book\'s stored subjects and leaves a game\'s genres alone', () => {
  assert.deepEqual(itemFacts({ kind: 'book', genres: ['form:novel', 'genre:tragedy', 'Brothers and sisters'] }).genres, ['Tragedy']);
  assert.deepEqual(itemFacts({ kind: 'audiobook', genres: ['Fiction'] }).genres, ['Fiction']);
  assert.deepEqual(itemFacts({ kind: 'game', genres: ['Role-playing (RPG)', 'Indie'] }).genres, ['Role-playing (RPG)', 'Indie']);
  assert.deepEqual(itemFacts({ kind: 'book' }).genres, []);
});

test('itemFacts for an anime: studio, format, episodes, length, season', () => {
  const facts = itemFacts({
    kind: 'anime', year: 2024, creators: [{ name: 'Studio One', role: 'studio' }],
    media_anime: { format: 'TV', episodes: 12, duration_min: 24, season: 'FALL', season_year: 2024, studios: ['Studio One', 'Studio Two'] },
  });
  assert.equal(facts.kindLabel, 'Anime');
  assert.deepEqual(facts.credits, ['Made by Studio One, Studio Two']);
  assert.deepEqual(facts.facts, ['TV series', '12 episodes', '24 min per episode', 'Fall 2024']);
});

test('itemFacts for an anime leaves out what is missing and any code it has no word for', () => {
  const facts = itemFacts({ kind: 'anime', creators: [{ name: 'Studio One', role: 'studio' }], media_anime: [{ format: 'SOMETHING_NEW', episodes: 1, season: null }] });
  assert.deepEqual(facts.credits, ['Made by Studio One']);
  assert.deepEqual(facts.facts, ['1 episode']);
});

test('itemFacts for a manga: author, volumes and chapters', () => {
  const facts = itemFacts({
    kind: 'manga', year: 2010, genres: ['Action'],
    creators: [{ name: 'Writer One', role: 'author' }, { name: 'Artist One', role: 'artist' }],
    media_manga: { format: 'MANGA', volumes: 10, chapters: 1 },
  });
  assert.equal(facts.kindLabel, 'Manga');
  assert.deepEqual(facts.credits, ['By Writer One']);
  assert.deepEqual(facts.facts, ['Manga', '10 volumes', '1 chapter']);
  assert.deepEqual(facts.genres, ['Action']);
});

test('parseProgress keeps episodes and chapters whole', () => {
  assert.equal(parseProgress('7', 'episodes'), 7);
  assert.equal(parseProgress('7.6', 'chapters'), 8);
  assert.equal(parseProgress('x', 'episodes'), undefined);
});

test('descriptionText drops Markdown emphasis marks and keeps the words', () => {
  assert.equal(descriptionText('A journey, *First Example* is a tale to rival *Second Example*.'), 'A journey, First Example is a tale to rival Second Example.');
  assert.equal(descriptionText('**Bold** and ***both*** and __this__.'), 'Bold and both and this.');
  assert.equal(descriptionText('Line one\n\nLine *two*'), 'Line one\n\nLine two');
  // Not emphasis: a lone asterisk, arithmetic, a name with underscores.
  assert.equal(descriptionText('Winner* of 5 * 3 awards, see snake_case__name'), 'Winner* of 5 * 3 awards, see snake_case__name');
  assert.equal(descriptionText(null), '');
});

test('itemNoteState: a note can be written any time, and read-only shows a saved note without editing', () => {
  // Not saved yet: the box shows and can be written; saving it adds the item to the library.
  assert.deepEqual(itemNoteState(null), { show: true, canEdit: true, note: '', addsToLibrary: true });
  assert.deepEqual(itemNoteState({ id: null, note: null }), { show: true, canEdit: true, note: '', addsToLibrary: true });
  assert.deepEqual(itemNoteState({ id: 'row-1', note: null }), { show: true, canEdit: true, note: '', addsToLibrary: false });
  assert.deepEqual(itemNoteState({ id: 'row-1', note: 'Lent by a friend.' }), { show: true, canEdit: true, note: 'Lent by a friend.', addsToLibrary: false });
  assert.equal(itemNoteState({ id: 'row-1', note: '   ' }).note, '');
  // Read-only (the free plan keeps another media): a saved note shows, nothing can be written or added.
  assert.deepEqual(itemNoteState({ id: 'row-1', note: 'Lent by a friend.' }, { readOnly: true }), { show: true, canEdit: false, note: 'Lent by a friend.', addsToLibrary: false });
  assert.deepEqual(itemNoteState({ id: 'row-1', note: null }, { readOnly: true }), { show: false, canEdit: false, note: '', addsToLibrary: false });
  assert.deepEqual(itemNoteState(null, { readOnly: true }), { show: false, canEdit: false, note: '', addsToLibrary: false });
});

test('a book with a page count asks for the page and stores the percent', async () => {
  const { progressInput, progressText, parseProgressInput } = await import('../../mediaItemPage.js');
  const book = { kind: 'book', media_book: { page_count: 484 } };
  const input = progressInput(book, { progress_unit: 'percent' });
  assert.deepEqual(input, { kind: 'page', pages: 484 });
  assert.equal(parseProgressInput('121', input), 25);
  assert.equal(parseProgressInput('123', input), 25.41);
  assert.equal(parseProgressInput('0', input), 0);
  assert.equal(parseProgressInput('484', input), 100);
  assert.equal(parseProgressInput('', input), null);
  // Past the last page, a fraction or a word cannot be saved.
  assert.equal(parseProgressInput('485', input), undefined);
  assert.equal(parseProgressInput('12.5', input), undefined);
  assert.equal(parseProgressInput('ten', input), undefined);
  // Every page shows back as itself.
  for (let page = 0; page <= 484; page += 1) assert.equal(progressText(input, parseProgressInput(String(page), input)), String(page));
  // A percent saved before (an import, the old box) shows as the nearest page.
  assert.equal(progressText(input, 50), '242');
  assert.equal(progressText(input, null), '');
});

test('no page count, or not a book: the box keeps the row unit', async () => {
  const { progressInput, progressText, parseProgressInput } = await import('../../mediaItemPage.js');
  const noPages = progressInput({ kind: 'book', media_book: {} }, { progress_unit: 'percent' });
  assert.deepEqual(noPages, { kind: 'unit', unit: 'percent' });
  assert.equal(parseProgressInput('40', noPages), 40);
  assert.equal(parseProgressInput('140', noPages), undefined);
  const game = progressInput({ kind: 'game', media_game: {} }, { progress_unit: 'hours' });
  assert.deepEqual(game, { kind: 'unit', unit: 'hours' });
  assert.equal(parseProgressInput('12.34', game), 12.3);
  assert.equal(progressText(game, 12.3), '12.3');
  assert.deepEqual(progressInput({ kind: 'book', media_book: { page_count: 300 } }, null), { kind: 'unit', unit: null });
});

test('alsoAsLabel names the format, then the year when there is one', () => {
  assert.equal(alsoAsLabel({ kind: 'book', year: 1965 }), 'Book · 1965');
  assert.equal(alsoAsLabel({ kind: 'audiobook', year: null }), 'Audiobook');
  assert.equal(alsoAsLabel({ kind: 'game', year: 2013 }), 'Game · 2013');
  assert.equal(alsoAsLabel({ kind: 'movie', year: 2021 }), 'Movie · 2021');
  assert.equal(alsoAsLabel({ kind: 'tv', year: 2000 }), 'TV show · 2000');
  // A format Plot has no word for shows its year alone, never a raw code.
  assert.equal(alsoAsLabel({ kind: 'opera', year: 1900 }), '1900');
  assert.equal(alsoAsLabel(null), '');
});

test('alsoAsInCatalog: a book, audiobook or game with an id opens its own page; a movie or show does not', () => {
  assert.equal(alsoAsInCatalog({ kind: 'book', id: 'item-1' }), true);
  assert.equal(alsoAsInCatalog({ kind: 'game', id: 'item-2' }), true);
  assert.equal(alsoAsInCatalog({ kind: 'movie', tmdbId: 11 }), false);
  assert.equal(alsoAsInCatalog({ kind: 'tv', id: 'item-3' }), false);
  assert.equal(alsoAsInCatalog({ kind: 'game' }), false);
  assert.equal(alsoAsInCatalog(null), false);
});

test('a long Also as list shows its first few links until See all is opened', () => {
  const list = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'movie', tmdbId: i + 1 }));
  // Up to one over the short count is drawn whole: no button for a single row.
  for (const n of [0, 1, ALSO_AS_SHORT, ALSO_AS_SHORT + 1]) {
    assert.equal(alsoAsFolds(list(n)), false);
    assert.equal(alsoAsShown(list(n), false).length, n);
  }
  const long = list(ALSO_AS_SHORT + 2);
  assert.equal(alsoAsFolds(long), true);
  assert.deepEqual(alsoAsShown(long, false), long.slice(0, ALSO_AS_SHORT));
  assert.equal(alsoAsShown(long, true), long);
  assert.equal(alsoAsFolds(undefined), false);
});

test('the line on the artwork names who made it plainly, then the year and the facts', () => {
  assert.equal(itemHeroLine({
    kind: 'audiobook', year: 2020, creators: [{ name: 'Author One', role: 'author' }],
    media_audiobook: [{ narrators: ['Reader One'], length_min: 970 }],
  }), 'Author One · 2020 · 16 h 10 min');
  assert.equal(itemHeroLine({ kind: 'book', year: 2021, creators: [{ name: 'Author One', role: 'author' }], media_book: { page_count: 476 } }), 'Author One · 2021 · 476 pages');
  // Nothing known leaves nothing, not separators.
  assert.equal(itemHeroLine({ kind: 'book', creators: [] }), '');
  assert.equal(itemHeroLine({ kind: 'game', year: 2017, media_game: { developers: ['Studio One'] } }), 'Studio One · 2017');
});

test('the Details table lists what the catalog knows, in the design order, and leaves out what it does not', () => {
  assert.deepEqual(itemDetails({
    kind: 'audiobook', year: 2020, creators: [{ name: 'Author One', role: 'author' }],
    media_audiobook: [{ narrators: ['Reader One', 'Reader Two'], length_min: 970 }],
  }), [
    { label: 'Author', value: 'Author One' }, { label: 'Narrator', value: 'Reader One, Reader Two' },
    { label: 'Length', value: '16 h 10 min' }, { label: 'Published', value: '2020' },
  ]);
  assert.deepEqual(itemDetails({ kind: 'book', year: 2021, creators: [{ name: 'Author One', role: 'author' }], media_book: { page_count: 476 } }), [
    { label: 'Author', value: 'Author One' }, { label: 'Pages', value: '476' }, { label: 'Published', value: '2021' },
  ]);
  // A book the catalog knows only by name and author: one row.
  assert.deepEqual(itemDetails({ kind: 'book', year: null, creators: [{ name: 'Author One', role: 'author' }], media_book: null }), [{ label: 'Author', value: 'Author One' }]);
  assert.deepEqual(itemDetails({ kind: 'book', creators: [] }), []);
  assert.deepEqual(itemDetails({ kind: 'manga', year: 1999, creators: [{ name: 'Author One', role: 'author' }], media_manga: { format: 'MANGA', volumes: 12, chapters: 0 } }), [
    { label: 'Author', value: 'Author One' }, { label: 'Format', value: 'Manga' }, { label: 'Volumes', value: '12' }, { label: 'Published', value: '1999' },
  ]);
  assert.deepEqual(itemDetails({ kind: 'podcast' }), []);
});
