import type { Database } from './database.types.ts';
import noindexSlugs from '../../../marketing/seo/noindex-slugs.json' with { type: 'json' };
import { createLoadingCache, type LoadingCache } from './ttlCache.ts';

export type TitleDb = ReturnType<typeof import('npm:@supabase/supabase-js@2').createClient<Database>>;
const excluded = new Set(noindexSlugs);
const visible = ['approved', 'published', 'partially_published'];

export type PlotContent = {
  articles: { slug: string; title: string }[];
  similar: { media_type: 'movie' | 'tv'; tmdb_id: number; title: string; poster_path: string | null }[];
  editorSummary?: string | null;
  /**
   * Set when a read behind articles or similar failed, so an empty block may
   * mean "could not read", not "none". Absent on a complete answer. A caller
   * that stores the content must not keep a partial one for long.
   */
  partial?: true;
};

type Articles = PlotContent['articles'];
type Candidate = {
  media_type: string;
  tmdb_id: number;
  title: string | null;
  poster_path: string | null;
  genre_ids: number[];
};

/**
 * Per-isolate caches for the reads one render makes. Passing none keeps the
 * old behaviour of reading the database on every call.
 *   articles / candidates / summaries: loaded once per TTL per title (or per
 *     genre set) and served stale if a refresh fails.
 *   keptKeys: the keep-list snapshot ("movie:123" keys), or null when none is
 *     available, in which case the keep-list is read from the database.
 */
export type PlotContentCaches = {
  articles: LoadingCache<Articles>;
  candidates: LoadingCache<Candidate[]>;
  summaries: LoadingCache<string | null>;
  keptKeys?: () => Promise<ReadonlySet<string> | null>;
};

const CONTENT_TTL_MS = 10 * 60 * 1000;
const CONTENT_MAX_STALE_MS = 6 * 60 * 60 * 1000;

export function createPlotContentCaches(
  keptKeys?: PlotContentCaches['keptKeys'],
  onEvent?: Parameters<typeof createLoadingCache>[0]['onEvent'],
  now?: () => number,
): PlotContentCaches {
  const common = { ttlMs: CONTENT_TTL_MS, maxStaleMs: CONTENT_MAX_STALE_MS, retryAfterMs: 30_000, loadTimeoutMs: 6_000, onEvent, now };
  return {
    articles: createLoadingCache<Articles>({ ...common, name: 'title_articles', maxEntries: 1000 }),
    // Up to 300 rows each, and the key is a genre set, so keep few.
    candidates: createLoadingCache<Candidate[]>({ ...common, name: 'genre_candidates', maxEntries: 60 }),
    summaries: createLoadingCache<string | null>({ ...common, name: 'editor_summary', maxEntries: 1000 }),
    keptKeys,
  };
}

export async function loadTitleEditorSummary(db: TitleDb, type: 'movie' | 'tv', id: number): Promise<{ summary: string | null; state: 'loaded' | 'unknown' }> {
  try {
    // The RPC is introduced by the pending migration, so generated production types lag this branch.
    // Called on `db`, not as a detached function: supabase-js reads `this` inside rpc(), so a
    // detached call threw on every request and every kept page was served uncached.
    const client = db as unknown as { rpc(name: string, args: { p_media_type: string; p_tmdb_id: number }): PromiseLike<{ data: unknown; error: { message: string } | null }> };
    const { data, error } = await client.rpc('get_title_editor_summary', { p_media_type: type, p_tmdb_id: id });
    if (error) return { summary: null, state: 'unknown' };
    return { summary: typeof data === 'string' ? data : null, state: 'loaded' };
  } catch {
    return { summary: null, state: 'unknown' };
  }
}

/**
 * The editor summary, read once per TTL per title. A missing summary (null) is
 * a good answer and is cached; a failed read is not, and serves the last good
 * summary if there is one, else 'unknown' so the page is not cached without it.
 */
export async function loadTitleEditorSummaryCached(
  db: TitleDb,
  type: 'movie' | 'tv',
  id: number,
  cache: LoadingCache<string | null>,
): Promise<{ summary: string | null; state: 'loaded' | 'unknown' }> {
  const hit = await cache.get(`${type}:${id}`, async () => {
    const result = await loadTitleEditorSummary(db, type, id);
    if (result.state === 'unknown') throw new Error('editor summary unavailable');
    return result.summary;
  });
  return hit ? { summary: hit.value, state: 'loaded' } : { summary: null, state: 'unknown' };
}

async function fetchArticles(db: TitleDb, type: 'movie' | 'tv', id: number): Promise<{ articles: Articles; complete: boolean }> {
  const articleQuery = (ref: { media_type: string; id?: number; tmdb_id?: number }) =>
    db.from('marketing_posts')
      .select('slug,copy,tmdb_refs,scheduled_for')
      // tmdb_refs is jsonb, so the filter value must be a JSON string. Passing the
      // array itself makes supabase-js build a Postgres array literal and print each
      // object as "[object Object]", which the database rejects with a 400.
      .contains('tmdb_refs', JSON.stringify([ref]))
      .in('status', visible)
      .lte('scheduled_for', new Date().toISOString())
      .order('scheduled_for', { ascending: false })
      .limit(30);
  const results = await Promise.allSettled([
    articleQuery({ media_type: type, id }),
    articleQuery({ media_type: type, tmdb_id: id }),
  ]);
  const complete = results.every((result) => result.status === 'fulfilled' && !result.value.error);
  const posts = results
    .flatMap((result) => result.status === 'fulfilled' && !result.value.error ? result.value.data || [] : []);
  const articles = [...new Map(posts.map((post) => [post.slug, post])).values()]
    .filter((p) => p.slug && !excluded.has(p.slug) && Array.isArray(p.tmdb_refs)
      && p.tmdb_refs.some((r) => typeof r === 'object' && r !== null && !Array.isArray(r)
        && r.media_type === type && (r.id === id || r.tmdb_id === id)))
    .sort((a, b) => b.scheduled_for.localeCompare(a.scheduled_for))
    .slice(0, 3)
    .map((p) => ({ slug: p.slug!, title: String((p.copy as { page_title?: string } | null)?.page_title || p.slug) }));
  return { articles, complete };
}

async function fetchCandidates(db: TitleDb, genres: number[]): Promise<{ rows: Candidate[]; complete: boolean }> {
  if (!genres.length) return { rows: [], complete: true };
  const [result] = await Promise.allSettled([
    db.from('list_items')
      .select('media_type,tmdb_id,title,poster_path,genre_ids')
      .overlaps('genre_ids', genres)
      .order('tmdb_id', { ascending: true })
      .limit(300),
  ]);
  const ok = result.status === 'fulfilled' && !result.value.error;
  return { rows: ok ? (result.value.data || []) as Candidate[] : [], complete: ok };
}

// Each lookup is one bounded read. Failures omit only the affected block, and
// mark the answer partial so nobody stores "none" on the strength of a failed read.
export async function loadTitlePlotContent(
  db: TitleDb,
  type: 'movie' | 'tv',
  id: number,
  genres: number[],
  caches?: PlotContentCaches,
): Promise<PlotContent> {
  const [articleResult, candidateResult] = await Promise.all([
    caches
      ? caches.articles.get(`${type}:${id}`, async () => {
        const { articles, complete } = await fetchArticles(db, type, id);
        if (!complete) throw new Error('article read incomplete');
        return articles;
      }).then((hit) => ({ value: hit?.value ?? [], complete: hit !== null }))
      : fetchArticles(db, type, id).then((result) => ({ value: result.articles, complete: result.complete })),
    caches
      ? caches.candidates.get([...genres].sort((a, b) => a - b).join(','), async () => {
        const { rows, complete } = await fetchCandidates(db, genres);
        if (!complete) throw new Error('candidate read incomplete');
        return rows;
      }).then((hit) => ({ value: hit?.value ?? [], complete: hit !== null }))
      : fetchCandidates(db, genres).then((result) => ({ value: result.rows, complete: result.complete })),
  ]);
  const articles = articleResult.value;
  // A last good answer served from the cache counts as complete; only a read with nothing to show does not.
  const partial: { partial?: true } = articleResult.complete && candidateResult.complete ? {} : { partial: true };

  const unique = new Map<string, Candidate>();
  for (const row of candidateResult.value) {
    if ((row.media_type !== 'movie' && row.media_type !== 'tv') || !row.title || row.tmdb_id === id && row.media_type === type) continue;
    unique.set(`${row.media_type}:${row.tmdb_id}`, row);
  }
  const ids = [...unique.values()].map((row) => row.tmdb_id);
  if (!ids.length) return { articles, similar: [], ...partial };
  // The keep-list snapshot answers this in memory; with no snapshot, ask the database.
  let keptKeys = caches?.keptKeys ? await caches.keptKeys() : null;
  if (!keptKeys) {
    const { data: kept, error } = await db.from('title_indexable_titles')
      .select('media_type,tmdb_id').in('tmdb_id', ids);
    if (error) return { articles, similar: [], partial: true };
    keptKeys = new Set((kept || []).map((row) => `${row.media_type}:${row.tmdb_id}`));
  }
  const kept = keptKeys;
  const similar = [...unique.values()]
    .filter((row) => kept.has(`${row.media_type}:${row.tmdb_id}`))
    .map((row) => ({
      media_type: row.media_type as 'movie' | 'tv',
      tmdb_id: row.tmdb_id,
      title: row.title!,
      poster_path: row.poster_path,
      overlap: row.genre_ids.filter((genre) => genres.includes(genre)).length,
    }))
    .sort((a, b) => b.overlap - a.overlap || a.media_type.localeCompare(b.media_type) || a.tmdb_id - b.tmdb_id)
    .slice(0, 6)
    .map(({ overlap: _overlap, ...row }) => row);
  return { articles, similar, ...partial };
}
