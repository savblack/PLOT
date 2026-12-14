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
  /**
   * The one-title lookup. Used while no keep-list snapshot is available, and to
   * check a caller's 'member' claim without loading the whole list.
   */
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
  /**
   * The keep state for a request that may carry the caller's own answer.
   * 'member' is checked before it is believed (a snapshot this isolate holds,
   * else one cached one-row read), because anyone can send it. 'not-member' is
   * taken as given. No hint: the lookup runs as it always did.
   */
  const keepStateFor = (type: 'movie' | 'tv', id: number, hint: 'member' | 'not-member' | null): Promise<KeepState> => {
    if (hint === 'member') return keepList.confirmMember(type, id);
    return hint ? Promise.resolve(hint) : keepList.state(type, id);
  };
  const plotContent = (type: 'movie' | 'tv', id: number, genres: number[]): Promise<PlotContent> =>
    loadTitlePlotContent(options.db(), type, id, genres, caches);
  const editorSummary = (type: 'movie' | 'tv', id: number) =>
    loadTitleEditorSummaryCached(options.db(), type, id, caches.summaries);
  return {
    keepState: keepList.state,
    keepStateFor,
    keepKeys: keepList.keys,
    plotContent,
    editorSummary,
    /**
     * What ?plot-content=1 answers with: a kept title's Plot content, or null
     * for any other title (a 404). The keep check comes first, so a title that
     * is not kept never reaches the content reads, whatever the caller claims.
     * contentState is 'partial' when an article or similar-titles read failed:
     * the blocks may be empty because they could not be read.
     */
    async keptPlotContent(type: 'movie' | 'tv', id: number, genres: number[], hint: 'member' | 'not-member' | null):
      Promise<{ content: PlotContent; summaryState: 'loaded' | 'unknown'; contentState: 'loaded' | 'partial' } | null> {
      if (await keepStateFor(type, id, hint) !== 'member') return null;
      let loaded: PlotContent = { articles: [], similar: [], partial: true };
      try { loaded = await plotContent(type, id, genres); } catch { /* Optional content must not fail the page. */ }
      // The state travels as a header, so the body keeps the shape it always had.
      const { partial, ...content }: PlotContent = loaded;
      const editor = await editorSummary(type, id);
      content.editorSummary = editor.summary;
      return { content, summaryState: editor.state, contentState: partial ? 'partial' : 'loaded' };
    },
  };
}
