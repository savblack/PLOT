// The events on a Premium subscriber's live calendar link.
//
// Which dates count, how they are labelled and which collapse together are
// the app's own rules: buildCalendarEvents from packages/core/calendar.js,
// through calendarFeed.generated.js. The feed used to carry a simpler copy and
// showed less than the free in-app calendar: no episodes for a saved show, no
// streaming date for a movie, no next season for a viewer still on an older one.
//
// What is the feed's own is care about a failed lookup. The shared rules treat
// a show TMDB could not answer for as "no episodes", which is right on a
// screen that reloads. A calendar app replaces its whole copy with what this
// returns, so here that would delete the show's episodes. Every failed show is
// counted, and the handler answers 503 when too many failed (feedTooIncomplete).
import { buildCalendarEvents, icsEventCopy } from './calendarFeed.generated.js';
import { feedTooIncomplete, type SeasonResult, type ShowResult } from './calendarSeasons.ts';

export interface CalEvent {
  date: string;
  type: 'episode' | 'cinema' | 'streaming' | 'reminder';
  summary: string;
  description?: string;
  uid: string;
}

export type FeedSources = {
  /** Saved titles. A movie uses its stored dates; a show's episodes are read from TMDB. */
  watchlist: Array<{ tmdb_id: number; media_type: string; title: string | null; release_date: string | null; streaming_date: string | null }>;
  /** Shows in progress. */
  watching: Array<{ tmdb_id: number; title: string | null; current_season: number | null; current_episode: number | null }>;
  /** Bookmarked TV guide airings. */
  reminders: Array<{ tvmaze_ep_id: number | string; show_name: string | null; network_name: string | null; air_date: string; air_time: string | null }>;
};

export type FeedEvents = {
  events: CalEvent[];
  /** How many different shows needed TMDB, and how many of those could not be read. */
  shows: number;
  failed: number;
};

/** Run at most `limit` tasks at once. All at once is what gets a 429 from TMDB. */
function limiter(limit: number) {
  let running = 0;
  const waiting: Array<() => void> = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await task();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
}

type BuiltEvent = {
  date: string;
  type: CalEvent['type'];
  label?: string;
  item?: { tmdb_id?: number | null; id?: number | string | null };
};

// The bundle is plain JS; say what the shared rules take and return.
const buildShared = buildCalendarEvents as unknown as (args: {
  watchlist: unknown[];
  watching: unknown[];
  reminders: unknown[];
  todayStr: string;
  fetchTvDetails: (tmdbId: number) => Promise<unknown>;
  fetchSeason: (tmdbId: number, season: number) => Promise<unknown>;
}) => Promise<BuiltEvent[]>;

function uidFor(ev: BuiltEvent): string {
  // Episode and reminder ids are the ones this feed has always used.
  if (ev.type === 'episode') return `plot-episode-${ev.item?.tmdb_id}-${ev.label}@plot.tv`;
  if (ev.type === 'reminder') return `plot-reminder-${ev.item?.id}-${ev.date}@plot.tv`;
  return `plot-${ev.type}-${ev.item?.tmdb_id}-${ev.date}@plot.tv`;
}

/**
 * @param today  YYYY-MM-DD; nothing before it is on the calendar.
 * @param fetchShow, fetchSeason  TMDB lookups that report a failure as `{ ok: false }`.
 */
export async function buildFeedEvents({ sources, today, fetchShow, fetchSeason, concurrency = 6 }: {
  sources: FeedSources;
  today: string;
  fetchShow: (tmdbId: number) => Promise<ShowResult>;
  fetchSeason: (tmdbId: number, season: number) => Promise<SeasonResult>;
  concurrency?: number;
}): Promise<FeedEvents> {
  const shows = new Set<number>();
  for (const item of sources.watchlist) if (item.media_type === 'tv') shows.add(item.tmdb_id);
  for (const show of sources.watching) shows.add(show.tmdb_id);
  const failed = new Set<number>();
  const tooIncomplete = () => feedTooIncomplete(shows.size, failed.size);
  const run = limiter(concurrency);

  // A lookup that fails marks its show and throws; the shared rules then leave
  // that show out. Once the feed is past the point of answering 503, stop
  // asking TMDB at all.
  async function lookup<R extends { ok: boolean }>(tmdbId: number, ask: () => Promise<R>): Promise<R & { ok: true }> {
    const result = await run(() => (tooIncomplete() ? Promise.resolve({ ok: false } as R) : ask()));
    if (!result.ok) {
      failed.add(tmdbId);
      throw new Error('TMDB could not be read');
    }
    return result as R & { ok: true };
  }

  const built = await buildShared({
    watchlist: sources.watchlist,
    watching: sources.watching,
    reminders: sources.reminders,
    todayStr: today,
    fetchTvDetails: async (tmdbId: number) => (await lookup(tmdbId, () => fetchShow(tmdbId))).show,
    fetchSeason: async (tmdbId: number, season: number) => ({
      episodes: (await lookup(tmdbId, () => fetchSeason(tmdbId, season))).episodes,
    }),
  });

  const events = built.map((ev): CalEvent => {
    const { summary, description } = icsEventCopy(ev);
    return { date: ev.date, type: ev.type, summary, description: description || undefined, uid: uidFor(ev) };
  });
  return { events, shows: shows.size, failed: failed.size };
}
