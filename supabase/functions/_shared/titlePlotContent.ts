import type { Database } from './database.types.ts';
import noindexSlugs from '../../../marketing/seo/noindex-slugs.json' with { type: 'json' };

type Client = ReturnType<typeof import('npm:@supabase/supabase-js@2').createClient<Database>>;
const excluded = new Set(noindexSlugs);
const visible = ['approved', 'published', 'partially_published'];

export type PlotContent = {
  articles: { slug: string; title: string }[];
  similar: { media_type: 'movie' | 'tv'; tmdb_id: number; title: string; poster_path: string | null }[];
  editorSummary?: string | null;
};

export async function loadTitleEditorSummary(db: Client, type: 'movie' | 'tv', id: number): Promise<{ summary: string | null; state: 'loaded' | 'unknown' }> {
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

// Each lookup is one bounded read. Failures omit only the affected block.
export async function loadTitlePlotContent(db: Client, type: 'movie' | 'tv', id: number, genres: number[]): Promise<PlotContent> {
  const articleQuery = (ref: { media_type: string; id?: number; tmdb_id?: number }) =>
    db.from('marketing_posts')
      .select('slug,copy,tmdb_refs,scheduled_for')
      .contains('tmdb_refs', [ref])
      .in('status', visible)
      .lte('scheduled_for', new Date().toISOString())
      .order('scheduled_for', { ascending: false })
      .limit(30);
  const [postsById, postsByTmdbId, titlesResult] = await Promise.allSettled([
    articleQuery({ media_type: type, id }),
    articleQuery({ media_type: type, tmdb_id: id }),
    genres.length
      ? db.from('list_items')
        .select('media_type,tmdb_id,title,poster_path,genre_ids')
        .overlaps('genre_ids', genres)
        .order('tmdb_id', { ascending: true })
        .limit(300)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const posts = [postsById, postsByTmdbId]
    .flatMap((result) => result.status === 'fulfilled' && !result.value.error ? result.value.data || [] : []);
  const articles = [...new Map(posts.map((post) => [post.slug, post])).values()]
    .filter((p) => p.slug && !excluded.has(p.slug) && Array.isArray(p.tmdb_refs)
      && p.tmdb_refs.some((r) => typeof r === 'object' && r !== null && !Array.isArray(r)
        && r.media_type === type && (r.id === id || r.tmdb_id === id)))
    .sort((a, b) => b.scheduled_for.localeCompare(a.scheduled_for))
    .slice(0, 3)
    .map((p) => ({ slug: p.slug!, title: String((p.copy as { page_title?: string } | null)?.page_title || p.slug) }));

  const candidates = titlesResult.status === 'fulfilled' && !titlesResult.value.error ? titlesResult.value.data || [] : [];
  const unique = new Map<string, typeof candidates[number]>();
  for (const row of candidates) {
    if ((row.media_type !== 'movie' && row.media_type !== 'tv') || !row.title || row.tmdb_id === id && row.media_type === type) continue;
    unique.set(`${row.media_type}:${row.tmdb_id}`, row);
  }
  const ids = [...unique.values()].map((row) => row.tmdb_id);
  if (!ids.length) return { articles, similar: [] };
  const { data: kept, error } = await db.from('title_indexable_titles')
    .select('media_type,tmdb_id').in('tmdb_id', ids);
  if (error) return { articles, similar: [] };
  const keptKeys = new Set((kept || []).map((row) => `${row.media_type}:${row.tmdb_id}`));
  const similar = [...unique.values()]
    .filter((row) => keptKeys.has(`${row.media_type}:${row.tmdb_id}`))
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
  return { articles, similar };
}
