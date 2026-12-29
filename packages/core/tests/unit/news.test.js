import assert from 'node:assert/strict';
import test from 'node:test';
import { NEWS_HOME_LIMIT, newsForHome, newsMetaLine, newsOpenedProps, countNewsShelfSeen } from '../../news.js';

// Ids are small made-up numbers: they are not TMDB ids (AGENTS.md: never guess
// one) and nothing here looks them up.

const post = (over = {}) => ({
  id: 1, source_id: 'example', source_name: 'Example Trade', url: 'https://example.com/a/',
  headline: 'A headline', published_at: '2026-12-28T10:00:00.000Z',
  tmdb_id: 1, media_type: 'tv', media_title: 'Harbor', poster_path: null, backdrop_path: null, release_date: '2026-03-01',
  ...over,
});

test('Home shows the newest story first and one story per title', () => {
  const rows = [
    post({ id: 1, published_at: '2026-12-28T08:00:00.000Z' }),
    post({ id: 2, published_at: '2026-12-28T11:00:00.000Z', source_id: 'other' }),
    post({ id: 3, tmdb_id: 2, published_at: '2026-12-28T09:00:00.000Z' }),
    // The same number as a movie is a different title.
    post({ id: 4, media_type: 'movie', published_at: '2026-12-27T09:00:00.000Z' }),
  ];
  assert.deepEqual(newsForHome(rows).map(p => p.id), [2, 3, 4]);
});

test('the shelf stops at its limit', () => {
  const rows = Array.from({ length: NEWS_HOME_LIMIT + 5 }, (_, i) => post({ id: i + 1, tmdb_id: i + 1 }));
  assert.equal(newsForHome(rows).length, NEWS_HOME_LIMIT);
  assert.equal(newsForHome(rows, { limit: 2 }).length, 2);
});

test('a row that is not a whole post is never shown', () => {
  for (const bad of [
    { url: 'http://example.com/a/' },
    { url: 'javascript:alert(1)' },
    { url: '' },
    { headline: '   ' },
    { source_name: '' },
    { tmdb_id: null },
    { tmdb_id: 0 },
    { media_type: 'book' },
    { published_at: 'never' },
  ]) {
    assert.deepEqual(newsForHome([post(bad)]), [], JSON.stringify(bad));
  }
  assert.deepEqual(newsForHome(null), []);
  assert.deepEqual(newsForHome([null, undefined]), []);
});

test('the line under a headline names the title, its year and its kind', () => {
  assert.equal(newsMetaLine(post()), 'Harbor · 2026 · TV');
  assert.equal(newsMetaLine(post({ media_type: 'movie', release_date: null })), 'Harbor · Movie');
});

test('the open event says which publication and title, never the headline or link', () => {
  assert.deepEqual(newsOpenedProps(post()), { source_id: 'example', tmdb_id: 1, media_type: 'tv' });
});

test('the shelf being seen is counted once per session, per viewer, and not when empty', () => {
  const sent = [];
  const track = (event, props) => sent.push([event, props]);
  const posts = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const viewer = `viewer-${Math.random()}`;
  assert.equal(countNewsShelfSeen({ userId: viewer, posts: [], track }), false);
  assert.equal(countNewsShelfSeen({ userId: null, posts, track }), false);
  assert.equal(countNewsShelfSeen({ userId: viewer, posts, track }), true);
  assert.equal(countNewsShelfSeen({ userId: viewer, posts, track }), false);
  assert.equal(countNewsShelfSeen({ userId: `${viewer}-other`, posts: posts.slice(0, 1), track }), true);
  assert.deepEqual(sent, [['news_shelf_viewed', { post_count: 3 }], ['news_shelf_viewed', { post_count: 1 }]]);
});
