import assert from 'node:assert/strict';
import test from 'node:test';

import { libraryRowMinutes, libraryMinutes, combineMinutes, LIBRARY_KINDS, STAT_KINDS } from '../../mediaStats.js';
import { MINUTES_PER_PAGE, PROGRESS_UNITS } from '../../mediaCatalog.js';

const book = (fields = {}, pages = 400) => ({
  status: 'finished', progress_value: null, progress_unit: 'percent', finished_at: '2026-03-04T12:00:00+00:00',
  media_items: { kind: 'book', media_book: { page_count: pages } }, ...fields,
});
const audiobook = (fields = {}, length = 600) => ({
  status: 'finished', progress_value: null, progress_unit: 'minutes', finished_at: '2026-05-01T12:00:00+00:00',
  media_items: { kind: 'audiobook', media_audiobook: { length_min: length } }, ...fields,
});
const game = (fields = {}, mainStory = 1200) => ({
  status: 'finished', progress_value: null, progress_unit: 'hours', finished_at: '2025-12-31T12:00:00+00:00',
  media_items: { kind: 'game', media_game: { time_to_beat_main_min: mainStory } }, ...fields,
});

test('every library kind stores progress in the unit the stats read', () => {
  assert.deepEqual(Object.keys(PROGRESS_UNITS).sort(), [...LIBRARY_KINDS].sort());
  assert.deepEqual(STAT_KINDS, ['movie', 'tv', 'book', 'audiobook', 'game', 'anime', 'manga']);
});

test('a finished book counts its pages, as an estimate', () => {
  assert.deepEqual(libraryRowMinutes(book()), { kind: 'book', minutes: 400 * MINUTES_PER_PAGE, estimated: true });
});

test('a book part-way through counts the share read', () => {
  assert.equal(libraryRowMinutes(book({ status: 'in_progress', progress_value: 25 })).minutes, 100 * MINUTES_PER_PAGE);
  assert.equal(libraryRowMinutes(book({ status: 'dropped', progress_value: '50' })).minutes, 200 * MINUTES_PER_PAGE);
  // Over 100 is held to the whole book; no progress is no time.
  assert.equal(libraryRowMinutes(book({ status: 'paused', progress_value: 250 })).minutes, 400 * MINUTES_PER_PAGE);
  assert.deepEqual(libraryRowMinutes(book({ status: 'in_progress' })), { kind: 'book', minutes: 0, estimated: false });
});

test('a book with no page count is not guessed', () => {
  assert.deepEqual(libraryRowMinutes(book({}, null)), { kind: 'book', minutes: 0, estimated: false });
  assert.equal(libraryRowMinutes({ ...book(), media_items: { kind: 'book', media_book: null } }).minutes, 0);
});

test('the per-kind row may arrive as a list', () => {
  assert.equal(libraryRowMinutes({ ...book(), media_items: { kind: 'book', media_book: [{ page_count: 100 }] } }).minutes, 150);
});

test('an audiobook counts its length when finished and the minutes listened before', () => {
  assert.deepEqual(libraryRowMinutes(audiobook()), { kind: 'audiobook', minutes: 600, estimated: false });
  assert.equal(libraryRowMinutes(audiobook({ status: 'in_progress', progress_value: 90 })).minutes, 90);
  // Never more than the recording runs for.
  assert.equal(libraryRowMinutes(audiobook({ status: 'in_progress', progress_value: 900 })).minutes, 600);
  // No length on record: what was listened is all there is.
  assert.equal(libraryRowMinutes(audiobook({ progress_value: 480 }, null)).minutes, 480);
  assert.equal(libraryRowMinutes(audiobook({}, null)).minutes, 0);
});

test('a game counts the hours recorded, and the main story only as a fallback', () => {
  assert.deepEqual(libraryRowMinutes(game({ progress_value: 35.5 })), { kind: 'game', minutes: 2130, estimated: false });
  assert.deepEqual(libraryRowMinutes(game()), { kind: 'game', minutes: 1200, estimated: true });
  // Still playing with nothing recorded: no time yet, not the main story.
  assert.equal(libraryRowMinutes(game({ status: 'in_progress' })).minutes, 0);
  assert.equal(libraryRowMinutes(game({}, null)).minutes, 0);
});

test('a unit that is not the kind\'s own is not read as time', () => {
  assert.equal(libraryRowMinutes(game({ progress_value: 50, progress_unit: 'percent' }, null)).minutes, 0);
  assert.equal(libraryRowMinutes(audiobook({ status: 'in_progress', progress_value: 5, progress_unit: 'hours' })).minutes, 0);
});

test('planned rows, unknown kinds and broken rows add nothing', () => {
  assert.equal(libraryRowMinutes(book({ status: 'planned' })).minutes, 0);
  assert.equal(libraryRowMinutes({ status: 'finished', media_items: { kind: 'podcast' } }).minutes, 0);
  assert.equal(libraryRowMinutes({ status: 'finished', media_items: null }).minutes, 0);
  assert.equal(libraryRowMinutes(null).minutes, 0);
  assert.equal(libraryRowMinutes(book({ progress_value: -5, status: 'in_progress' })).minutes, 0);
});

test('libraryMinutes totals each kind and says what is estimated or unknown', () => {
  const stats = libraryMinutes([
    book(), book({ status: 'in_progress', progress_value: 50 }), book({}, null), book({ status: 'planned' }),
    audiobook(), game({ progress_value: 10 }), null,
  ]);
  assert.deepEqual(stats.byKind.book, { minutes: 900, items: 2, unknown: 1, estimated: true });
  assert.deepEqual(stats.byKind.audiobook, { minutes: 600, items: 1, unknown: 0, estimated: false });
  assert.deepEqual(stats.byKind.game, { minutes: 600, items: 1, unknown: 0, estimated: false });
  assert.equal(stats.minutes, 2100);
  assert.equal(stats.estimated, true);
  assert.deepEqual(libraryMinutes(undefined).minutes, 0);
});

test('a year counts only what was finished in it', () => {
  const rows = [
    book(),                                                  // finished 2026
    book({ status: 'in_progress', progress_value: 50 }),     // no finish: all-time only
    book({ finished_at: null }),                             // finished, undated: all-time only
    audiobook(),                                             // finished 2026
    game({ progress_value: 10 }),                            // finished 2025
  ];
  const y2026 = libraryMinutes(rows, { year: 2026 });
  assert.equal(y2026.byKind.book.minutes, 600);
  assert.equal(y2026.byKind.audiobook.minutes, 600);
  assert.equal(y2026.byKind.game.minutes, 0);
  assert.equal(libraryMinutes(rows, { year: 2025 }).minutes, 600);
  assert.equal(libraryMinutes(rows).minutes, 600 + 300 + 600 + 600 + 600);
});

test('combineMinutes puts screen and library time in one total', () => {
  const library = libraryMinutes([book(), game({ progress_value: 10 })]);
  const all = combineMinutes({ movieMinutes: 240, tvMinutes: 0, library });
  assert.deepEqual(all.parts, [
    { kind: 'movie', minutes: 240, estimated: false },
    { kind: 'book', minutes: 600, estimated: true },
    { kind: 'game', minutes: 600, estimated: false },
  ]);
  assert.equal(all.minutes, 1440);
  assert.equal(all.estimated, true);
  assert.deepEqual(combineMinutes(), { parts: [], minutes: 0, estimated: false });
  assert.equal(combineMinutes({ movieMinutes: 90, tvMinutes: 45 }).estimated, false);
});

const anime = (fields = {}, item = {}) => ({
  status: 'finished', progress_value: null, progress_unit: 'episodes', finished_at: '2026-02-01T12:00:00+00:00',
  media_items: { kind: 'anime', media_anime: { episodes: 12, duration_min: 24, ...item } }, ...fields,
});
const manga = (fields = {}) => ({
  status: 'finished', progress_value: null, progress_unit: 'chapters', finished_at: '2026-02-01T12:00:00+00:00',
  media_items: { kind: 'manga', media_manga: { chapters: 100, volumes: 10 } }, ...fields,
});

test('a finished anime counts every episode, as an estimate', () => {
  assert.deepEqual(libraryRowMinutes(anime()), { kind: 'anime', minutes: 288, estimated: true });
});

test('an anime part-way through counts the episodes watched, never more than it has', () => {
  assert.equal(libraryRowMinutes(anime({ status: 'in_progress', progress_value: 5 })).minutes, 120);
  assert.equal(libraryRowMinutes(anime({ status: 'in_progress', progress_value: 99 })).minutes, 288);
  assert.equal(libraryRowMinutes(anime({ status: 'in_progress', progress_value: null })).minutes, 0);
  assert.equal(libraryRowMinutes(anime({ status: 'planned' })).minutes, 0);
  // No length per episode, or no episode count and nothing watched: nothing to count.
  assert.equal(libraryRowMinutes(anime({}, { duration_min: null })).minutes, 0);
  assert.equal(libraryRowMinutes(anime({}, { episodes: null })).minutes, 0);
  assert.equal(libraryRowMinutes(anime({ progress_value: 3 }, { episodes: null })).minutes, 72);
});

test('a manga adds no minutes but still counts as an item', () => {
  assert.deepEqual(libraryRowMinutes(manga()), { kind: 'manga', minutes: 0, estimated: false });
  const total = libraryMinutes([manga(), manga({ status: 'planned' }), anime()]);
  assert.deepEqual(total.byKind.manga, { minutes: 0, items: 1, unknown: 0, estimated: false });
  assert.deepEqual(total.byKind.anime, { minutes: 288, items: 1, unknown: 0, estimated: true });
  assert.equal(total.minutes, 288);
  assert.equal(total.estimated, true);
  const combined = combineMinutes({ library: total });
  assert.deepEqual(combined.parts.map((p) => p.kind), ['anime']);
});
