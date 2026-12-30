/**
 * new-episode-notifications — daily sweep that writes a `new_episode`
 * notification for everyone following a show whose latest episode aired on
 * either of the previous two UTC days.
 *
 * Never today for most shows: TMDB's air_date is the local (usually US)
 * broadcast date, so an evening network episode dated today has not aired yet
 * when this runs. Looking only at yesterday and the day before means "is out"
 * is always true.
 *
 * The exception is the same-day pass (30 Dec 2026, _shared/episodeSameDay.ts):
 * an episode of a scripted or documentary show dated today on Netflix, Apple TV
 * or Prime Video is announced
 * today, to followers in a country where TMDB lists that service for the show,
 * once the service's release moment (midnight US Pacific) has passed. Everyone
 * else gets it from the ordinary pass tomorrow; the unique key means nobody
 * gets it twice. Set the EPISODE_SAME_DAY secret to "off" to stop the pass
 * without a deploy.
 *
 * Runs at 10:00 UTC (was 12:00 until 30 Dec 2026): two hours after a midnight
 * Pacific release in winter, three in summer, which is the evening in Australia
 * and before the morning in the US. Yesterday's US broadcasts, the 12:35 a.m.
 * slot on the Pacific feed included, have finished by then.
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
 * Push is a delivery channel on top of the in-app row (send-push, hourly), so
 * the row stays the single source of truth.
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
import {
  regionsCarrying, releasedBy, sameDayBlock, sameDayService, seasonAiringOn,
} from '../_shared/episodeSameDay.ts';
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
// profiles.id values per read when looking up followers' countries.
const REGION_CHUNK = 200;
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

/** An episode dated today that is already out, and the countries it is out in. */
type SameDay = Aired & { regions: Set<string> };

type Checked = { aired: Aired | null; sameDay: SameDay | null };

/**
 * `aired`: the show's newest episode dated in [since, until], widened to the
 * start of its same-day drop; null when nothing new aired. The rule, including
 * the show that airs again the next day or opens a new season the day after a
 * finale, is in _shared/newEpisodeAired.ts.
 *
 * `sameDay`: an episode dated `today` on a service whose release moment has
 * passed (_shared/episodeSameDay.ts); null for every other show. The two are
 * separate on purpose: `aired` is for every follower, `sameDay` only for those
 * in a country the service carries the show in.
 */
async function checkShow(
  tmdbId: number, since: string, until: string, today: string, now: Date, sameDayOn: boolean, key: string,
): Promise<Checked> {
  // The streaming data rides on the same call: no extra request per show.
  const show = await tmdbGet(`/tv/${tmdbId}${sameDayOn ? '?append_to_response=watch/providers' : ''}`, key);
  const last = show.last_episode_to_air as TmdbEpisode | null | undefined;
  const next = show.next_episode_to_air as TmdbEpisode | null | undefined;

  // A season is asked for at most once, whichever pass wants it.
  const seasons = new Map<number, Promise<TmdbEpisode[] | undefined>>();
  const seasonEpisodes = (seasonNumber: number) => {
    if (!seasons.has(seasonNumber)) {
      seasons.set(seasonNumber, tmdbGet(`/tv/${tmdbId}/season/${seasonNumber}`, key)
        .then(season => season.episodes as TmdbEpisode[] | undefined));
    }
    return seasons.get(seasonNumber)!;
  };
  const named = {
    tmdbId,
    title: typeof show.name === 'string' ? show.name : null,
    posterPath: typeof show.poster_path === 'string' ? show.poster_path : null,
  };

  let sameDay: SameDay | null = null;
  const service = sameDayOn ? sameDayService(show) : null;
  if (service && releasedBy(today, now)) {
    const season = seasonAiringOn(last, next, today);
    const regions = season === null ? new Set<string>() : regionsCarrying(show['watch/providers'], service);
    if (season !== null && regions.size) {
      // On its own: a season list that will not load costs the same-day alert
      // (it is tomorrow's "yesterday"), never the ordinary one below, which
      // often needs no season list at all. The failed read is not reused.
      try {
        const block = sameDayBlock(season, await seasonEpisodes(season), today);
        if (block) sameDay = { ...named, ...block, regions };
      } catch (err) {
        seasons.delete(season);
        reportError('new-episode-notifications', err);
      }
    }
  }

  const aired = await latestAired(last, since, until, seasonEpisodes);
  return { aired: aired ? { ...named, ...aired } : null, sameDay };
}

async function latestAired(
  last: TmdbEpisode | null | undefined, since: string, until: string,
  seasonEpisodes: (seasonNumber: number) => Promise<TmdbEpisode[] | undefined>,
): Promise<AiredBlock | null> {
  const lookup = airedLookup(last, since, until);
  if (lookup.kind === 'none' || !last) return null;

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
  return block;
}

/** Each person's country (profiles.region, upper-cased). Someone with none is left out. */
async function regionsOf(db: Db, userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < userIds.length; i += REGION_CHUNK) {
    const { data, error } = await db.from('profiles').select('id, region').in('id', userIds.slice(i, i + REGION_CHUNK));
    if (error) throw new Error(`profiles read failed: ${error.message}`);
    for (const row of data ?? []) if (row.region) out.set(row.id, row.region.toUpperCase());
  }
  return out;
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
  const today = isoDay(now);
  const sameDayOn = Deno.env.get('EPISODE_SAME_DAY') !== 'off';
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
  const checked = await mapWithConcurrency(showIds, TMDB_CONCURRENCY, async (id): Promise<Checked> => {
    try {
      return await checkShow(id, since, until, today, now, sameDayOn, tmdbKey);
    } catch (err) {
      failures++;
      reportError('new-episode-notifications', err);
      return { aired: null, sameDay: null };
    }
  });
  const ordinary = checked.map(c => c.aired).filter((a): a is Aired => a !== null);
  const sameDay = checked.map(c => c.sameDay).filter((a): a is SameDay => a !== null);
  // Everything announced this run, for the reads that mark who to skip.
  const aired = [...ordinary, ...sameDay];

  // Who is where, for the same-day pass only. A failed read drops that pass
  // for this run and nothing else: those episodes are tomorrow's "yesterday".
  let regionOf = new Map<string, string>();
  let sameDayShows = sameDay;
  if (sameDay.length) {
    try {
      const ids = new Set<string>();
      for (const show of sameDay) for (const f of byShow.get(show.tmdbId)?.values() ?? []) ids.add(f.userId);
      regionOf = await regionsOf(db, [...ids]);
    } catch (err) {
      reportError('new-episode-notifications', err);
      sameDayShows = [];
    }
  }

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
  // Same-day followers outside the service's countries: not skipped, only later.
  let waitingForTomorrow = 0;
  const rowsFor = (show: Aired, regions?: Set<string>): NotificationInsert[] => [...(byShow.get(show.tmdbId)?.values() ?? [])].filter(f => {
    if (regions) {
      const region = regionOf.get(f.userId);
      if (!region || !regions.has(region)) { waitingForTomorrow++; return false; }
    }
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
  }));
  const ordinaryRows = ordinary.flatMap(show => rowsFor(show));
  const sameDayRows = sameDayShows.flatMap(show => rowsFor(show, show.regions));
  const rows = [...ordinaryRows, ...sameDayRows];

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
    shows_aired: ordinary.length,
    same_day: {
      on: sameDayOn,
      today,
      shows: sameDayShows.length,
      rows_candidate: sameDayRows.length,
      waiting_for_tomorrow: waitingForTomorrow,
      // Names only in a dry run, to check the pass against what is really out.
      ...(dryRun ? { titles: sameDayShows.map(s => `${s.title} S${s.season}E${s.firstEpisode}${s.count > 1 ? `+${s.count - 1}` : ''} [${[...s.regions].filter(r => r === 'US' || r === 'AU').join(',')}]`) } : {}),
    },
    tmdb_failures: failures,
    skipped,
    rows_candidate: rows.length,
    rows_written: written,
  });
});
