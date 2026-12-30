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
//     morning show at midnight Pacific. TMDB cannot tell pre-recorded reality
//     from live by its type, so a Reality show qualifies only when it drops
//     TWO OR MORE episodes on the date (batchService below): a batch is not a
//     broadcast. Checked on 30 Dec 2026: every live show found (Six Kings Slam,
//     Dinner Time Live, Star Search, Pop the Balloon LIVE, Good Morning STARTO,
//     Dancing with the Stars; about 70 episodes) has one episode per day, and
//     16 of 18 recent reality seasons on Netflix and Prime Video came in
//     batches. A single reality episode (a weekly show, a finale, a live
//     reunion) keeps the next-day alert.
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
// HBO Max and Disney+ are the evening cases (the second half of this file):
// their episodes can go out in the US evening of the listed date, after the
// daily run, so a second, small run announces them that night.
//
// Left out on purpose, so they stay next-day until there is evidence:
//   Hulu: Disney's own schedule lists FX shows there at 9 p.m. Pacific, after
//   the evening run. Paramount+, Peacock, Stan and Binge have no release time
//   published by the service itself, or none at all. No rule is built on a guess.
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
/** Released on schedule only when several episodes arrive at once (rule 1). */
const RELEASED_IN_BATCHES = new Set(['reality']);
/** Fewest episodes on one date that count as a batch. */
export const BATCH_MIN_EPISODES = 2;
const GOES_OUT_LIVE = /^(talk|news)$/i;

type ShowRecord = { networks?: unknown; type?: unknown; genres?: unknown } | null | undefined;

/** A show's network names when its TMDB type is one of `kinds` and it is not talk or news; null otherwise. */
function scheduledNetworks(show: ShowRecord, kinds = RELEASED_ON_SCHEDULE): string[] | null {
  const networks = show?.networks;
  if (!Array.isArray(networks) || !networks.length) return null;
  if (typeof show?.type !== 'string' || !kinds.has(show.type.trim().toLowerCase())) return null;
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
  return serviceOf(scheduledNetworks(show));
}

/**
 * The same, for a Reality show: the service applies only to a date on which
 * the show drops BATCH_MIN_EPISODES or more (the caller checks the count).
 */
export function batchService(show: ShowRecord): SameDayService | null {
  return serviceOf(scheduledNetworks(show, RELEASED_IN_BATCHES));
}

function serviceOf(names: string[] | null): SameDayService | null {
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

// ── The evening run: HBO Max and Disney+ ────────────────────────────────────
//
// Two services whose episodes can come out in the US evening of the listed
// date: after the daily run, which is why these used to wait for the next one.
//
//   HBO Max  puts an HBO episode up as it starts on HBO's US East Coast feed,
//            in the US and in Australia alike (HBO Max's own help pages for
//            both countries, read 30 Dec 2026). HBO's scripted evening starts
//            between 8 and 11 p.m. Eastern.
//   Disney+  releases its originals either early on the listed date or at
//            6 p.m. Pacific on it, at the same instant worldwide. Disney's own
//            monthly schedule (press.disneyplus.com, "Next on Disney+") prints
//            a time only on the exceptions: in April, May, September, October
//            and December 2026 every timed Disney+ Original was at 6 p.m.
//            Pacific (Daredevil: Born Again, The Punisher special). TMDB dates
//            those episodes on that US day (checked: all of Daredevil: Born
//            Again season 2), and the Australian press gives the same instant
//            (1 p.m. AEDT the next day).
//
// So the daily run only NOTES which followed shows of these two have an episode
// dated today (episode_evening_due), and a second run that night announces them
// once EVENING_RELEASED has passed. That run asks TMDB about the noted shows only.
//
// An episode is announced by the evening run only when ALL of these hold:
//
//  1. Every network TMDB lists for the show belongs to ONE of the two services.
//     For HBO that is HBO, HBO Max or Max, and more than one is allowed,
//     because TMDB lists the renamed service twice for one show (seen: "Max"
//     beside "HBO Max"). For Disney+ it is Disney+ alone. A network outside
//     the family means the release follows someone else's schedule: BBC One
//     beside HBO; Crave; Hulu beside Disney+ (Percy Jackson), and Hulu's FX
//     shows come out at 9 p.m. Pacific, after this run. The same kinds of show
//     as above only: no talk, news, sport or reality (Disney's schedule has a
//     reality show at 10 p.m. Pacific and live shows at their own times).
//  2. It is past 11:15 p.m. US Eastern (8:15 p.m. Pacific) on the listed date.
//     The start time is not in TMDB, so the rule waits for the latest of them
//     rather than guess per show.
//  3. TMDB's streaming data lists the service itself for the show in the
//     follower's country, and that country is the US or Australia, the two
//     whose release time was checked. (The Gilded Age is on Paramount+ in
//     Australia and Hacks on Stan: those followers keep the next-day alert.)
//     Other countries keep the next-day alert until theirs is checked too.
//
// Not covered: a show whose episodes go up earlier in the day (Disney+'s
// untimed releases, some made for HBO Max) is still announced in the evening.
// Later than it could be, never before it is out.

type EveningService = 'hbo' | 'disney';
const EVENING: Record<EveningService, { network: RegExp; provider: RegExp }> = {
  hbo: { network: /^(hbo|hbo max|max)$/i, provider: /^hbo max$/i },
  // TMDB names the network "Disney+" and the streaming service "Disney Plus".
  disney: { network: /^disney\+$/i, provider: /^disney (plus|\+)$/i },
};
/** Countries whose release time on these services was checked. */
const EVENING_REGIONS = new Set(['US', 'AU']);
const EVENING_ZONE = 'America/New_York';
/** 11:15 p.m., in minutes after midnight. */
const EVENING_RELEASED = 23 * 60 + 15;

function eveningService(show: ShowRecord): EveningService | null {
  const names = scheduledNetworks(show);
  if (!names) return null;
  const key = (Object.keys(EVENING) as EveningService[]).find(k => names.every(name => EVENING[k].network.test(name)));
  return key ?? null;
}

/** True for a show the evening run may announce (rule 1). */
export function eveningShow(show: ShowRecord): boolean {
  return eveningService(show) !== null;
}

/** True once an episode dated `airDate` is out on an evening service (rule 2). */
export function eveningReleasedBy(airDate: string, now: Date): boolean {
  const instant = wallInstant(airDate, EVENING_RELEASED, EVENING_ZONE);
  return !!instant && now.getTime() >= instant.getTime();
}

/**
 * The checked countries where TMDB lists the show's own evening service for it
 * (rule 3). `show` is TMDB's /tv/{id} record with `watch/providers` appended.
 */
export function eveningRegions(show: (NonNullable<ShowRecord> & { 'watch/providers'?: unknown }) | null | undefined): Set<string> {
  const service = eveningService(show);
  if (!service) return new Set();
  return new Set([...regionsListing(show?.['watch/providers'], EVENING[service].provider)].filter(region => EVENING_REGIONS.has(region)));
}
