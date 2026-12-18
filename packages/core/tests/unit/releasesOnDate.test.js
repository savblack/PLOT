import assert from 'node:assert/strict';
import test from 'node:test';
import { releasesOnDateFrom } from '../../releasesOnDate.js';

const movie = (id, extra = {}) => ({ id, title: `Movie ${id}`, poster_path: `/m${id}.jpg`, popularity: 10, genre_ids: [18], ...extra });
const show = (id, extra = {}) => ({ id, name: `Show ${id}`, poster_path: `/s${id}.jpg`, popularity: 10, genre_ids: [18], ...extra });

test('movies and shows are mixed, most popular first, and tagged with their kind', () => {
  const out = releasesOnDateFrom([movie(1, { popularity: 5 }), movie(2, { popularity: 50 })], [show(3, { popularity: 20 })]);
  assert.deepEqual(out.map(i => `${i.media_type}:${i.id}`), ['movie:2', 'tv:3', 'movie:1']);
  assert.equal(out[1].title, 'Show 3');
});

test('a title with no poster is left out', () => {
  const out = releasesOnDateFrom([movie(1, { poster_path: null })], [show(2)]);
  assert.deepEqual(out.map(i => i.id), [2]);
});

test('kids titles are left out only when the viewer hides them', () => {
  const kids = movie(1, { genre_ids: [10751] });
  assert.equal(releasesOnDateFrom([kids], [], { hideKids: true }).length, 0);
  assert.equal(releasesOnDateFrom([kids], [], { hideKids: false }).length, 1);
});

test('the list is capped and an empty answer is an empty list', () => {
  const many = Array.from({ length: 30 }, (_, i) => movie(i + 1, { popularity: i }));
  assert.equal(releasesOnDateFrom(many, [], { limit: 5 }).length, 5);
  assert.deepEqual(releasesOnDateFrom(undefined, undefined), []);
});
