import { assertEquals } from 'jsr:@std/assert@1';
import { simklExactMatches, simklReviewEntries } from './simklReview.ts';
import series from '../../../packages/core/tests/fixtures/imports/tmdb-episode-series.json' with { type: 'json' };
import { parseSimklUnmatched } from './simklSync.js';

Deno.test('entries are rebuilt field by field and anything malformed is dropped', () => {
  const out = simklReviewEntries([
    { title: '  A Later Season  ', hint: 'tv', year: '2017', date: '2026-12-27', externalIds: { tvdb: '267440', imdb: 'tt2560140' }, extra: 'ignored' },
    { title: 'A Film', hint: 'movie', year: 2017, date: 'yesterday', externalIds: { imdb: 'not-an-id', tvdb: 5 } },
    { title: '', hint: 'tv' }, null, 'text', { hint: 'tv' },
  ]);
  assertEquals(out, [
    { title: 'A Later Season', hint: 'tv', year: '2017', date: '2026-12-27', externalIds: { imdb: 'tt2560140', tvdb: '267440' } },
    { title: 'A Film', hint: 'movie', year: null, date: null, externalIds: {} },
  ]);
  assertEquals(simklReviewEntries('nope'), []);
  assertEquals(simklReviewEntries(undefined), []);
});

Deno.test('no more than the limit is taken', () => {
  const many = Array.from({ length: 150 }, (_, i) => ({ title: `Title ${i}`, hint: 'tv' }));
  assertEquals(simklReviewEntries(many).length, 100);
  assertEquals(simklReviewEntries(many, 10).length, 10);
});

Deno.test('what simkl-sync sends passes through unchanged', () => {
  const sent = parseSimklUnmatched({}, {}, { anime: [
    { status: 'completed', last_watched_at: '2026-12-27T01:00:00Z', anime_type: 'tv', show: { title: 'Later Season', year: 2017, ids: { simkl: 1, tvdb: '267440' } } },
  ] });
  assertEquals(simklReviewEntries(sent), sent);
});

Deno.test('only a title an outside id named exactly is added without asking', () => {
  // The one real id comes from a recorded TMDB response; the rest are placeholders below zero.
  const id = series.result.id;
  const out = simklExactMatches([
    { status: 'matched', reason: 'external_id', tmdbId: id, mediaType: 'tv', tmdbTitle: ` ${series.result.name} ` },
    { status: 'matched', reason: 'external_id', tmdbId: id, mediaType: 'tv', tmdbTitle: series.result.name },
    { status: 'matched', reason: 'review', tmdbId: id, mediaType: 'movie', tmdbTitle: 'Found by title search' },
    { status: 'unmatched', reason: 'external_id', candidates: [{}, {}] },
    { status: 'matched', reason: 'external_id', tmdbId: id, mediaType: 'person', tmdbTitle: 'Not a title' },
    { status: 'matched', reason: 'external_id', tmdbId: -4, mediaType: 'movie', tmdbTitle: 'No real id' },
    { status: 'matched', reason: 'external_id', tmdbId: id, mediaType: 'movie', tmdbTitle: '' },
    null,
  ]);
  assertEquals(out, [{ tmdb_id: id, media_type: 'tv', title: series.result.name }]);
});
