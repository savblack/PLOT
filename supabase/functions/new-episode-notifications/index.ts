/**
 * new-episode-notifications — daily sweep that writes a `new_episode`
 * notification for everyone following a show whose latest episode aired on
 * either of the previous two UTC days.
 *
 * Never today: TMDB's air_date is the local (usually US) broadcast date, so an
 * evening network episode dated today has not aired yet at the 12:00 UTC run.
 * Looking only at yesterday and the day before means "is out" is always true,
 * at the cost of a streaming drop arriving the morning after rather than the
 * same day.
 *
 * "Following" means the show is in one of the person's lists (list_items,
 * media_type 'tv') or in watching_progress. Followers are then filtered by
 * _shared/newEpisodeRecipients.ts: skipped if they followed on or after the air
 * date, have already watched the start of the drop, or last marked the show
 * did-not-finish, or turned Episode alerts off for the show (episode_alert_mutes,
 * enforced here, server-side, rather than hidden in the UI), or turned
 * "Episode alerts in Plot" off for every show (notification_preferences.episode_alerts).
 *
 * This is the only job that announces episodes. episode-drop-alerts (every 15
 * minutes, at the exact air time) was removed on 2026-12-18.
 *
 * One TMDB details call per followed show (deduplicated across people), plus a
 * season call only for shows that actually aired, to find where a same-day drop
 * starts. A drop of several episodes is ONE row: episode_number is the first
 * episode of the drop and episode_count covers the rest.
 *
 * Idempotent: rows are upserted against notifications_new_episode_once with
 * ignoreDuplicates, so the two-day look-back lets a missed run heal on the next
 * one without anyone seeing the same episode twice.
 *
 * Push delivery is not wired yet. When it is, it sends for the rows this run
 * inserted (the upsert returns only those), so the in-app row stays the single
 * source of truth and push is a delivery channel on top of it.
 *
 * Auth: called by pg_cron via pg_net with the Vault service-role bearer
 * (run_new_episode_notifications, 20261001090000). Also runnable by hand with
 * the same bearer; POST {"dry_run": true} reports what it would write and
 * writes nothing.
 *
 * Secrets: TMDB_API_KEY.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { Database } from '../_shared/database.types.ts';
import { serviceKey } from '../_shared/serviceKey.ts';
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts';
import {
  airedBlock, airedLookup, previousSeasonBlock, seasonBeganAfter, type AiredBlock, type TmdbEpisode,
} from '../_shared/newEpisodeAired.ts';
import { skipReason, type Follower, type SkipReason } from '../_shared/newEpisodeRecipients.ts';
import { followersByShow, markAlertsOff, markDnf, markMuted } from '../_shared/newEpisodeFollowers.ts';
import { reportError } from '../_shared/posthogLog.ts';
import { tmdbGetWithRetry } from '../_shared/tmdbRetry.ts';

type Db = SupabaseClient<Database>;
type NotificationInsert = Database['public']['Tables']['notifications']['Insert'];

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;

// Cost caps: one run scales with the number of distinct followed shows, not
// with people, but it still needs a ceiling on TMDB calls and execution time.
const MAX_SHOWS_PER_RUN = 4000;
const TMDB_CONCURRENCY = 6;
const INSERT_CHUNK = 500;
// Days before today (UTC) that count as "just aired": yesterday and the day before.
const LOOK_BACK_DAYS = 2;
// Above this share of failed TMDB calls, report ok:false so a bad key or a TMDB
// outage shows up in the cron log instead of as a quiet day.
const MAX_FAILURE_RATE = 0.5;
// No run-level deadline here on purpose: the shows are checked in the same
// order every run and nothing records which were reached, so stopping early
// would skip the same shows every day. Each TMDB request has its own time limit
// (tmdbRetry.ts), which is what stops one stalled connection holding the run.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** UTC calendar date, `days` before `from`, as YYYY-MM-DD. */
function isoDay(from: Date, days = 0): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() - days));
  return d.toISOString().slice(0, 10);
}

type Aired = {
  tmdbId: number;
  title: string | null;
  posterPath: string | null;
  airDate: string;
  season: number;
  firstEpisode: number;
  count: number;
};

// Retries a 429, a 5xx, a network error and a timeout (10s an attempt), then
// throws. A throw is "could not find out": the caller counts a failure, writes
// nothing for the show, and the look-back window lets the next run ask again.
// It is never read as "no new episode".
const tmdbGet = (path: string, key: string): Promise<Record<string, unknown>> => tmdbGetWithRetry(path, key);

/**
 * The show's newest episode dated in [since, until], widened to the start of
 * its same-day drop. null when nothing new aired. The rule, including the show
 * that airs again the next day or opens a new season the day after a finale,
 * is in _shared/newEpisodeAired.ts.
 */
async function latestAired(tmdbId: number, since: string, until: string, key: string): Promise<Aired | null> {
  const show = await tmdbGet(`/tv/${tmdbId}`, key);
  const last = show.last_episode_to_air as TmdbEpisode | null | undefined;
  const lookup = airedLookup(last, since, until);
  if (lookup.kind === 'none' || !last) return null;

  const seasonEpisodes = async (seasonNumber: number) =>
    (await tmdbGet(`/tv/${tmdbId}/season/${seasonNumber}`, key)).episodes as TmdbEpisode[] | undefined;

  let block: AiredBlock | null;
  if (lookup.kind === 'single') {
    block = lookup.block;
  } else if (lookup.kind === 'previous') {
    // A new season opened today: yesterday can only be the season before.
    block = previousSeasonBlock(lookup.seasonNumber, await seasonEpisodes(lookup.seasonNumber), since, until);
  } else {
    // Streaming drops release a whole block on one date, and a nightly show's
    // "last aired" can already be today's episode. The season list answers both.
    const episodes = await seasonEpisodes(lookup.seasonNumber);
    block = airedBlock(last, episodes, since, until);
    if (!block && seasonBeganAfter(last, episodes, until)) {
      const before = lookup.seasonNumber - 1;
      block = previousSeasonBlock(before, await seasonEpisodes(before), since, until);
    }
  }
  if (!block) return null;

  return {
    tmdbId,
    title: typeof show.name === 'string' ? show.name : null,
    posterPath: typeof show.poster_path === 'string' ? show.poster_path : null,
    ...block,
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!hasServiceRoleBearer(req)) return json({ error: 'Forbidden' }, 403);

  const tmdbKey = Deno.env.get('TMDB_API_KEY');
  if (!tmdbKey) return json({ ok: false, error: 'TMDB_API_KEY is not set' }, 500);

  let dryRun = false;
  try {
    const body = await req.json();
    dryRun = body?.dry_run === true;
  } catch { /* no body is the normal case: pg_cron posts {} */ }

  const db = createClient<Database>(SUPABASE_URL, serviceKey());
  const now = new Date();
  const until = isoDay(now, 1);
  const since = isoDay(now, LOOK_BACK_DAYS);

  let byShow: Map<number, Map<string, Follower>>;
  try {
    byShow = await followersByShow(db);
  } catch (err) {
    // Details go to the function log, not the response (no stack traces out).
    reportError('new-episode-notifications', err);
    return json({ ok: false, error: 'Could not read followed shows' }, 500);
  }

  const showIds = [...byShow.keys()].slice(0, MAX_SHOWS_PER_RUN);
  let failures = 0;
  const aired = (await mapWithConcurrency(showIds, TMDB_CONCURRENCY, async (id) => {
    try {
      return await latestAired(id, since, until, tmdbKey);
    } catch (err) {
      failures++;
      reportError('new-episode-notifications', err);
      return null;
    }
  })).filter((a): a is Aired => a !== null);

  try {
    await markDnf(db, byShow, aired.map(a => a.tmdbId));
  } catch (err) {
    reportError('new-episode-notifications', err);
    return json({ ok: false, error: 'Could not read watch history' }, 500);
  }
  try {
    await markMuted(db, byShow, aired.map(a => a.tmdbId));
    await markAlertsOff(db, byShow);
  } catch (err) {
    reportError('new-episode-notifications', err);
    return json({ ok: false, error: 'Could not read episode alert settings' }, 500);
  }

  const skipped: Record<SkipReason, number> = { alerts_off: 0, muted: 0, followed_after: 0, watched: 0, dnf: 0 };
  const rows: NotificationInsert[] = aired.flatMap(show => [...(byShow.get(show.tmdbId)?.values() ?? [])].filter(f => {
    const reason = skipReason(f, { airDate: show.airDate, season: show.season, firstEpisode: show.firstEpisode });
    if (reason) skipped[reason]++;
    return reason === null;
  }).map(f => ({
    user_id: f.userId,
    type: 'new_episode',
    tmdb_id: show.tmdbId,
    media_type: 'tv',
    season_number: show.season,
    episode_number: show.firstEpisode,
    episode_count: show.count,
    media_title: show.title,
    media_poster_path: show.posterPath,
    air_date: show.airDate,
  })));

  let written = 0;
  if (!dryRun) {
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      const { data, error } = await db.from('notifications')
        .upsert(rows.slice(i, i + INSERT_CHUNK), {
          onConflict: 'user_id,type,tmdb_id,season_number,episode_number',
          ignoreDuplicates: true,
        })
        .select('id');
      if (error) {
        reportError('new-episode-notifications', 'notifications write failed:', error);
        return json({ ok: false, error: 'Could not write notifications', written }, 500);
      }
      written += data?.length ?? 0;
    }
  }

  const failureRate = showIds.length ? failures / showIds.length : 0;
  return json({
    ok: failureRate <= MAX_FAILURE_RATE,
    dry_run: dryRun,
    window: { since, until },
    shows_followed: byShow.size,
    shows_checked: showIds.length,
    shows_capped: byShow.size > showIds.length,
    shows_aired: aired.length,
    tmdb_failures: failures,
    skipped,
    rows_candidate: rows.length,
    rows_written: written,
  });
});
