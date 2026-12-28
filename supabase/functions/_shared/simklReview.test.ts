import { assertEquals } from 'jsr:@std/assert@1';
import { simklReviewEntries } from './simklReview.ts';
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

Deno.test('what simkl-sync sends passes through, less the Simkl id only the sync uses', () => {
  const sent = parseSimklUnmatched({}, {}, { anime: [
    { status: 'completed', last_watched_at: '2026-12-27T01:00:00Z', anime_type: 'tv', show: { title: 'Later Season', year: 2017, ids: { simkl: 1, tvdb: '267440' } } },
  ] });
  assertEquals(sent[0].simkl, 1);
  assertEquals(simklReviewEntries(sent), sent.map(({ simkl: _simkl, ...rest }) => rest));
});
