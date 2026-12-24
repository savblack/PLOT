import assert from 'node:assert/strict';
import test from 'node:test';

import { descriptionText, formatLength, itemFacts, itemNoteState, parseProgress, ratingFromTen, ratingToTen } from '../../mediaItemPage.js';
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

test('itemNoteState: a note needs a saved row, and read-only shows a saved note without editing', () => {
  assert.deepEqual(itemNoteState(null), { show: false, canEdit: false, note: '' });
  // A row not yet written (no id) has nothing to hold the note.
  assert.deepEqual(itemNoteState({ id: null, note: null }), { show: false, canEdit: false, note: '' });
  assert.deepEqual(itemNoteState({ id: 'row-1', note: null }), { show: true, canEdit: true, note: '' });
  assert.deepEqual(itemNoteState({ id: 'row-1', note: 'Lent by a friend.' }), { show: true, canEdit: true, note: 'Lent by a friend.' });
  // Blank is no note.
  assert.equal(itemNoteState({ id: 'row-1', note: '   ' }).note, '');
  assert.deepEqual(itemNoteState({ id: 'row-1', note: 'Lent by a friend.' }, { readOnly: true }), { show: true, canEdit: false, note: 'Lent by a friend.' });
  assert.deepEqual(itemNoteState({ id: 'row-1', note: null }, { readOnly: true }), { show: false, canEdit: false, note: '' });
});
