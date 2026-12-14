/**
 * The database reads one title-page render makes, behind per-isolate caches.
 * index.ts and the tests both build this, so the tests run the same wiring.
 */
import { createKeepListLookup, type KeepState } from './titleKeepList.ts';
import {
  createPlotContentCaches,
  loadTitleEditorSummaryCached,
  loadTitlePlotContent,
  type PlotContent,
  type TitleDb,
} from './titlePlotContent.ts';
import type { CacheEvent } from './ttlCache.ts';

export function createTitlePageData(options: {
  db: () => TitleDb;
  read: () => Promise<readonly { media_type: 'movie' | 'tv'; tmdb_id: number }[]>;
  /** The one-title lookup used while no keep-list snapshot is available. */
  fallback: (type: 'movie' | 'tv', id: number) => Promise<KeepState>;
  onEvent?: (event: CacheEvent) => void;
  now?: () => number;
}) {
  const keepList = createKeepListLookup({
    read: options.read,
    fallback: options.fallback,
    onEvent: options.onEvent,
    now: options.now,
  });
  // Similar titles are filtered by the snapshot only when this isolate already
  // has one. Otherwise one small in(...) read answers it, so a cold isolate
  // never loads the whole keep-list for a single page.
  const caches = createPlotContentCaches(() => Promise.resolve(keepList.warmKeys()), options.onEvent, options.now);
  return {
    keepState: keepList.state,
    /** The caller's keep state when it sent one, else the lookup. */
    keepStateFor: (type: 'movie' | 'tv', id: number, hint: 'member' | 'not-member' | null): Promise<KeepState> =>
      hint ? Promise.resolve(hint) : keepList.state(type, id),
    keepKeys: keepList.keys,
    plotContent: (type: 'movie' | 'tv', id: number, genres: number[]): Promise<PlotContent> =>
      loadTitlePlotContent(options.db(), type, id, genres, caches),
    editorSummary: (type: 'movie' | 'tv', id: number) =>
      loadTitleEditorSummaryCached(options.db(), type, id, caches.summaries),
  };
}
