// Same-day episode alerts for streaming services whose release time is known
// (Savannah, 30 Dec 2026: "correct and reliable for the US and Australia").
// Pure, so the rule is unit-tested (episodeSameDay.test.ts) and the Edge
// Function only fetches.
//
// The daily run announces yesterday and the day before for everyone, because
// TMDB gives a date and no time. This module names the narrow case where an
// episode dated TODAY is certainly out, so those followers hear the same day.
// Everything it does not vouch for keeps the next-day alert: the worst case is
// what Plot did before, never an alert for something that cannot be watched yet.
//
// An episode dated today is announced today only when ALL of these hold:
//
//  1. The show has ONE network on TMDB and it is one of SERVICES. A second
//     network (La 1 beside Netflix, NBC beside Peacock) means the episode
//     follows a broadcast somewhere, and its streaming time is not the rule's.
//     The show must also be one TMDB types as Scripted, Miniseries or
//     Documentary, with no Talk or News genre. Live events, sport and daily
//     talk shows go out when they happen, not at the service's usual time, and
//     TMDB types those Reality, Talk Show or News. On 30 Dec 2026 a live run of
//     this rule would otherwise have announced a tennis event and a daily
//     morning show at midnight Pacific. Pre-recorded reality is lost with them:
//     TMDB cannot tell it from live.
//  2. The service's release moment for that date has passed, with a margin.
//     All three release at or before 12:00 a.m. US Pacific on the listed date,
//     at the same instant worldwide:
//       Netflix      12:00 a.m. Pacific, global (Netflix's own help page:
//                    help.netflix.com/en-au/node/118959).
//       Apple TV     9 p.m. Eastern the evening BEFORE the listed date (press,
//                    several seasons). Always earlier than the rule.
//       Prime Video  12:00 a.m. Pacific (press, including Australian release
//                    times); some titles moved to 6 p.m. Pacific the evening
//                    before. Earlier, never later.
//  3. TMDB's streaming data (JustWatch) lists that service for the show in the
//     follower's own country. A show the service does not carry there stays
//     next-day for that person.
//
// Left out on purpose, so they stay next-day until there is evidence:
//   HBO Max and Disney+ release in the US evening of the listed date, which is
//   after this run. They are already "yesterday" at the next run, and the run
//   time (09:00 UTC) puts that in the Australian evening.
//   Paramount+, Hulu, Peacock, Stan and Binge have no release time published by
//   the service itself, or none at all.
//
// Known gap, not solvable from any source found (docs/features/episode-drop-times.md,
// "Same-day alerts"): a one-off release later than the service's usual time,
// such as an evening event premiere or a live show. TVmaze lists no time for
// these services; Trakt's times follow TMDB's date; the per-country
// availability feeds are paid or unmeasured.

import type { AiredBlock, TmdbEpisode } from './newEpisodeAired.ts';

export type SameDayService = 'netflix' | 'apple' | 'prime';

// Matched by name, not by TMDB id: the names come from the response being
// read, and Apple TV+ was renamed Apple TV in 2025, so both are accepted.
const SERVICES: Record<SameDayService, { network: RegExp; provider: RegExp }> = {
  netflix: { network: /^netflix$/i, provider: /^netflix\b/i },
  apple: { network: /^apple tv\+?$/i, provider: /^apple tv\+?$/i },
  prime: { network: /^(amazon )?prime video$/i, provider: /^amazon prime video\b/i },
};

/** Where every SERVICES release is measured from. */
const RELEASE_ZONE = 'America/Los_Angeles';
/** After the release moment before the run trusts it: catalogs take a while to show a new episode. */
export const RELEASE_MARGIN_MINUTES = 45;

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const RELEASED_ON_SCHEDULE = new Set(['scripted', 'miniseries', 'documentary']);
const GOES_OUT_LIVE = /^(talk|news)$/i;

/**
 * The service whose release rule applies to a show (TMDB's /tv/{id} record),
 * or null. Only a show with exactly one network, of a kind that is released
 * on the service's schedule rather than live, qualifies (rule 1 above).
 */
export function sameDayService(show: { networks?: unknown; type?: unknown; genres?: unknown } | null | undefined): SameDayService | null {
  const networks = show?.networks;
  if (!Array.isArray(networks) || networks.length !== 1) return null;
  if (typeof show?.type !== 'string' || !RELEASED_ON_SCHEDULE.has(show.type.trim().toLowerCase())) return null;
  const genres = Array.isArray(show.genres) ? show.genres : [];
  if (genres.some(g => typeof (g as { name?: unknown } | null)?.name === 'string' && GOES_OUT_LIVE.test((g as { name: string }).name.trim()))) return null;
  const name = (networks[0] as { name?: unknown } | null)?.name;
  if (typeof name !== 'string') return null;
  const key = (Object.keys(SERVICES) as SameDayService[]).find(k => SERVICES[k].network.test(name.trim()));
  return key ?? null;
}

/** Minutes `zone` is ahead of UTC at `at` (negative for the Americas). */
function offsetMinutes(at: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/**
 * 12:00 a.m. US Pacific on a YYYY-MM-DD date, as a UTC instant. Daylight time
 * is read from the zone, not assumed: 08:00 UTC in winter, 07:00 in summer.
 */
export function releaseInstant(airDate: string): Date | null {
  if (!isDay(airDate)) return null;
  const [y, m, d] = airDate.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d);
  // Two passes: the offset at the first guess can differ from the offset at
  // the answer on the two days a year the clocks change.
  let instant = wall - offsetMinutes(new Date(wall), RELEASE_ZONE) * 60000;
  instant = wall - offsetMinutes(new Date(instant), RELEASE_ZONE) * 60000;
  return new Date(instant);
}

/** True once an episode dated `airDate` is out on a SERVICES service (rule 2). */
export function releasedBy(airDate: string, now: Date): boolean {
  const instant = releaseInstant(airDate);
  return !!instant && now.getTime() >= instant.getTime() + RELEASE_MARGIN_MINUTES * 60000;
}

/**
 * The countries where TMDB's streaming data lists the service for this show
 * (rule 3). `providers` is the show's `watch/providers` block. Upper-case
 * ISO codes, as TMDB keys them.
 */
export function regionsCarrying(providers: unknown, service: SameDayService): Set<string> {
  const results = (providers as { results?: Record<string, { flatrate?: Array<{ provider_name?: unknown }> }> } | null)?.results;
  const out = new Set<string>();
  if (!results || typeof results !== 'object') return out;
  for (const [region, entry] of Object.entries(results)) {
    const carried = (entry?.flatrate ?? []).some(p =>
      typeof p?.provider_name === 'string' && SERVICES[service].provider.test(p.provider_name.trim()));
    if (carried) out.add(region.toUpperCase());
  }
  return out;
}

/**
 * The season holding an episode dated `today`, read from TMDB's last and next
 * episode. Both are checked because TMDB moves an episode from "next" to
 * "last" some hours after its date begins, show by show (seen 30 Dec 2026:
 * at 02:47 UTC some episodes dated the 29th were "last" and others still
 * "next"). null when neither is dated today.
 */
export function seasonAiringOn(
  last: TmdbEpisode | null | undefined, next: TmdbEpisode | null | undefined, today: string,
): number | null {
  for (const ep of [next, last]) {
    if (ep && ep.air_date === today && typeof ep.season_number === 'number') return ep.season_number;
  }
  return null;
}

/**
 * The episodes of one season dated exactly `today`, as one block: a drop of
 * several episodes is one alert. null when the list has none.
 */
export function sameDayBlock(
  season: number, episodes: TmdbEpisode[] | null | undefined, today: string,
): AiredBlock | null {
  const numbers = (episodes ?? [])
    .filter(ep => ep.air_date === today && typeof ep.episode_number === 'number')
    .map(ep => ep.episode_number as number);
  if (!numbers.length) return null;
  const firstEpisode = Math.min(...numbers);
  return { airDate: today, season, firstEpisode, count: Math.max(...numbers) - firstEpisode + 1 };
}
