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

// A loader the test settles by hand, to stand in for a slow database.
function slowLoader<V>() {
  let loads = 0;
  let resolve!: (value: V) => void;
  let reject!: (err: Error) => void;
  const load = () => { loads++; return new Promise<V>((res, rej) => { resolve = res; reject = rej; }); };
  return { load, loads: () => loads, resolve: (v: V) => resolve(v), reject: (e: Error) => reject(e) };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

Deno.test('a load that succeeds after its timeout is stored, so the next read is a hit', async () => {
  const c = clock();
  const events: CacheEvent[] = [];
  const cache = createLoadingCache<string>({ ...options(c, events), loadTimeoutMs: 20 });
  const slow = slowLoader<string>();
  // The caller that timed out gets what it got before: nothing.
  assertEquals(await cache.get('k', slow.load), null);
  assertEquals(cache.size(), 0);
  slow.resolve('late');
  await tick();
  let again = 0;
  assertEquals(await cache.get('k', () => { again++; return Promise.resolve('second'); }), { value: 'late', stale: false });
  assertEquals(cache.peek('k'), { value: 'late', stale: false });
  assertEquals(again, 0);
  // The failure mark went with it: once the TTL ends the key loads again at once.
  c.advance(11 * 60_000);
  assertEquals((await cache.get('k', () => Promise.resolve('fresh')))?.value, 'fresh');
  assertEquals(events.map((e) => e.event), ['refresh_failed']);
});

Deno.test('a load that fails after its timeout stores nothing and raises no unhandled rejection', async () => {
  const c = clock();
  const cache = createLoadingCache<string>({ ...options(c), loadTimeoutMs: 20 });
  const slow = slowLoader<string>();
  assertEquals(await cache.get('k', slow.load), null);
  slow.reject(new Error('db gave up'));
  // Deno fails the test on an unhandled rejection, so reaching the asserts is the check.
  await tick();
  assertEquals(cache.size(), 0);
  assertEquals(cache.peek('k'), null);
  // Still inside the retry window that began at the timeout.
  assertEquals(await cache.get('k', slow.load), null);
  assertEquals(slow.loads(), 1);
  c.advance(31_000);
  assertEquals((await cache.get('k', () => Promise.resolve('back')))?.value, 'back');
});

Deno.test('no second load starts while a timed-out one is still running, even past the retry window', async () => {
  const c = clock();
  const events: CacheEvent[] = [];
  const cache = createLoadingCache<string>({ ...options(c, events), loadTimeoutMs: 20, giveUpAfterMs: 10 * 60_000 });
  const slow = slowLoader<string>();
  assertEquals(await cache.get('k', slow.load), null);
  for (let i = 0; i < 5; i++) {
    c.advance(31_000);
    assertEquals(await cache.get('k', slow.load), null);
  }
  assertEquals(slow.loads(), 1);
  assertEquals(events.filter((e) => e.event === 'load_still_running').length, 5);
  slow.resolve('late');
  await tick();
  assertEquals(await cache.get('k', slow.load), { value: 'late', stale: false });
  assertEquals(slow.loads(), 1);
});

Deno.test('a stale value is still served while a timed-out refresh is running', async () => {
  const c = clock();
  const cache = createLoadingCache<string>({ ...options(c), loadTimeoutMs: 20, giveUpAfterMs: 10 * 60_000 });
  await cache.get('k', () => Promise.resolve('good'));
  c.advance(11 * 60_000);
  const slow = slowLoader<string>();
  assertEquals(await cache.get('k', slow.load), { value: 'good', stale: true });
  c.advance(31_000);
  assertEquals(await cache.get('k', slow.load), { value: 'good', stale: true });
  assertEquals(slow.loads(), 1);
  slow.resolve('new');
  await tick();
  assertEquals(await cache.get('k', slow.load), { value: 'new', stale: false });
});

Deno.test('a load that never settles is given up on, and a late answer from it never replaces a newer one', async () => {
  const c = clock();
  const cache = createLoadingCache<string>({ ...options(c), loadTimeoutMs: 20, giveUpAfterMs: 60_000 });
  const hung = slowLoader<string>();
  assertEquals(await cache.get('k', hung.load), null);
  // Past the retry window, not yet given up on: the key is left alone.
  c.advance(31_000);
  assertEquals(await cache.get('k', hung.load), null);
  assertEquals(hung.loads(), 1);
  // Given up on: the key may load again.
  c.advance(31_000);
  assertEquals((await cache.get('k', () => Promise.resolve('newer')))?.value, 'newer');
  hung.resolve('older');
  await tick();
  assertEquals(cache.peek('k'), { value: 'newer', stale: false });
});

Deno.test('a loader that throws before returning a promise is a failed load, not a stuck key', async () => {
  const c = clock();
  const cache = createLoadingCache<string>(options(c));
  const broken = (): Promise<string> => { throw new Error('broke before the query'); };
  assertEquals(await cache.get('k', broken), null);
  assertEquals(cache.size(), 0);
  // Inside the retry window the key is left alone; after it, it loads again.
  assertEquals(await cache.get('k', () => Promise.resolve('too soon')), null);
  c.advance(31_000);
  assertEquals(await cache.get('k', () => Promise.resolve('recovered')), { value: 'recovered', stale: false });
});
