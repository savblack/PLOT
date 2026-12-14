// Which Trakt failures are retried, when a queued change is given up on, how
// far back a repeat sync asks, and that nothing from a raw error is stored.
import { assertEquals } from 'jsr:@std/assert@1';
import {
  ACTIVITY_MARGIN_MS, OUTBOX_MAX_ATTEMPTS, OutboxPayloadError, TraktAuthError, TraktHttpError, historySectionsToPull,
  outboxFailure, safeTraktError, splitByPoster, traktFailureKind,
} from './traktSyncPolicy.ts';

const timeout = new DOMException('The signal timed out', 'TimeoutError');
const network = new TypeError('error sending request for url (https://example.invalid/x?api_key=SECRET)');

Deno.test('busy, slow, down and unreachable are retried; a refusal is not', () => {
  for (const status of [408, 429, 500, 502, 503]) assertEquals(traktFailureKind(new TraktHttpError(status, '/p')), 'retry');
  for (const status of [400, 403, 404, 409, 422]) assertEquals(traktFailureKind(new TraktHttpError(status, '/p')), 'permanent');
  assertEquals(traktFailureKind(timeout), 'retry');
  assertEquals(traktFailureKind(network), 'retry');
  assertEquals(traktFailureKind(new TraktAuthError('expired')), 'retry');
  assertEquals(traktFailureKind(new OutboxPayloadError('no id')), 'permanent');
});

Deno.test('a retryable failure stays pending until the attempts run out, and stops the queue', () => {
  const busy = new TraktHttpError(429, '/users/me/watchlist');
  assertEquals(outboxFailure(1, busy).status, 'pending');
  assertEquals(outboxFailure(OUTBOX_MAX_ATTEMPTS - 1, busy).status, 'pending');
  assertEquals(outboxFailure(OUTBOX_MAX_ATTEMPTS, busy).status, 'error');
  assertEquals(outboxFailure(OUTBOX_MAX_ATTEMPTS + 3, busy).status, 'error');
  // Later rows wait: a "remove" must not overtake the "add" before it.
  assertEquals(outboxFailure(1, busy).stop, true);
  assertEquals(outboxFailure(OUTBOX_MAX_ATTEMPTS, timeout).stop, true);
});

Deno.test('a refusal is an error at once and lets the rest of the queue go', () => {
  assertEquals(outboxFailure(1, new TraktHttpError(404, '/users/me/watchlist')), {
    status: 'error', lastError: 'Trakt returned an error (404).', stop: false,
  });
  assertEquals(outboxFailure(1, new OutboxPayloadError('Missing tmdb_id')).status, 'error');
});

Deno.test('stored error text is a fixed sentence, never the raw message', () => {
  assertEquals(safeTraktError(network), 'Sync could not finish.');
  assertEquals(safeTraktError(new Error('https://api.themoviedb.org/3/movie/1?api_key=SECRET')), 'Sync could not finish.');
  assertEquals(safeTraktError(timeout), 'Trakt did not respond in time.');
  assertEquals(safeTraktError(new TraktAuthError('whatever SECRET')), 'Trakt session expired. Reconnect Trakt.');
  assertEquals(safeTraktError(new TraktHttpError(429, '/p')), 'Trakt is busy. It will be tried again.');
  assertEquals(safeTraktError(new TraktHttpError(500, '/p?token=SECRET')), 'Trakt returned an error (500).');
  assertEquals(safeTraktError(null), 'Sync could not finish.');
  for (const err of [network, timeout, new TraktHttpError(500, '/p?token=SECRET'), new OutboxPayloadError('SECRET')]) {
    assertEquals(safeTraktError(err).includes('SECRET'), false);
    assertEquals(outboxFailure(1, err).lastError.includes('SECRET'), false);
  }
});

const LAST = '2026-12-10T08:00:00.000Z';
const acts = (movies: unknown, episodes: unknown) => ({ all: 'x', movies: { watched_at: movies }, episodes: { watched_at: episodes } });
const both = { movies: true, shows: true };

Deno.test('nothing watched since the last sync: neither half is pulled', () => {
  assertEquals(historySectionsToPull(acts('2026-12-01T00:00:00.000Z', '2026-12-09T23:00:00.000Z'), LAST), { movies: false, shows: false });
});

Deno.test('a change in one half pulls that half only', () => {
  assertEquals(historySectionsToPull(acts('2026-12-10T09:00:00.000Z', '2026-12-01T00:00:00.000Z'), LAST), { movies: true, shows: false });
  assertEquals(historySectionsToPull(acts('2026-12-01T00:00:00.000Z', '2026-12-11T00:00:00.000Z'), LAST), { movies: false, shows: true });
});

Deno.test('a first sync, a full sync and an unreadable last-sync time pull everything', () => {
  const quiet = acts('2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z');
  assertEquals(historySectionsToPull(quiet, null), both);
  assertEquals(historySectionsToPull(quiet, undefined), both);
  assertEquals(historySectionsToPull(quiet, ''), both);
  assertEquals(historySectionsToPull(quiet, 'not a date'), both);
  assertEquals(historySectionsToPull(quiet, LAST, true), both);
});

Deno.test('a failed, missing or oddly shaped answer pulls everything', () => {
  for (const bad of [null, undefined, 'ok', 42, [], {}, { movies: null, episodes: null }, { movies: 'x', episodes: [] }]) {
    assertEquals(historySectionsToPull(bad, LAST), both);
  }
  assertEquals(historySectionsToPull(acts(null, undefined), LAST), both);
  assertEquals(historySectionsToPull(acts('soon', 1765353600000), LAST), both);
  // One half unreadable: that half is pulled, the readable quiet one is not.
  assertEquals(historySectionsToPull(acts(null, '2026-12-01T00:00:00.000Z'), LAST), { movies: true, shows: false });
  assertEquals(historySectionsToPull({ episodes: { watched_at: '2026-12-01T00:00:00.000Z' } }, LAST), { movies: true, shows: false });
});

Deno.test('a time inside the clock margin counts as changed; just outside it does not', () => {
  const last = Date.parse(LAST);
  const at = (ms: number) => new Date(ms).toISOString();
  const old = '2026-12-01T00:00:00.000Z';
  assertEquals(historySectionsToPull(acts(at(last - ACTIVITY_MARGIN_MS), old), LAST).movies, true);
  assertEquals(historySectionsToPull(acts(at(last - ACTIVITY_MARGIN_MS + 1), old), LAST).movies, true);
  assertEquals(historySectionsToPull(acts(at(last - ACTIVITY_MARGIN_MS - 1), old), LAST).movies, false);
  assertEquals(historySectionsToPull(acts(at(last), old), LAST).movies, true);
  assertEquals(historySectionsToPull(acts(at(last - 1000), old), LAST, false, 0).movies, false);
});

Deno.test('rows are split so no call mixes rows with and without a poster', () => {
  const rows = [
    { tmdb_id: 1, title: 'a', poster_path: '/a.jpg' },
    { tmdb_id: 2, title: 'b', poster_path: null },
    { tmdb_id: 3, title: 'c', poster_path: '' },
    { tmdb_id: 4, title: 'd', poster_path: '/d.jpg' },
  ];
  const { withPoster, withoutPoster } = splitByPoster(rows);
  assertEquals(withPoster.map(r => r.tmdb_id), [1, 4]);
  assertEquals(withoutPoster, [{ tmdb_id: 2, title: 'b' }, { tmdb_id: 3, title: 'c' }]);
  // What a bulk upsert would send as its column list: one shape per call.
  const columns = (list: object[]) => [...new Set(list.map(r => Object.keys(r).sort().join(',')))];
  assertEquals(columns(withPoster), ['poster_path,title,tmdb_id']);
  assertEquals(columns(withoutPoster), ['title,tmdb_id']);
  assertEquals(withoutPoster.some(r => 'poster_path' in r), false);
  assertEquals(splitByPoster([]), { withPoster: [], withoutPoster: [] });
});
