// Which episode of a show the daily new-episode-notifications run announces.
// Pure, so the rule is unit-tested (newEpisodeAired.test.ts) and the Edge
// Function only fetches.
//
// TMDB's last_episode_to_air is the newest episode it counts as aired, and it
// can already be dated today at the 12:00 UTC run. The run only announces the
// previous two days, so for a show that airs on back-to-back days (a nightly
// show, a two-night premiere) the newest episode is too new and yesterday's is
// no longer the "last". Reading only last_episode_to_air skipped yesterday's
// episode for good. Until 2026-12-18 the 15-minute episode-drop-alerts job
// covered some of these; it is gone, so this run has to find them itself.

export type TmdbEpisode = { air_date?: string | null; season_number?: number; episode_number?: number };

export type AiredBlock = { airDate: string; season: number; firstEpisode: number; count: number };

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * What the run needs to know about TMDB's last episode before it can decide.
 *   'none'    nothing aired in the window, and nothing later hides an episode
 *   'season'  the season's episode list is needed (seasonNumber says which)
 *   'single'  the last episode is in the window and is episode 1: no list needed
 *   'previous' the last episode opens a new season today, so the window can only
 *             hold the season before it (a finale one night, a premiere the next)
 */
export function airedLookup(last: TmdbEpisode | null | undefined, since: string, until: string):
  { kind: 'none' } | { kind: 'single'; block: AiredBlock } | { kind: 'season'; seasonNumber: number }
  | { kind: 'previous'; seasonNumber: number } {
  const airDate = last?.air_date;
  const season = last?.season_number;
  const number = last?.episode_number;
  if (!last || !isDay(airDate) || airDate < since) return { kind: 'none' };
  if (typeof season !== 'number' || typeof number !== 'number') return { kind: 'none' };
  if (airDate <= until && number <= 1) {
    return { kind: 'single', block: { airDate, season, firstEpisode: number, count: 1 } };
  }
  // In the window with earlier episodes (a same-day drop to widen), or dated
  // after the window with earlier episodes that may fall inside it.
  if (number <= 1) return season > 1 ? { kind: 'previous', seasonNumber: season - 1 } : { kind: 'none' };
  return { kind: 'season', seasonNumber: season };
}

/**
 * The newest block of same-day episodes dated inside [since, until], from the
 * season's episode list. Episodes after TMDB's last aired one are ignored
 * (they are scheduled, not out). null when the season has nothing in the window.
 *
 * A drop of several episodes on one date is one block: firstEpisode is where it
 * starts and count covers the rest.
 */
export function airedBlock(
  last: TmdbEpisode, episodes: TmdbEpisode[] | null | undefined, since: string, until: string,
): AiredBlock | null {
  const season = last.season_number;
  const lastNumber = last.episode_number;
  if (typeof season !== 'number' || typeof lastNumber !== 'number') return null;
  const lastDate = last.air_date;
  const inWindow = (episodes ?? []).filter((ep): ep is { air_date: string; episode_number: number } =>
    isDay(ep.air_date) && typeof ep.episode_number === 'number'
    && ep.episode_number <= lastNumber && ep.air_date >= since && ep.air_date <= until);
  if (!inWindow.length) {
    // The list did not load or does not carry the episode: fall back to what
    // TMDB's show record says, as before.
    return isDay(lastDate) && lastDate <= until && lastDate >= since
      ? { airDate: lastDate, season, firstEpisode: lastNumber, count: 1 }
      : null;
  }
  const airDate = inWindow.reduce((max, ep) => (ep.air_date > max ? ep.air_date : max), inWindow[0].air_date);
  const sameDay = inWindow.filter(ep => ep.air_date === airDate).map(ep => ep.episode_number);
  const firstEpisode = Math.min(...sameDay);
  return { airDate, season, firstEpisode, count: Math.max(...sameDay) - firstEpisode + 1 };
}

/**
 * True when the season TMDB's last episode belongs to began after the window:
 * its last episode is dated after `until` and so is everything before it in the
 * season (a premiere of several episodes today). Only then can the window hold
 * an episode from the season before, and only then is that list worth fetching.
 */
export function seasonBeganAfter(
  last: TmdbEpisode, episodes: TmdbEpisode[] | null | undefined, until: string,
): boolean {
  const season = last.season_number;
  const lastNumber = last.episode_number;
  if (typeof season !== 'number' || season <= 1 || typeof lastNumber !== 'number') return false;
  if (!isDay(last.air_date) || last.air_date <= until) return false;
  const dated = (episodes ?? []).filter(ep =>
    isDay(ep.air_date) && typeof ep.episode_number === 'number' && ep.episode_number <= lastNumber);
  return dated.length > 0 && dated.every(ep => (ep.air_date as string) > until);
}

/**
 * The newest block dated inside [since, until] from the season before the one
 * TMDB's last episode opened. Every episode of that season has aired, so none
 * is left out. null when it has nothing in the window, or its list did not load.
 */
export function previousSeasonBlock(
  seasonNumber: number, episodes: TmdbEpisode[] | null | undefined, since: string, until: string,
): AiredBlock | null {
  const numbers = (episodes ?? [])
    .map(ep => ep.episode_number).filter((n): n is number => typeof n === 'number');
  if (!numbers.length) return null;
  const finale = { season_number: seasonNumber, episode_number: Math.max(...numbers), air_date: null };
  return airedBlock(finale, episodes, since, until);
}
