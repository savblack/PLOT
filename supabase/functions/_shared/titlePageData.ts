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
  const caches = createPlotContentCaches(async () => (await keepList.keys())?.keys ?? null, options.onEvent, options.now);
  return {
    keepState: keepList.state,
    keepKeys: keepList.keys,
    plotContent: (type: 'movie' | 'tv', id: number, genres: number[]): Promise<PlotContent> =>
      loadTitlePlotContent(options.db(), type, id, genres, caches),
    editorSummary: (type: 'movie' | 'tv', id: number) =>
      loadTitleEditorSummaryCached(options.db(), type, id, caches.summaries),
  };
}
