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
// HBO Max is the evening case (the second half of this file): its episodes go
// out in the US evening of the listed date, after the daily run, so a second,
// small run announces them that night.
//
// Left out on purpose, so they stay next-day until there is evidence:
//   Disney+ publishes no usual release time. Paramount+, Hulu, Peacock, Stan
//   and Binge have no release time published by the service itself, or none at
//   all. No rule is built on a guess.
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

type ShowRecord = { networks?: unknown; type?: unknown; genres?: unknown } | null | undefined;

/** A show's network names when it is a kind released on a schedule rather than live; null otherwise. */
function scheduledNetworks(show: ShowRecord): string[] | null {
  const networks = show?.networks;
  if (!Array.isArray(networks) || !networks.length) return null;
  if (typeof show?.type !== 'string' || !RELEASED_ON_SCHEDULE.has(show.type.trim().toLowerCase())) return null;
  const genres = Array.isArray(show.genres) ? show.genres : [];
  if (genres.some(g => typeof (g as { name?: unknown } | null)?.name === 'string' && GOES_OUT_LIVE.test((g as { name: string }).name.trim()))) return null;
  const names = networks.map(n => (n as { name?: unknown } | null)?.name);
  if (!names.every((n): n is string => typeof n === 'string')) return null;
  return names.map(n => n.trim());
}

/**
 * The service whose release rule applies to a show (TMDB's /tv/{id} record),
 * or null. Only a show with exactly one network, of a kind that is released
 * on the service's schedule rather than live, qualifies (rule 1 above).
 */
export function sameDayService(show: ShowRecord): SameDayService | null {
  const names = scheduledNetworks(show);
  if (!names || names.length !== 1) return null;
  const key = (Object.keys(SERVICES) as SameDayService[]).find(k => SERVICES[k].network.test(names[0]));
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
  return wallInstant(airDate, 0, RELEASE_ZONE);
}

/** `minutes` after 12:00 a.m. on a YYYY-MM-DD date in `zone`, as a UTC instant. */
function wallInstant(airDate: string, minutes: number, zone: string): Date | null {
  if (!isDay(airDate)) return null;
  const [y, m, d] = airDate.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d) + minutes * 60000;
  // Two passes: the offset at the first guess can differ from the offset at
  // the answer on the two days a year the clocks change.
  let instant = wall - offsetMinutes(new Date(wall), zone) * 60000;
  instant = wall - offsetMinutes(new Date(instant), zone) * 60000;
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
  return regionsListing(providers, SERVICES[service].provider);
}

function regionsListing(providers: unknown, provider: RegExp): Set<string> {
  const results = (providers as { results?: Record<string, { flatrate?: Array<{ provider_name?: unknown }> }> } | null)?.results;
  const out = new Set<string>();
  if (!results || typeof results !== 'object') return out;
  for (const [region, entry] of Object.entries(results)) {
    const carried = (entry?.flatrate ?? []).some(p =>
      typeof p?.provider_name === 'string' && provider.test(p.provider_name.trim()));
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

// ── The evening run: HBO Max ────────────────────────────────────────────────
//
// HBO Max puts an HBO episode up as it starts on HBO's US East Coast feed, on
// the listed date, in the US and in Australia alike (HBO Max's own help pages
// for both countries, read 30 Dec 2026). That is the US evening: after the
// daily run, and the reason these episodes used to wait for the next one.
//
// So the daily run only NOTES which followed HBO shows have an episode dated
// today (episode_evening_due), and a second run that night announces them once
// EVENING_RELEASED has passed. That run asks TMDB about the noted shows only.
//
// An episode is announced by the evening run only when ALL of these hold:
//
//  1. Every network TMDB lists for the show is HBO's own (HBO, HBO Max, Max).
//     More than one is allowed here, unlike above, because TMDB lists the
//     renamed service twice for one show (seen: "Max" beside "HBO Max"). A
//     network outside the family (BBC One beside HBO, Crave) means the release
//     follows someone else's schedule. The same kinds of show as above only:
//     no talk, news, sport or reality.
//  2. It is past 11:15 p.m. US Eastern on the listed date. HBO's scripted
//     evening starts between 8 and 11 p.m. Eastern; the time is not in TMDB,
//     so the rule waits for the latest of them rather than guess per show.
//  3. TMDB's streaming data lists HBO Max itself for the show in the follower's
//     country, and that country is one where the service's own page was read:
//     the US and Australia. (The Gilded Age is on Paramount+ in Australia and
//     Hacks on Stan: those followers keep the next-day alert.) Other countries
//     keep the next-day alert until their release time is checked too.
//
// Not covered: a show whose episodes go up earlier in the day (some made for
// HBO Max do, at midnight Pacific) is still announced in the evening. Later
// than it could be, never before it is out.

const EVENING_NETWORK = /^(hbo|hbo max|max)$/i;
const EVENING_PROVIDER = /^hbo max$/i;
/** Countries whose HBO Max release time was read from the service's own page. */
const EVENING_REGIONS = new Set(['US', 'AU']);
const EVENING_ZONE = 'America/New_York';
/** 11:15 p.m., in minutes after midnight. */
const EVENING_RELEASED = 23 * 60 + 15;

/** True for a show the evening run may announce (rule 1). */
export function eveningShow(show: ShowRecord): boolean {
  const names = scheduledNetworks(show);
  return !!names && names.every(name => EVENING_NETWORK.test(name));
}

/** True once an HBO episode dated `airDate` is on HBO Max (rule 2). */
export function eveningReleasedBy(airDate: string, now: Date): boolean {
  const instant = wallInstant(airDate, EVENING_RELEASED, EVENING_ZONE);
  return !!instant && now.getTime() >= instant.getTime();
}

/** The checked countries where TMDB lists HBO Max for this show (rule 3). */
export function eveningRegions(providers: unknown): Set<string> {
  return new Set([...regionsListing(providers, EVENING_PROVIDER)].filter(region => EVENING_REGIONS.has(region)));
}
