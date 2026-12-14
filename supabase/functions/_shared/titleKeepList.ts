/**
 * The title-page keep-list (title_indexable_titles), loaded once per TTL.
 *
 * Every render used to ask the database "is this one title kept?", plus a
 * second "is the list empty?" probe on a miss. The list is a few thousand
 * rows, so one paged read per isolate per TTL answers every render in memory.
 *
 * Fail-safe rules, in order:
 *   - An empty list is never a good snapshot (it means "not loaded", not
 *     "Plot has no pages"), so it is treated as a failed load.
 *   - If a refresh fails, the last good snapshot serves for up to maxStaleMs.
 *     A title missing from a stale snapshot answers 'unknown', never
 *     'not-member', so the page is not cached as noindex on old data.
 *   - With no snapshot at all, the per-title lookup that existed before runs
 *     unchanged.
 * Adult titles are decided elsewhere (adultTitleReason) and never reach this
 * lookup as indexable, whatever the snapshot says.
 */
import { createLoadingCache, type CacheEvent, type LoadingCache } from './ttlCache.ts';

export type KeepState = 'member' | 'not-member' | 'unknown';
type KeepRef = { media_type: 'movie' | 'tv'; tmdb_id: number };

export const KEEP_LIST_TTL_MS = 10 * 60 * 1000;
export const KEEP_LIST_MAX_STALE_MS = 6 * 60 * 60 * 1000;
export const keepKey = (type: string, id: number) => `${type}:${id}`;

export function createKeepListLookup(options: {
  read: () => Promise<readonly KeepRef[]>;
  fallback: (type: 'movie' | 'tv', id: number) => Promise<KeepState>;
  ttlMs?: number;
  maxStaleMs?: number;
  now?: () => number;
  onEvent?: (event: CacheEvent) => void;
}) {
  const cache: LoadingCache<ReadonlySet<string>> = createLoadingCache<ReadonlySet<string>>({
    name: 'keep_list',
    ttlMs: options.ttlMs ?? KEEP_LIST_TTL_MS,
    maxStaleMs: options.maxStaleMs ?? KEEP_LIST_MAX_STALE_MS,
    retryAfterMs: 30_000,
    loadTimeoutMs: 10_000,
    maxEntries: 1,
    now: options.now,
    onEvent: options.onEvent,
  });

  const snapshot = () => cache.get('all', async () => {
    const rows = await options.read();
    if (rows.length === 0) throw new Error('keep-list is empty');
    return new Set(rows.map((row) => keepKey(row.media_type, row.tmdb_id)));
  });

  return {
    snapshot,
    async state(type: 'movie' | 'tv', id: number): Promise<KeepState> {
      const hit = await snapshot();
      if (!hit) return options.fallback(type, id);
      if (hit.value.has(keepKey(type, id))) return 'member';
      return hit.stale ? 'unknown' : 'not-member';
    },
    /** The kept keys ("movie:123") while a snapshot exists, else null. */
    async keys(): Promise<{ keys: ReadonlySet<string>; stale: boolean } | null> {
      const hit = await snapshot();
      return hit ? { keys: hit.value, stale: hit.stale } : null;
    },
  };
}
