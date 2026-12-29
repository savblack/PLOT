/**
 * news-refresh: collects headlines about movies and TV for the Home news shelf.
 *
 * Once a day it reads the public RSS feed of every publication in NEWS_SOURCES
 * (_shared/newsFeed.js), works out which movie or show each new headline is
 * about, and stores one row per story in news_posts. Home shows the rows with
 * status 'published'.
 *
 * What is kept from a publication: its headline, unedited, and the link to its
 * article. Nothing else. The feed's description and body are never read, no
 * image of theirs is stored, and the article page itself is never fetched.
 * Artwork and facts on a post are Plot's own, from TMDB, for the matched title.
 *
 * Rules live in _shared/newsFeed.js and are unit-tested
 * (apps/web/tests/unit/newsFeed.test.js). The short version: a headline is
 * shown only when a name in it equals a TMDB title that is established or
 * current. Anything else is stored as 'unmatched' or 'skipped' and never
 * shown, so a wrong poster does not land on someone else's story, and so the
 * same headline is not looked up again next hour.
 *
 * What makes it safe to run unattended:
 *   - a feed that fails, redirects (a paid gate for automated readers) or
 *     answers with something that is not a feed is left alone for this run:
 *     its stories are neither added nor removed, and a block is never worked
 *     around;
 *   - a TMDB failure leaves the story unrecorded, so it is tried again next
 *     run, never recorded as "no match";
 *   - a title Plot treats as adult (adultTitleReason) is never published;
 *   - the unique key on url makes a second run over the same feed a no-op;
 *   - it stops looking titles up after about 80s and carries the rest over;
 *   - one row per run lands in alert_job_runs.
 *
 * Taking a publication off Home: delete its entry from NEWS_SOURCES. The next
 * run deletes its rows.
 *
 * Auth: called by pg_cron via pg_net with the Vault service-role bearer
 * (run_news_refresh, 20261228120000). Also runnable by hand with the same
 * bearer; {"dry_run": true} reports what it would do and writes nothing.
 *
 * Secrets: TMDB_API_KEY.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { serviceKey } from '../_shared/serviceKey.ts';
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts';
import { mapWithConcurrency, TMDB_CONCURRENCY } from '../_shared/peopleFeedJob.ts';
import { tmdbGetWithRetry } from '../_shared/tmdbRetry.ts';
import { reportError } from '../_shared/posthogLog.ts';
import { adultTitleReason, tmdbKeywordNames } from '../_shared/adultTitles.js';
import {
  headlineCandidates, isSourceUrl, NEWS_KEEP_DAYS, NEWS_SOURCES, NEWS_USER_AGENT, parseFeed,
  preferCurrentMatch, selectNewsMatch, skipReason, storedHeadline,
} from '../_shared/newsFeed.js';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const JOB = 'news-refresh';
const FEED_TIMEOUT_MS = 10_000;
// A feed is a few hundred kilobytes. Anything far larger is not one.
const FEED_MAX_BYTES = 3_000_000;
// pg_net times out at 150s (run_news_refresh). No new story is started after
// this, and one already started can take about 30s more if TMDB is stalling
// (retries), so this leaves the writes room to finish.
const LOOKUP_DEADLINE_MS = 80_000;
// The most names tried against TMDB for one headline.
const MAX_CANDIDATES = 3;

type Source = (typeof NEWS_SOURCES)[number];
type Story = { source: Source; headline: string; url: string; publishedAt: string; categories: string[] };

// news_posts is not in database.types.ts until `pnpm run gen:db-types` runs
// against a production that has it (the types are read from production's
// schema). Until then this is the row this function writes.
type NewsPostInsert = {
  source_id: string;
  source_name: string;
  url: string;
  headline: string;
  published_at: string;
  status: 'published' | 'unmatched' | 'skipped';
  skip_reason: string | null;
  tmdb_id: number | null;
  media_type: 'movie' | 'tv' | null;
  media_title: string | null;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string | null;
};
// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** One feed's stories, or why it could not be read. Never throws. */
async function readFeed(source: Source): Promise<{ stories: Story[]; problem: string | null }> {
  try {
    const res = await fetch(source.feed, {
      headers: { 'User-Agent': NEWS_USER_AGENT, 'Accept': 'application/rss+xml, application/xml;q=0.9' },
      // A redirect is how a publication sends automated readers to its paid
      // gate. It is not followed.
      redirect: 'manual',
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) return { stories: [], problem: 'redirected' };
    if (!res.ok) return { stories: [], problem: `http_${res.status}` };
    const xml = await res.text();
    if (xml.length > FEED_MAX_BYTES) return { stories: [], problem: 'too_large' };
    const items = parseFeed(xml);
    if (!items.length) return { stories: [], problem: 'not_a_feed' };
    return {
      problem: null,
      stories: items.map(item => ({ source, ...item, publishedAt: item.publishedAt ?? '' })),
    };
  } catch (err) {
    return { stories: [], problem: err instanceof Error ? err.name : 'error' };
  }
}

const dateOnly = (value: unknown) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
const pathOrNull = (value: unknown) => (typeof value === 'string' && /^\/[\w.-]+$/.test(value) ? value : null);

/**
 * The row for one story. Throws when TMDB could not be asked, so the caller
 * leaves the story for the next run and does not record a false "no match".
 */
async function rowFor(story: Story, tmdbKey: string, now: Date): Promise<NewsPostInsert> {
  const base = {
    source_id: story.source.id,
    source_name: story.source.name,
    url: story.url,
    headline: storedHeadline(story.headline),
    published_at: story.publishedAt,
    tmdb_id: null, media_type: null, media_title: null, poster_path: null, backdrop_path: null, release_date: null,
  };
  const candidates = headlineCandidates(story).slice(0, MAX_CANDIDATES);
  const matchFor = async (candidate: (typeof candidates)[number]) => {
    const found = await tmdbGetWithRetry(`/search/multi?query=${encodeURIComponent(candidate.text)}&include_adult=false&page=1`, tmdbKey);
    return selectNewsMatch(found?.results, candidate, now);
  };
  for (let i = 0; i < candidates.length; i++) {
    let match = await matchFor(candidates[i]);
    // A label stood in for a shortened name: the name as written is next, and
    // is looked up here so it is not looked up twice.
    if (candidates[i].expanded && candidates[i + 1]?.short) {
      match = preferCurrentMatch(match, await matchFor(candidates[i + 1]), now);
      i++;
    }
    if (!match) continue;
    const mediaType = match.media_type as 'movie' | 'tv';
    const details = await tmdbGetWithRetry(`/${mediaType}/${match.id}?append_to_response=keywords`, tmdbKey);
    const adult = adultTitleReason({ type: mediaType, id: match.id, adult: details?.adult === true, keywords: tmdbKeywordNames(details) });
    if (adult) return { ...base, status: 'skipped', skip_reason: 'adult' };
    const title = String(details?.title ?? details?.name ?? '').trim();
    if (!title) continue;
    return {
      ...base,
      status: 'published',
      skip_reason: null,
      tmdb_id: match.id,
      media_type: mediaType,
      media_title: title,
      poster_path: pathOrNull(details?.poster_path),
      backdrop_path: pathOrNull(details?.backdrop_path),
      release_date: dateOnly(details?.release_date ?? details?.first_air_date),
    };
  }
  return { ...base, status: 'unmatched', skip_reason: null };
}

async function knownUrls(db: Db, sourceIds: string[]): Promise<Set<string>> {
  const urls = new Set<string>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('news_posts').select('url')
      .in('source_id', sourceIds).order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(`news_posts read failed: ${error.message}`);
    for (const row of data ?? []) urls.add(row.url as string);
    if ((data ?? []).length < PAGE) return urls;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!hasServiceRoleBearer(req)) return json({ error: 'Unauthorized' }, 401);
  const tmdbKey = Deno.env.get('TMDB_API_KEY');
  if (!tmdbKey) return json({ error: 'TMDB_API_KEY is not set' }, 500);

  let dryRun = false;
  try {
    const body = await req.json();
    dryRun = body?.dry_run === true;
  } catch { /* no body is the normal case: pg_cron posts {} */ }

  const db: Db = createClient(SUPABASE_URL, serviceKey());
  const startedMs = Date.now();
  const now = new Date(startedMs);

  // One row per run, so a failure is visible later and not only in the
  // short-lived pg_net response. Never fatal: monitoring must not be the
  // reason a run does not happen.
  let runId: number | null = null;
  if (!dryRun) {
    const { data, error } = await db.from('alert_job_runs').insert({ job: JOB, started_at: now.toISOString() }).select('id').single();
    if (error) reportError(JOB, 'alert_job_runs insert failed:', error); else runId = data.id;
  }
  const finish = async (status: number, body: Record<string, unknown>) => {
    if (runId !== null) {
      const { error } = await db.from('alert_job_runs')
        .update({ finished_at: new Date().toISOString(), ok: body.ok === true, stats: body })
        .eq('id', runId);
      if (error) reportError(JOB, 'alert_job_runs update failed:', error);
    }
    return json(body, status);
  };

  let stage = 'feeds';
  try {
    const feeds = await Promise.all(NEWS_SOURCES.map(readFeed));
    const problems: Record<string, string> = {};
    feeds.forEach((feed, i) => { if (feed.problem) problems[NEWS_SOURCES[i].id] = feed.problem; });

    stage = 'known';
    const sourceIds = NEWS_SOURCES.map(source => source.id);
    const known = await knownUrls(db, sourceIds);

    // New stories only: on the publication's own site, not already recorded,
    // and one row per link even if a feed lists it twice.
    const fresh: Story[] = [];
    const rows: NewsPostInsert[] = [];
    for (const story of feeds.flatMap(feed => feed.stories)) {
      if (!isSourceUrl(story.source, story.url) || known.has(story.url)) continue;
      known.add(story.url);
      const reason = skipReason({ headline: story.headline, categories: story.categories, publishedAt: story.publishedAt || null }, story.source, now);
      // Old and undated stories are not recorded: there are many, they never
      // become news, and the feed drops them by itself.
      if (reason === 'old' || reason === 'undated') continue;
      if (reason) {
        rows.push({
          source_id: story.source.id, source_name: story.source.name, url: story.url,
          headline: storedHeadline(story.headline), published_at: story.publishedAt,
          status: 'skipped', skip_reason: reason,
          tmdb_id: null, media_type: null, media_title: null, poster_path: null, backdrop_path: null, release_date: null,
        });
      } else {
        fresh.push(story);
      }
    }

    stage = 'match';
    let failed = 0;
    let carried = 0;
    const matched = await mapWithConcurrency(fresh, TMDB_CONCURRENCY, async (story) => {
      if (Date.now() - startedMs > LOOKUP_DEADLINE_MS) { carried++; return null; }
      try {
        return await rowFor(story, tmdbKey, now);
      } catch (err) {
        failed++;
        if (failed === 1) reportError(JOB, 'title lookup failed:', err);
        return null;
      }
    });
    for (const row of matched) if (row) rows.push(row);

    const feedsRead = feeds.filter(feed => !feed.problem).length;
    const stats = {
      // Every feed failing at once is this job's fault or the network's, not five publications'.
      ok: feedsRead > 0,
      dry_run: dryRun,
      feeds_read: feedsRead,
      feed_problems: problems,
      new_stories: rows.length,
      published: rows.filter(row => row.status === 'published').length,
      unmatched: rows.filter(row => row.status === 'unmatched').length,
      skipped: rows.filter(row => row.status === 'skipped').length,
      lookups_failed: failed,
      carried_over: carried,
    };
    if (dryRun) return json({ ...stats, would_publish: rows.filter(row => row.status === 'published').map(row => ({ source: row.source_id, headline: row.headline, title: row.media_title })) });

    stage = 'write';
    let rowsRefused = 0;
    if (rows.length) {
      const write = (batch: NewsPostInsert[]) => db.from('news_posts').upsert(batch, { onConflict: 'url', ignoreDuplicates: true });
      const { error } = await write(rows);
      if (error) {
        // One row the table refuses fails the whole statement. Write them one
        // by one so a single odd story cannot hold back the rest, hour after hour.
        for (const row of rows) if ((await write([row])).error) rowsRefused++;
        reportError(JOB, `news_posts batch write failed (${error.message}); ${rowsRefused} of ${rows.length} rows refused one by one`);
        if (rowsRefused === rows.length) throw new Error('news_posts write failed for every row');
      }
    }

    stage = 'prune';
    const cutoff = new Date(startedMs - NEWS_KEEP_DAYS * 86_400_000).toISOString();
    // Not a plain delete: a story on someone's reading list is kept
    // (prune_news_posts, 20261229200000_news_saves.sql).
    const old = await db.rpc('prune_news_posts', { p_cutoff: cutoff });
    if (old.error) throw new Error(`news_posts prune failed: ${old.error.message}`);
    // A publication taken out of NEWS_SOURCES comes off Home here.
    const gone = await db.from('news_posts').delete().not('source_id', 'in', `(${sourceIds.join(',')})`);
    if (gone.error) throw new Error(`news_posts removal failed: ${gone.error.message}`);

    return await finish(stats.ok ? 200 : 502, { ...stats, rows_refused: rowsRefused });
  } catch (err) {
    reportError(JOB, `failed at ${stage}:`, err);
    return await finish(500, { ok: false, stage });
  }
});
