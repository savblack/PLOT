// Rows the public title pages remember for the daily sitemap.
//
// The database write lives in record_title_page_index: a missing row is
// inserted, and an existing row is updated only when last_seen_at is older
// than 7 days or the stored title changed. This module only dedupes the
// payload and keeps that write off the page response.

import { createRecentSet } from './ttlCache.ts';

export type IndexedTitle = {
  media_type: 'movie' | 'tv';
  tmdb_id: number;
  title: string;
};

export function uniqueTitleIndexRows(rows: readonly IndexedTitle[]): IndexedTitle[] {
  const unique = new Map<string, IndexedTitle>();
  for (const row of rows) {
    if (row?.media_type !== 'movie' && row?.media_type !== 'tv') continue;
    if (!Number.isInteger(row.tmdb_id) || row.tmdb_id <= 0) continue;
    if (typeof row.title !== 'string') continue;
    const key = `${row.media_type}:${row.tmdb_id}`;
    if (!unique.has(key)) unique.set(key, row);
  }
  return [...unique.values()];
}

// The Cloudflare side sends record=0 for a crawler's render: the daily sitemap
// build fills keep-list titles itself, so a crawl need not write. Anything
// else, including a request without the parameter, records as before.
export function shouldRecordTitles(value: string | null): boolean {
  return value !== '0';
}

// Starts the write and returns immediately. waitUntil, when the edge runtime
// provides it, keeps the isolate alive until the promise settles. A rejection
// is swallowed here so a failed index write cannot fail the page.
export function scheduleTitleIndexWrite(
  rows: readonly IndexedTitle[],
  write: (rows: IndexedTitle[]) => PromiseLike<unknown>,
  waitUntil?: (promise: Promise<unknown>) => void,
): void {
  const unique = uniqueTitleIndexRows(rows);
  if (unique.length === 0) return;
  const pending = Promise.resolve()
    .then(() => write(unique))
    .then(() => undefined, () => undefined);
  if (waitUntil) waitUntil(pending);
}

// A render records its own title and up to twelve recommendations, and the
// database already ignores a row it saw within 7 days. The call is still a
// round trip, so an isolate remembers what it recorded and skips repeats.
// The title is part of the key: a changed title is written again.
export const TITLE_INDEX_WRITE_TTL_MS = 60 * 60 * 1000;
const rowKey = (row: IndexedTitle) => `${row.media_type}:${row.tmdb_id}:${row.title}`;

export function createTitleIndexThrottle(options: { ttlMs?: number; maxEntries?: number; now?: () => number } = {}) {
  const recent = createRecentSet({
    ttlMs: options.ttlMs ?? TITLE_INDEX_WRITE_TTL_MS,
    maxEntries: options.maxEntries ?? 20000,
    now: options.now,
  });
  return {
    /** The rows not recorded by this isolate within the TTL, marked as recorded. */
    claim(rows: readonly IndexedTitle[]): IndexedTitle[] {
      const unique = uniqueTitleIndexRows(rows);
      const fresh = new Set(recent.claim(unique.map(rowKey)));
      return unique.filter((row) => fresh.has(rowKey(row)));
    },
    /** Called when the write failed, so the next render tries again. */
    release(rows: readonly IndexedTitle[]): void {
      recent.release(rows.map(rowKey));
    },
  };
}

