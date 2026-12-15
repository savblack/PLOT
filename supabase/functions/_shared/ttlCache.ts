/**
 * Small in-memory caches for the title-page edge function.
 *
 * An edge isolate serves many renders, and every render used to read the same
 * rows again: the keep-list, the editor summary, the articles linked to a
 * title. On the Free plan's Nano compute that read traffic froze the database.
 * These caches keep the last good answer per isolate. They are not shared
 * across isolates, so a cold isolate reads once, then serves from memory.
 *
 * Failure rules, which matter more than the happy path:
 *   - A failed or timed-out load is never stored as an answer. A load that
 *     succeeds after its timeout is stored when it arrives: the caller that
 *     timed out has already been answered, and the next one gets a hit.
 *   - If an older good answer exists (younger than maxStaleMs) it is served and
 *     flagged stale, so a page still renders while the database is down.
 *   - With no good answer the caller gets null and decides what to do (the
 *     existing behaviour). After a failure the database is left alone for
 *     retryAfterMs, so a struggling database is not hammered once per render.
 *   - Concurrent callers for one key share a single load, and no second load
 *     starts for a key while an earlier one is still running.
 *
 * Events carry a cache name and numbers only: no ids, rows, emails or keys.
 */

export type CacheHit<V> = { value: V; stale: boolean };

export type CacheEvent = {
  cache: string;
  event: 'refresh_failed' | 'stale_served' | 'cooldown_skip' | 'load_still_running';
  ageSeconds?: number;
};

export type LoadingCacheOptions = {
  name: string;
  /** How long an answer counts as fresh. */
  ttlMs: number;
  /** How long past the fresh window a failed refresh may still serve it. */
  maxStaleMs: number;
  /** After a failed load, how long to leave the database alone for that key. */
  retryAfterMs: number;
  /** A load that has not settled by then counts as failed for its caller. Its result is still stored if it arrives. */
  loadTimeoutMs: number;
  /**
   * A load still running this long after it started is given up on, so a loader
   * that never settles cannot block its key for the isolate's lifetime.
   * Defaults to ten timeouts.
   */
  giveUpAfterMs?: number;
  maxEntries: number;
  now?: () => number;
  onEvent?: (event: CacheEvent) => void;
};

export type LoadingCache<V> = {
  get(key: string, load: () => Promise<V>): Promise<CacheHit<V> | null>;
  /** The fresh answer if this isolate already holds one. Never loads and never counts as a failure. */
  peek(key: string): CacheHit<V> | null;
  size(): number;
};

export function createLoadingCache<V>(options: LoadingCacheOptions): LoadingCache<V> {
  const now = options.now ?? Date.now;
  const giveUpAfterMs = options.giveUpAfterMs ?? options.loadTimeoutMs * 10;
  // seq is the order the loads started in, so an old load cannot replace a newer answer.
  const entries = new Map<string, { value: V; at: number; seq: number }>();
  let started = 0;
  const failedAt = new Map<string, number>();
  const inflight = new Map<string, Promise<CacheHit<V> | null>>();
  // Loads whose loader has not settled yet, including ones past their timeout.
  const running = new Map<string, { startedAt: number; seq: number }>();

  const emit = (event: CacheEvent['event'], at?: number) =>
    options.onEvent?.({ cache: options.name, event, ageSeconds: at === undefined ? undefined : Math.round((now() - at) / 1000) });

  function stale(key: string): CacheHit<V> | null {
    const entry = entries.get(key);
    if (!entry) return null;
    if (now() - entry.at >= options.ttlMs + options.maxStaleMs) {
      entries.delete(key);
      return null;
    }
    emit('stale_served', entry.at);
    return { value: entry.value, stale: true };
  }

  function remember<T>(map: Map<string, T>, key: string, value: T) {
    map.delete(key);
    map.set(key, value);
    while (map.size > options.maxEntries) map.delete(map.keys().next().value as string);
  }

  function fail(key: string): CacheHit<V> | null {
    remember(failedAt, key, now());
    emit('refresh_failed');
    return stale(key);
  }

  // The caller waits for loadTimeoutMs at most. The loader's queries cannot be
  // cancelled, so they run on, and a load that finishes late is still stored:
  // on a slow database every load is a late one, and throwing each away meant
  // the cache never filled and the same paged read restarted every retry window.
  function load(key: string, loader: () => Promise<V>): Promise<CacheHit<V> | null> {
    const run = { startedAt: now(), seq: ++started };
    remember(running, key, run);
    let work: Promise<V>;
    // A loader that throws before returning a promise is a failed load like any other.
    try { work = Promise.resolve(loader()); } catch (err) { work = Promise.reject(err); }
    return new Promise((resolve) => {
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        inflight.delete(key);
        resolve(fail(key));
      }, options.loadTimeoutMs);
      const settle = () => {
        clearTimeout(timer);
        if (running.get(key) === run) running.delete(key);
        if (!timedOut) inflight.delete(key);
      };
      work.then((value) => {
        settle();
        // Skipped only for a load that was given up on and then overtaken by a newer one.
        if ((entries.get(key)?.seq ?? 0) < run.seq) {
          remember(entries, key, { value, at: now(), seq: run.seq });
          failedAt.delete(key);
        }
        if (!timedOut) resolve({ value, stale: false });
      }, () => {
        settle();
        // A late failure was already counted when its caller timed out.
        if (!timedOut) resolve(fail(key));
      });
    });
  }

  return {
    get(key, loader) {
      const entry = entries.get(key);
      if (entry && now() - entry.at < options.ttlMs) return Promise.resolve({ value: entry.value, stale: false });
      const pending = inflight.get(key);
      if (pending) return pending;
      const failed = failedAt.get(key);
      if (failed !== undefined && now() - failed < options.retryAfterMs) {
        emit('cooldown_skip');
        return Promise.resolve(stale(key));
      }
      // A load that outlived its timeout is still running. Starting another
      // would stack a second copy of the same queries on a slow database.
      const late = running.get(key);
      if (late && now() - late.startedAt < giveUpAfterMs) {
        emit('load_still_running');
        return Promise.resolve(stale(key));
      }
      const loading = load(key, loader);
      inflight.set(key, loading);
      return loading;
    },
    peek(key) {
      const entry = entries.get(key);
      return entry && now() - entry.at < options.ttlMs ? { value: entry.value, stale: false } : null;
    },
    size: () => entries.size,
  };
}

export type RecentSet = {
  /** Returns the keys not seen within the TTL, and marks them as seen. */
  claim(keys: readonly string[]): string[];
  /** Forgets keys, so a failed write is tried again by the next render. */
  release(keys: readonly string[]): void;
};

export function createRecentSet(options: { ttlMs: number; maxEntries: number; now?: () => number }): RecentSet {
  const now = options.now ?? Date.now;
  const seen = new Map<string, number>();
  return {
    claim(keys) {
      const fresh: string[] = [];
      const t = now();
      for (const key of keys) {
        const at = seen.get(key);
        if (at !== undefined && t - at < options.ttlMs) continue;
        fresh.push(key);
        seen.delete(key);
        seen.set(key, t);
      }
      while (seen.size > options.maxEntries) seen.delete(seen.keys().next().value as string);
      return fresh;
    },
    release(keys) {
      for (const key of keys) seen.delete(key);
    },
  };
}
