import { assertEquals } from 'jsr:@std/assert@1';
import { createSeasonFetcher, createShowFetcher, feedTooIncomplete, mapLimit, retryWaitMs } from './calendarSeasons.ts';

const EPISODES = [{ episode_number: 1, air_date: '2027-01-05', name: 'Pilot' }];
const okBody = () => new Response(JSON.stringify({ episodes: EPISODES }), { status: 200 });

/** A fetch that answers from a queue of responses (or thrown errors) and counts calls. */
function scripted(steps: Array<() => Response | Promise<Response>>) {
  const calls: string[] = [];
  const fetchImpl = ((input: string | URL | Request) => {
    calls.push(String(input));
    const step = steps[Math.min(calls.length - 1, steps.length - 1)];
    return Promise.resolve().then(step);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const noSleep = { sleep: () => Promise.resolve() };

Deno.test('a 200 is cached and shared', async () => {
  const { fetchImpl, calls } = scripted([okBody]);
  const fetchSeason = createSeasonFetcher({ fetchImpl, ...noSleep });
  const [a, b] = await Promise.all([fetchSeason('k', 10, 2), fetchSeason('k', 10, 2)]);
  assertEquals(a, { ok: true, episodes: EPISODES });
  assertEquals(b, a);
  await fetchSeason('k', 10, 2);
  assertEquals(calls.length, 1);
});

Deno.test('a 429 is retried once, waiting for Retry-After', async () => {
  const waits: number[] = [];
  const { fetchImpl, calls } = scripted([
    () => new Response('slow down', { status: 429, headers: { 'Retry-After': '2' } }),
    okBody,
  ]);
  const fetchSeason = createSeasonFetcher({ fetchImpl, sleep: (ms) => { waits.push(ms); return Promise.resolve(); } });
  assertEquals(await fetchSeason('k', 10, 2), { ok: true, episodes: EPISODES });
  assertEquals(calls.length, 2);
  assertEquals(waits, [2000]);
});

Deno.test('a failure is reported as a failure and never cached', async () => {
  const { fetchImpl, calls } = scripted([
    () => new Response('slow down', { status: 429 }),
    () => new Response('slow down', { status: 429 }),
    okBody,
  ]);
  const fetchSeason = createSeasonFetcher({ fetchImpl, ...noSleep });
  assertEquals(await fetchSeason('k', 10, 2), { ok: false });
  assertEquals(calls.length, 2); // one retry, no more
  // The very next request asks TMDB again instead of reading a cached miss.
  assertEquals(await fetchSeason('k', 10, 2), { ok: true, episodes: EPISODES });
  assertEquals(calls.length, 3);
});

Deno.test('a 5xx, a bad key and a thrown fetch are failures, not empty seasons', async () => {
  for (const step of [
    () => new Response('down', { status: 503 }),
    () => new Response('bad key', { status: 401 }),
    () => { throw new TypeError('error sending request for url (https://api.themoviedb.org/3/tv/10/season/2?api_key=k)'); },
  ]) {
    const { fetchImpl } = scripted([step]);
    const fetchSeason = createSeasonFetcher({ fetchImpl, ...noSleep });
    assertEquals(await fetchSeason('k', 10, 2), { ok: false });
  }
});

Deno.test('a season TMDB does not have is an answer, and is cached', async () => {
  const { fetchImpl, calls } = scripted([() => new Response('{}', { status: 404 })]);
  const fetchSeason = createSeasonFetcher({ fetchImpl, ...noSleep });
  assertEquals(await fetchSeason('k', 10, 99), { ok: true, episodes: [] });
  await fetchSeason('k', 10, 99);
  assertEquals(calls.length, 1);
});

Deno.test('when a refresh fails, the older answer is served and TMDB is asked again next time', async () => {
  let clock = 0;
  const { fetchImpl, calls } = scripted([
    okBody,
    () => new Response('down', { status: 500 }),
    () => new Response(JSON.stringify({ episodes: [] }), { status: 200 }),
  ]);
  const fetchSeason = createSeasonFetcher({ fetchImpl, ttlMs: 1000, now: () => clock, ...noSleep });
  assertEquals(await fetchSeason('k', 10, 2), { ok: true, episodes: EPISODES });
  clock = 5000; // expired
  assertEquals(await fetchSeason('k', 10, 2), { ok: true, episodes: EPISODES }); // stale, not missing
  assertEquals(calls.length, 2);
  assertEquals(await fetchSeason('k', 10, 2), { ok: true, episodes: [] }); // asked again, fresh
  assertEquals(calls.length, 3);
});

Deno.test('retryWaitMs honours Retry-After within a bound', () => {
  assertEquals(retryWaitMs('2', 3000), 2000);
  assertEquals(retryWaitMs('30', 3000), 3000);
  assertEquals(retryWaitMs(null, 3000), 1000);
  assertEquals(retryWaitMs('Wed, 21 Oct 2026 07:28:00 GMT', 3000), 1000);
  assertEquals(retryWaitMs('-1', 3000), 1000);
});

Deno.test('mapLimit never runs more than the limit at once and keeps order', async () => {
  let running = 0;
  let peak = 0;
  const out = await mapLimit(Array.from({ length: 40 }, (_, i) => i), 6, async (n) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 1));
    running--;
    return n * 2;
  });
  assertEquals(peak, 6);
  assertEquals(out, Array.from({ length: 40 }, (_, i) => i * 2));
  assertEquals(await mapLimit([], 6, () => Promise.resolve(1)), []);
});

Deno.test('feedTooIncomplete: one in ten or more answers 503', () => {
  assertEquals(feedTooIncomplete(0, 0), false);
  assertEquals(feedTooIncomplete(5, 0), false);
  assertEquals(feedTooIncomplete(1, 1), true);
  assertEquals(feedTooIncomplete(10, 1), true);
  assertEquals(feedTooIncomplete(11, 1), false);
  assertEquals(feedTooIncomplete(300, 2), false);
  assertEquals(feedTooIncomplete(300, 29), false);
  assertEquals(feedTooIncomplete(300, 30), true);
});

Deno.test('a show is cached, slimmed to what the calendar reads, and null when TMDB has none', async () => {
  const body = { id: 10, overview: 'long text', next_episode_to_air: { season_number: 6, name: 'x' }, last_episode_to_air: null, number_of_seasons: 6, seasons: [{ season_number: 5, episode_count: 22, poster_path: '/p.jpg' }], networks: [{ name: 'ABC', id: 2 }, { name: 'Other' }] };
  const { fetchImpl, calls } = scripted([() => new Response(JSON.stringify(body), { status: 200 })]);
  const fetchShow = createShowFetcher({ fetchImpl, ...noSleep });
  const expected = { ok: true, show: { next_episode_to_air: { season_number: 6 }, last_episode_to_air: null, number_of_seasons: 6, seasons: [{ season_number: 5, episode_count: 22 }], networks: [{ name: 'ABC' }] } };
  assertEquals(await fetchShow('k', 10), expected);
  assertEquals(await fetchShow('k', 10), expected);
  assertEquals(calls.length, 1);

  const gone = scripted([() => new Response('', { status: 404 })]);
  assertEquals(await createShowFetcher({ fetchImpl: gone.fetchImpl, ...noSleep })('k', 11), { ok: true, show: null });
  const down = scripted([() => new Response('', { status: 503 })]);
  assertEquals(await createShowFetcher({ fetchImpl: down.fetchImpl, ...noSleep })('k', 12), { ok: false });
});
