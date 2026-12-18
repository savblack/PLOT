import { dateToLocalStr } from './date.js';
import { genreIdsFromItem, titleMatchesQuery } from './media.js';
import { ALL_TYPES } from './mediaFilters.js';
import { CALENDAR_VIEW } from './copy/calendarView.js';

export function msUntilNextLocalMidnight(now = new Date()) {
  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 0, 0);
  return Math.max(0, nextMidnight.getTime() - now.getTime());
}

export function buildWatchlistMovieCalendarEvents(item, todayStr) {
  if (item.media_type === 'tv') return [];

  const hasUpcomingRelease = item.release_date && item.release_date >= todayStr;
  const hasUpcomingStreaming = item.streaming_date && item.streaming_date >= todayStr;
  const isSameDayStreamingRelease =
    hasUpcomingRelease &&
    hasUpcomingStreaming &&
    item.release_date === item.streaming_date;

  const events = [];
  // list_items rows carry genre_ids; a title saved from the detail panel may
  // carry `genres` instead. Normalise only that case so the genre filter can
  // read it — everything else keeps the row itself as the event's item.
  const eventItem = (!Array.isArray(item.genre_ids) && Array.isArray(item.genres))
    ? { ...item, genre_ids: genreIdsFromItem(item) }
    : item;

  if (hasUpcomingRelease) {
    const isCinemaWindow = !isSameDayStreamingRelease;
    events.push({
      date: item.release_date,
      type: isSameDayStreamingRelease ? 'streaming' : isCinemaWindow ? 'cinema' : 'streaming',
      label: isSameDayStreamingRelease ? 'Streaming' : isCinemaWindow ? 'Theaters' : 'Streaming',
      item: eventItem,
    });
  }

  if (hasUpcomingStreaming && !isSameDayStreamingRelease) {
    events.push({
      date: item.streaming_date,
      type: 'streaming',
      label: 'Streaming',
      item: eventItem,
    });
  }

  return events;
}

function buildSortedSignature(items) {
  return items.slice().sort().join('||');
}

export function buildWatchlistCalendarSignature(items = []) {
  return buildSortedSignature(items.map(item => [
    item.tmdb_id ?? '',
    item.media_type ?? '',
    item.title ?? item.name ?? '',
    item.poster_path ?? '',
    item.release_date ?? '',
    item.streaming_date ?? '',
  ].join('|')));
}

export function buildWatchingCalendarSignature(items = []) {
  return buildSortedSignature(items.map(item => [
    item.tmdb_id ?? '',
    item.current_season ?? '',
    item.current_episode ?? '',
    item.title ?? '',
    item.poster_path ?? '',
  ].join('|')));
}

export function buildReminderCalendarSignature(items = []) {
  return buildSortedSignature(items.map(item => [
    item.tvmaze_ep_id ?? '',
    item.show_name ?? '',
    item.network_name ?? '',
    item.air_date ?? '',
    item.air_time ?? '',
  ].join('|')));
}

/** `S01E02`-style label for an episode row. */
function episodeLabel(seasonNumber, episodeNumber) {
  return `S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`;
}

/* Dedupe key. Two sources can legitimately surface the same airing (a show can
   be on the watchlist *and* in progress), so identity is the airing itself:
   which title, which day, which kind of event. */
function calendarEventKey(ev) {
  return `${ev.date}-${ev.type}-${ev.item?.tmdb_id ?? ev.item?.id ?? ev.item?.title ?? ev.label}`;
}

/**
 * Build every calendar event for a user, from all three sources.
 *
 * This is the whole derivation: which airings count, how they're labelled,
 * which ones collapse together. Both apps call it and supply only the two
 * fetchers, so the rules can't drift per platform — mobile previously
 * re-derived all of this and disagreed on the upcoming-only filter, the
 * same-day release/streaming collapse, and the cinema-vs-streaming label.
 *
 * Fetchers are injected rather than imported so this is testable without a
 * network or a TMDB key.
 *
 * @param {object} args
 * @param {any[]} [args.watchlist] - saved titles (movies use stored dates; TV is fetched)
 * @param {any[]} [args.watching] - in-progress shows, carrying current_season/current_episode
 * @param {any[]} [args.reminders] - bookmarked EPG episodes (web only; mobile has no EPG)
 * @param {string} args.todayStr - local YYYY-MM-DD; the floor for "upcoming"
 * @param {(tmdbId: number) => Promise<any>} [args.fetchTvDetails]
 * @param {(tmdbId: number, seasonNumber: number) => Promise<any>} [args.fetchSeason]
 * @param {() => boolean} [args.isCancelled] - checked before returning, for unmount
 * @returns {Promise<any[]>} deduped, date-sorted events
 */
export async function buildCalendarEvents({
  watchlist = [],
  watching = [],
  reminders = [],
  todayStr,
  fetchTvDetails,
  fetchSeason,
  isCancelled = () => false,
}) {
  const all = [];

  // ── EPG reminders — already local, no fetch ──────────────────────────────
  for (const rem of reminders) {
    const dateStr = typeof rem.air_date === 'string'
      ? rem.air_date
      : (rem.air_date instanceof Date ? dateToLocalStr(rem.air_date) : null);
    if (!dateStr) continue;
    all.push({
      date:  dateStr,
      type:  'reminder',
      label: rem.air_time ?? 'Reminder',
      item: {
        title:        rem.show_name,
        network_name: rem.network_name,
        air_time:     rem.air_time,
        media_type:   'tv',
        id:           rem.tvmaze_ep_id,
        tmdb_id:      null,
      },
    });
  }

  // ── Watchlist movies — dates already stored, no fetch ─────────────────────
  for (const item of watchlist) {
    all.push(...buildWatchlistMovieCalendarEvents(item, todayStr));
  }

  // ── Watchlist TV — upcoming episodes of the relevant season ──────────────
  const watchlistTv = watchlist.filter(i => i.media_type === 'tv');
  const watchlistEpisodes = await Promise.all(
    watchlistTv.map(async (item) => {
      try {
        const details = await fetchTvDetails?.(item.tmdb_id);
        const seasonNum =
          details?.next_episode_to_air?.season_number ||
          details?.last_episode_to_air?.season_number ||
          details?.number_of_seasons ||
          1;
        const season = await fetchSeason?.(item.tmdb_id, seasonNum);
        if (!season?.episodes) return [];
        const networkName = details?.networks?.[0]?.name ?? null;
        const rowGenres   = genreIdsFromItem(item);
        const genreIds    = rowGenres.length ? rowGenres : genreIdsFromItem(details);
        return season.episodes
          .filter(ep => ep.air_date && ep.air_date >= todayStr)
          .map(ep => ({
            date:  ep.air_date,
            type:  'episode',
            label: episodeLabel(seasonNum, ep.episode_number),
            item: {
              title:        item.title || item.name,
              poster_path:  item.poster_path,
              tmdb_id:      item.tmdb_id,
              media_type:   'tv',
              network_name: networkName,
              genre_ids:    genreIds,
              episode:      ep,
            },
          }));
      } catch {
        return [];
      }
    })
  );
  all.push(...watchlistEpisodes.flat());

  // ── In-progress shows — only episodes at or ahead of where you are ───────
  // watching_progress rows store no network or genres, so the show's details
  // are fetched too (cached by the TMDB layer); a failed details read only
  // costs those two fields, not the episodes.
  const watchingEpisodes = await Promise.all(
    watching.map(async (progress) => {
      try {
        const [season, details] = await Promise.all([
          fetchSeason?.(progress.tmdb_id, progress.current_season),
          Promise.resolve(fetchTvDetails?.(progress.tmdb_id)).catch(() => null),
        ]);
        const networkName = details?.networks?.[0]?.name ?? null;
        const genreIds    = genreIdsFromItem(details);
        const currentSeason = Number(progress.current_season);
        const currentEpisode = Number(progress.current_episode);

        const currentSeasonEpisodes = (season?.episodes ?? [])
          .filter(ep => ep.episode_number >= currentEpisode)
          .map(ep => ({
            seasonNum: currentSeason,
            ep,
            // current_episode is the next one to watch, so everything between
            // it and this airing is already out and still unwatched.
            behind: Math.max(0, ep.episode_number - currentEpisode),
          }));

        // A viewer partway through an older season still wants the show's next
        // airing. Reading only current_season hid it: on 2026-11-13 Abbott
        // Elementary's S06E07 (Dec 2) was missing for anyone still in S05, and
        // the Calendar said "Nothing coming up". So also read the season TMDB
        // says airs next when it's ahead of where the viewer is.
        const nextSeasonNum = Number(details?.next_episode_to_air?.season_number);
        let laterSeasonEpisodes = [];
        if (Number.isFinite(nextSeasonNum) && nextSeasonNum > currentSeason) {
          const later = await Promise.resolve(fetchSeason?.(progress.tmdb_id, nextSeasonNum)).catch(() => null);
          // Unwatched before the later season starts: the rest of this season
          // plus every season in between. Unknown if any count is missing.
          let before = season?.episodes ? currentSeasonEpisodes.length : null;
          for (let s = currentSeason + 1; s < nextSeasonNum && before != null; s += 1) {
            const count = details?.seasons?.find(x => x.season_number === s)?.episode_count;
            before = Number.isFinite(count) ? before + count : null;
          }
          laterSeasonEpisodes = (later?.episodes ?? []).map(ep => ({
            seasonNum: nextSeasonNum,
            ep,
            behind: before == null ? null : before + Math.max(0, ep.episode_number - 1),
          }));
        }

        return [...currentSeasonEpisodes, ...laterSeasonEpisodes]
          .filter(({ ep }) => ep.air_date && ep.air_date >= todayStr)
          .map(({ seasonNum, ep, behind }) => ({
            date:  ep.air_date,
            type:  'episode',
            label: episodeLabel(seasonNum, ep.episode_number),
            behind,
            item: {
              title:        progress.title,
              poster_path:  progress.poster_path,
              tmdb_id:      progress.tmdb_id,
              media_type:   'tv',
              network_name: networkName,
              genre_ids:    genreIds,
              episode:      ep,
            },
          }));
      } catch {
        return [];
      }
    })
  );
  all.push(...watchingEpisodes.flat());

  if (isCancelled()) return [];

  // Dedupe, but let the duplicates fill each other in: the watchlist copy of
  // an airing knows the network, the in-progress copy knows how far behind
  // you are, and the row wants both.
  const byKey = new Map();
  for (const ev of all) {
    const key = calendarEventKey(ev);
    const kept = byKey.get(key);
    if (!kept) { byKey.set(key, ev); continue; }
    // A show that drops several episodes on one day is still one row, but the
    // row must say so. It used to keep the first and silently lose the rest:
    // a batch of S01E09 to E15 read as "S01E09" alone, and the next row a week
    // later appeared to jump to E16. `lastEpisode` is the end of the batch.
    const first = kept.item?.episode;
    const other = ev.item?.episode;
    if (ev.type === 'episode' && first && other
      && first.season_number === other.season_number
      && Number(other.episode_number) > Number(kept.lastEpisode ?? first.episode_number)) {
      kept.lastEpisode = Number(other.episode_number);
      kept.label = `${episodeLabel(first.season_number, first.episode_number)}-E${String(kept.lastEpisode).padStart(2, '0')}`;
    }
    if (kept.behind == null && ev.behind != null) kept.behind = ev.behind;
    if (kept.item && !kept.item.network_name && ev.item?.network_name) {
      kept.item.network_name = ev.item.network_name;
    }
    if (kept.item && !kept.item.genre_ids?.length && ev.item?.genre_ids?.length) {
      kept.item.genre_ids = ev.item.genre_ids;
    }
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/* Which of the three filter types an event answers to. Episodes and EPG
   reminders are TV; a movie's streaming date is a movie; its cinema window is
   cinema, matching the `_cinema` distinction filterByType draws for releases. */
function calendarEventFilterType(ev) {
  if (ev.type === 'cinema') return 'cinema';
  if (ev.type === 'episode' || ev.type === 'reminder') return 'tv';
  return ev.item?.media_type === 'tv' ? 'tv' : 'movie';
}

/**
 * Apply the Calendar's title search, Show (type), and Genre filters to built events. Shares
 * filterByGenre's rule that an item with no genre data is kept rather than
 * dropped — EPG reminders carry no TMDB id, so they have none.
 *
 * @param {any[]} events
 * @param {string[]} typeFilters - subset of ALL_TYPES; empty or full = no filter
 * @param {number[]} genreFilters - empty = no filter
 * @param {string} query - case-insensitive title substring
 */
export function filterCalendarEvents(events, typeFilters = ALL_TYPES, genreFilters = [], query = '') {
  let out = events;
  if (query.trim()) {
    out = out.filter(ev => titleMatchesQuery(ev.item, query));
  }
  if (typeFilters.length && typeFilters.length < ALL_TYPES.length) {
    out = out.filter(ev => typeFilters.includes(calendarEventFilterType(ev)));
  }
  if (genreFilters.length) {
    out = out.filter(ev => {
      const ids = ev.item?.genre_ids;
      return !ids?.length || ids.some(id => genreFilters.includes(id));
    });
  }
  return out;
}

export function getCalendarRelativeLabel(selectedDate, todayStr) {
  if (selectedDate === todayStr) return 'Today';

  const selected = new Date(`${selectedDate}T00:00:00`);
  const today = new Date(`${todayStr}T00:00:00`);
  const diff = Math.round((selected - today) / 86400000);

  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';

  return selected.toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' });
}

/* ── The Calendar stream ──────────────────────────────────────────────────
   Web's "My dates" stream and mobile's Agenda draw the same thing: built
   events from today forward, one entry per day, the days grouped under month
   headings, and three lines of text per row. The grouping and the wording
   live here so the two apps cannot disagree on either; only the drawing is
   per platform. */

/**
 * Built events as one entry per day, from today forward.
 *
 * @template {{ date: string }} E
 * @param {E[]} events - date-sorted, as buildCalendarEvents returns them
 * @param {string} todayStr - local YYYY-MM-DD; earlier dates are dropped
 * @returns {{ ds: string, events: E[] }[]} date-ascending
 */
export function groupCalendarEventsByDay(events, todayStr) {
  const days = new Map();
  for (const ev of events) {
    if (ev.date < todayStr) continue;
    let day = days.get(ev.date);
    if (!day) { day = { ds: ev.date, events: [] }; days.set(ev.date, day); }
    day.events.push(ev);
  }
  return [...days.values()]; // events arrive date-sorted, so this is too
}

/**
 * Group date-ascending days into months, with each month's count for the
 * muted label beside its heading ("6 dates").
 *
 * @template {{ ds: string }} D
 * @param {D[]} days
 * @param {(day: D) => number} countOf - how many things a day contributes to the month count
 * @returns {{ key: string, year: number, month: number, count: number, days: D[] }[]}
 *   `key` is YYYY-MM; `month` is zero-based, as Date takes it
 */
export function groupCalendarDaysByMonth(days, countOf) {
  const byMonth = new Map();
  for (const day of days) {
    const key = day.ds.slice(0, 7);
    let m = byMonth.get(key);
    if (!m) {
      const [y, mo] = key.split('-').map(Number);
      m = { key, year: y, month: mo - 1, count: 0, days: [] };
      byMonth.set(key, m);
    }
    m.count += countOf(day);
    m.days.push(day);
  }
  return [...byMonth.values()];
}

/**
 * Line 2 of a stream row: what this date actually is. Episodes read as their
 * code and name ("S05E03 · Blindsided"); a first episode with no name yet is
 * the season premiere; releases say which kind.
 *
 * @param {{ type?: string, label?: string, item?: any }} ev - a built calendar event
 * @returns {string}
 */
export function describeCalendarEvent(ev) {
  switch (ev.type) {
    case 'episode': {
      const ep   = ev.item?.episode;
      // A same-day batch has no single episode name to show.
      if (ev.lastEpisode) return ev.label;
      const name = ep?.name || (ep?.episode_number === 1 ? CALENDAR_VIEW.seasonPremiere : null);
      return name ? `${ev.label} · ${name}` : ev.label;
    }
    case 'cinema':    return CALENDAR_VIEW.inCinemas;
    case 'streaming': return CALENDAR_VIEW.eventLabel.streaming;
    case 'reminder':  return CALENDAR_VIEW.eventLabel.reminder;
    default:          return ev.label;
  }
}

/**
 * Line 3 of a stream row: network and air time, whichever we know
 * ("ABC · 8:30 pm"). Empty when we know neither.
 *
 * @param {{ item?: any }} ev - a built calendar event
 * @returns {string}
 */
export function calendarEventMeta(ev) {
  return [ev.item?.network_name, ev.item?.air_time].filter(Boolean).join(' · ');
}

/**
 * How many already-aired episodes sit between where the viewer is and this
 * airing: the number in the "1 episode behind" pill. Zero means no pill.
 * Only in-progress shows carry it.
 *
 * @param {{ type?: string, behind?: number }} ev - a built calendar event
 * @returns {number}
 */
export function calendarEventBehind(ev) {
  return ev.type === 'episode' && ev.behind > 0 ? ev.behind : 0;
}
