// What is coming out on one day, for the Home calendar's "Add a release" card on
// the empty days. The web dialog and (later) the iPhone sheet read it the same
// way: popular titles first, movies and shows mixed, only ones with a poster.
import { useEffect, useRef, useState } from 'react';
import { tmdb, excludeKidsContent } from './tmdb.js';
import { EVENTS } from './analyticsEvents.js';
import { FAILED_LOADS, reportLoadFailure } from './actionFailures.js';

/**
 * @typedef {{ id: number, media_type: 'movie' | 'tv', title: string, poster_path: string, popularity: number }} DayRelease
 */

/**
 * Shape TMDB's two discover answers into one list: movies and shows together,
 * most popular first, titles with a poster only, kids' titles left out when the
 * viewer hides them.
 *
 * @param {Array<any>} movies
 * @param {Array<any>} shows
 * @param {{ hideKids?: boolean, limit?: number }} [options]
 * @returns {DayRelease[]}
 */
export function releasesOnDateFrom(movies, shows, { hideKids = false, limit = 12 } = {}) {
  const tag = (list, mediaType) => excludeKidsContent(list ?? [], hideKids)
    .filter(item => item?.id && item.poster_path)
    .map(item => ({
      id: item.id,
      media_type: mediaType,
      title: item.title || item.name || '',
      poster_path: item.poster_path,
      popularity: Number(item.popularity) || 0,
    }));
  return [...tag(movies, 'movie'), ...tag(shows, 'tv')]
    .filter(item => item.title)
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, limit);
}

/**
 * @param {string | null} date YYYY-MM-DD, or null to load nothing
 * @param {{ hideKids?: boolean, track?: (event: string, props?: Record<string, unknown>) => void }} [options]
 *   `track` is the app's analytics function: the list loading counts as the day
 *   being opened (`home_calendar_day_opened`), a failed load as `load_failed`.
 * @returns {{ items: DayRelease[], loading: boolean, failed: boolean, retry: () => void }}
 */
export function useReleasesOnDate(date, { hideKids = false, track } = {}) {
  const trackRef = useRef(track);
  useEffect(() => { trackRef.current = track; });
  const [state, setState] = useState(/** @type {{ date: string | null, items: DayRelease[], failed: boolean }} */ ({ date: null, items: [], failed: false }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!date) return undefined;
    let alive = true;
    tmdb.getReleasesOnDate(date)
      .then(({ movies, shows }) => {
        if (!alive) return;
        const items = releasesOnDateFrom(movies, shows, { hideKids });
        setState({ date, items, failed: false });
        trackRef.current?.(EVENTS.HOME_CALENDAR_DAY_OPENED, { result_count: items.length });
      })
      .catch((error) => {
        if (!alive) return;
        setState({ date, items: [], failed: true });
        reportLoadFailure(FAILED_LOADS.CALENDAR_DAY, error);
      });
    return () => { alive = false; };
  }, [date, hideKids, attempt]);

  const loading = !!date && state.date !== date;
  return { items: loading ? [] : state.items, loading, failed: !loading && state.failed, retry: () => { setState(s => ({ ...s, date: null })); setAttempt(n => n + 1); } };
}
