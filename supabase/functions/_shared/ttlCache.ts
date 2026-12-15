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
 *   - A failed or timed-out load is never stored as an answer.
 *   - If an older good answer exists (younger than maxStaleMs) it is served and
 *     flagged stale, so a page still renders while the database is down.
 *   - With no good answer the caller gets null and decides what to do (the
 *     existing behaviour). After a failure the database is left alone for
 *     retryAfterMs, so a struggling database is not hammered once per render.
 *   - Concurrent callers for one key share a single load.
 *
 * Events carry a cache name and numbers only: no ids, rows, emails or keys.
 */

export type CacheHit<V> = { value: V; stale: boolean };

export type CacheEvent = {
  cache: string;
  event: 'refresh_failed' | 'stale_served' | 'cooldown_skip';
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
  /** A load that has not settled by then counts as failed. */
  loadTimeoutMs: number;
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
  const entries = new Map<string, { value: V; at: number }>();
  const failedAt = new Map<string, number>();
  const inflight = new Map<string, Promise<CacheHit<V> | null>>();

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

  async function load(key: string, loader: () => Promise<V>): Promise<CacheHit<V> | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const value = await Promise.race([
        loader(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('load timed out')), options.loadTimeoutMs);
        }),
      ]);
      remember(entries, key, { value, at: now() });
      failedAt.delete(key);
      return { value, stale: false };
    } catch {
      remember(failedAt, key, now());
      emit('refresh_failed');
      return stale(key);
    } finally {
      clearTimeout(timer);
      inflight.delete(key);
    }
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
      const started = load(key, loader);
      inflight.set(key, started);
      return started;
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
