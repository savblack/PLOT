import { assertEquals } from 'jsr:@std/assert@1';
import { createLoadingCache, createRecentSet, type CacheEvent } from './ttlCache.ts';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

const options = (c: { now: () => number }, events: CacheEvent[] = []) => ({
  name: 'test',
  ttlMs: 10 * 60_000,
  maxStaleMs: 60 * 60_000,
  retryAfterMs: 30_000,
  loadTimeoutMs: 1_000,
  maxEntries: 3,
  now: c.now,
  onEvent: (event: CacheEvent) => events.push(event),
});

Deno.test('N reads inside the TTL cause one load', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  let loads = 0;
  for (let i = 0; i < 100; i++) {
    const hit = await cache.get('k', () => { loads++; return Promise.resolve('v'); });
    assertEquals(hit, { value: 'v', stale: false });
  }
  assertEquals(loads, 1);
});

Deno.test('a change shows up once the TTL has passed', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  await cache.get('k', () => Promise.resolve('old'));
  c.advance(9 * 60_000);
  assertEquals((await cache.get('k', () => Promise.resolve('new')))?.value, 'old');
  c.advance(2 * 60_000);
  assertEquals((await cache.get('k', () => Promise.resolve('new')))?.value, 'new');
});

Deno.test('concurrent callers share one load', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  let loads = 0;
  const load = async () => { loads++; await Promise.resolve(); return 'v'; };
  const results = await Promise.all(Array.from({ length: 20 }, () => cache.get('k', load)));
  assertEquals(loads, 1);
  assertEquals(results.every((hit) => hit?.value === 'v'), true);
});

Deno.test('a failed refresh serves the last good value, flagged stale', async () => {
  const c = clock();
  const events: CacheEvent[] = [];
  const cache = createLoadingCache<string>(options(c, events));
  await cache.get('k', () => Promise.resolve('good'));
  c.advance(11 * 60_000);
  const hit = await cache.get('k', () => Promise.reject(new Error('db down')));
  assertEquals(hit, { value: 'good', stale: true });
  assertEquals(events.map((e) => e.event), ['refresh_failed', 'stale_served']);
});

Deno.test('with no good value a failure returns null and is not stored', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  assertEquals(await cache.get('k', () => Promise.reject(new Error('db down'))), null);
  assertEquals(cache.size(), 0);
});

Deno.test('after a failure the database is left alone until the retry window ends', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  let loads = 0;
  const failing = () => { loads++; return Promise.reject(new Error('db down')); };
  for (let i = 0; i < 50; i++) await cache.get('k', failing);
  assertEquals(loads, 1);
  c.advance(31_000);
  await cache.get('k', failing);
  assertEquals(loads, 2);
  c.advance(31_000);
  assertEquals((await cache.get('k', () => Promise.resolve('back')))?.value, 'back');
});

Deno.test('a value older than the stale limit is not served', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  await cache.get('k', () => Promise.resolve('good'));
  c.advance(71 * 60_000);
  assertEquals(await cache.get('k', () => Promise.reject(new Error('db down'))), null);
});

Deno.test('a load that never settles counts as a failure', async () => {
  const cache = createLoadingCache<string>({ ...options(clock()), now: undefined, loadTimeoutMs: 20 });
  assertEquals(await cache.get('k', () => new Promise<string>(() => {})), null);
});

Deno.test('the oldest entries are evicted past maxEntries', async () => {
  const c = clock();
  const cache = createLoadingCache<number>(options(c));
  for (let i = 0; i < 5; i++) await cache.get(`k${i}`, () => Promise.resolve(i));
  assertEquals(cache.size(), 3);
});

Deno.test('recent set claims a key once per TTL and releases failed ones', () => {
  const c = clock();
  const recent = createRecentSet({ ttlMs: 60_000, maxEntries: 10, now: c.now });
  assertEquals(recent.claim(['a', 'b']), ['a', 'b']);
  assertEquals(recent.claim(['a', 'b', 'c']), ['c']);
  recent.release(['a']);
  assertEquals(recent.claim(['a', 'b']), ['a']);
  c.advance(61_000);
  assertEquals(recent.claim(['a', 'b']), ['a', 'b']);
});

Deno.test('peek answers only from a fresh entry and never loads', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  assertEquals(cache.peek('k'), null);
  await cache.get('k', () => Promise.resolve('v'));
  assertEquals(cache.peek('k'), { value: 'v', stale: false });
  c.advance(11 * 60_000);
  assertEquals(cache.peek('k'), null);
});
