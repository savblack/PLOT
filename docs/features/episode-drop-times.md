# Exact episode drop times

> **Removed on 2026-12-18** (Savannah: delete the exact-time parts). In its first
> month the at-the-drop alert told people about an episode 6 times, against 10 to
> 12 a week from the daily job, and production is on Supabase's Free plan. What
> went: the `episode-air-times` and `episode-drop-alerts` functions and their
> scheduled jobs (`20261218110000_remove_exact_episode_time_jobs.sql`),
> `packages/core/dropTimes.js`, and the times on the Calendar and the Episode
> alerts card. What stayed: the daily `new-episode-notifications` alert, the two
> Settings switches, push with its quiet hours, and the `episode_airings` table
> (no longer filled). The `tvmaze_show_links` table was dropped on 2026-12-21. Everything below is the record
> of what was built, kept in case it comes back.

Plot shows when each episode becomes watchable, in the viewer's own time zone, and
alerts people when it actually drops instead of the next morning. Decided with
Savannah on 2026-11-18 and 2026-11-19. This is the record later phases build from.

## Decisions

| # | Decision |
|---|---|
| 1 | Show a time whenever Plot has one (confirmed or estimated). Day only when nothing is known. |
| 2 | The time shown is when it is watchable for the viewer (US). If unknown, the broadcast time converted to their clock, labeled with the network ("on BBC One"). |
| 3 | Alerts fire only on a confirmed time. Estimates appear on screen only. |
| 4 | Estimates read "Fri around 3 AM". Confirmed times read "Fri 3:00 AM". |
| 5 | Times and in-app alerts are free. Phone push at the drop is Premium. |
| 6–7 | No pushes 11 PM to 7 AM in the viewer's time zone; held pushes go at 7 AM. No setting to change it. |
| 8 | Held 7 AM pushes combine into one. Daytime drops push one by one. |
| 9 | Push only for shows the person is caught up on (watched the previous episode), or has switched push on for from the Episode alerts card. Other followed shows get the in-app alert only. |
| 10 | Times appear on existing screens: Calendar and the Episode alerts card. No new Upcoming list yet. (Tonight was dropped on 2026-11-19: it shows no upcoming dates to put a time on.) |
| 11 | Ships as soon as it is built. No quiet trial period. |
| 12 | A PostHog kill switch, plus an automatic brake: if too many confirmed times move in their final hours, or TVmaze stops answering, alerts fall back to the morning path and an incident issue opens. |
| 13 | ~~Estimates from a hand-kept list of service drop times, checked monthly.~~ **Changed 2026-11-19:** no estimates for now. TVmaze listed no time for any of 215 Netflix, 20 Apple TV or 29 Paramount+ episodes over three weeks, so a list could never be checked. Streaming shows show the day until a source for their times exists. This also makes decisions 4 and 17 moot for now. |
| 14 | No web-only Premium extra (no browser notifications, no email per episode). Push arrives with the iPhone app. |
| 15 | Two settings: "Episode alerts in Plot" and "Episode alerts on my phone". |
| 16 | Phone alerts start on, with a one-time in-app note the first time one would send. |
| 17 | Shows with only an estimate keep the next-morning alert. (Savannah closed the review before answering; this was the recommendation.) |

## Sources

- **TVmaze** (free, no key): exact broadcast time and time zone per episode. A blank
  `airtime` means TVmaze knows only the date; its `airstamp` is then a placeholder
  and must not be used as a time. Shows are linked by TheTVDB or IMDb id from TMDB,
  never by title.
- **TMDB**: dates and which services carry a show, not when an episode lands on one.
- **JustWatch partner API** is paid and not used.

What TVmaze knows, checked live on 2026-11-19: US network shows (ABC, NBC) have exact
times. Apple TV shows (Severance, Slow Horses) have dates only. Other streaming
services are mixed. So for many streaming drops the on-screen time will be an
estimate from decision 13, and per decision 17 their alert stays next-morning. If
that turns out to cover most of what people follow, revisit 3 and 17 for the
largest services.

## Phases

1. **Collect** (this change): `tvmaze_show_links`, `episode_airings`, hourly
   `episode-air-times` job. Nothing user-facing.
2. **Display** (`packages/core/dropTimes.js`): exact times on the Calendar and the
   Episode alerts card, web and mobile. A stored airing is matched to TMDB's
   episode only when their dates agree within a day, since TVmaze and TMDB
   numbering can differ. The two settings (decision 15) move to phase 3, where
   phone alerts make them matter.
3. **Alerts**, split in two.
   - **3a** (`episode-drop-alerts`, every 15 minutes at :05/:20/:35/:50): in-app
     `new_episode` rows at the drop for exact times, each confirmed against
     TMDB's episode (same numbers, dated within a day). The daily job is
     unchanged and is the fallback for anything skipped. Brake: the run writes
     nothing and answers 500 (so `cron-health.yml` opens an incident) when the
     time sync has not finished cleanly for 3 hours, or more than 10% of at
     least 10 drops from an hour ago to 6 hours ahead moved in the last day.
     Kill switch: PostHog flag `kill-episode-drop-alerts` (create it and turn it
     on to stop the job; missing or unreachable means run). Settings:
     `notification_preferences.episode_alerts` and `.episode_push`. Push:
     quiet hours 11 PM to 7 AM in `profiles.timezone` (Eastern when unknown) for
     every push type, and episodes waiting in the 7 AM hour go as one summary.
   - **3b** (with the iPhone launch): push only for caught-up shows (decision 9)
     and the per-show phone switch, the one-time note (decision 16), and whether
     phone alerts at the drop are Premium. Push was made free on 2026-10-16
     (`20261016140000_push_alerts_free.sql`), which conflicts with decision 5;
     Savannah to decide.

## Same-day alerts (30 December 2026)

Savannah asked for alerts on the day a streaming episode lands, "correct and reliable for
the US and Australia". This is not the exact-time job above coming back. It is one extra
pass inside the daily `new-episode-notifications` run, and the run moved from 12:00 UTC to
10:00 UTC. The rule and its reasons are in `supabase/functions/_shared/episodeSameDay.ts`.

**What is announced the same day.** An episode dated today when all of these hold:

1. The show has one network on TMDB, and it is Netflix, Apple TV or Prime Video.
2. TMDB types the show Scripted, Miniseries or Documentary, with no Talk or News genre.
3. Midnight US Pacific on that date has passed, plus 45 minutes.
4. TMDB's streaming data lists that service for the show in the follower's country.

Everyone and everything else keeps the next-day alert. The unique key on notifications means
nobody gets one episode twice.

**Why these three services.** Netflix publishes its time (12:00 a.m. Pacific, worldwide).
Apple TV releases the evening before the listed date and Prime Video at midnight Pacific or
the evening before, so both are out by the rule's moment. HBO Max releases in the US evening
of the listed date, after the run, and has its own evening run (below), which Disney+
originals share. Hulu's FX shows come out at 9 p.m. Pacific by Disney's own schedule, after
both runs. Paramount+, Peacock, Stan and Binge have no release time published by the
service. Those stay next-day: no rule is built on a guess.

**Reality shows, as batches only.** TMDB types a live tennis event and a pre-recorded dating
show the same way, so reality was left out. A drop of two or more episodes on one date is
not a broadcast, so a Reality show on the three services now gets the same-day alert on a
date it drops a batch (`batchService`, `BATCH_MIN_EPISODES`). Checked on 30 Dec 2026: six
live shows (Six Kings Slam, Dinner Time Live, Star Search, Pop the Balloon LIVE, Good
Morning STARTO, Dancing with the Stars; about 70 episodes) never have two episodes on one
date, and 16 of 18 recent reality seasons on Netflix and Prime Video came in batches. A
single reality episode (a weekly show, a finale, a live reunion) stays next-day.

**What the live data showed (30 Dec 2026).**

- TMDB moves an episode from `next_episode_to_air` to `last_episode_to_air` hours after its
  date starts, show by show. At 02:47 UTC some episodes dated the 29th were "last" and others
  still "next". The pass reads both, then the season's own dates.
- Of five Netflix shows with an episode that day, one had three networks (a Spanish daily
  soap), one was a live tennis event and one a daily morning show. TMDB types live events
  "Reality", the same as pre-recorded reality, so reality is left out with them.
- Shows with an episode that day across all networks: 119 in the first six pages by
  popularity. Almost none qualify. The pass is narrow by design.

**Sources checked and not used.**

| Source | Finding |
|---|---|
| TVmaze | Rechecked 1 Dec to 6 Jan: an airtime on 0 of 341 Netflix, 0 of 30 Apple TV, 3 of 83 Prime Video, 1 of 32 Disney+, 0 of 28 HBO Max episodes. Still not usable. |
| Trakt | `first_aired` follows TMDB's date; time accuracy for streaming untested (needs a key). Global, not per country. |
| Watchmode | Has `release_at` per region with a precision flag, and per-episode sources. Commercial use from $349 a month; its own spec says date-only values are not notification times. |
| Streaming Availability (Movie of the Night) | Measured 30 Dec 2026, see below. Too slow and too patchy to confirm a release. Not used. |
| JustWatch | Partner contract only. TMDB already carries its per-country, per-show data, which rule 4 uses. |

**Streaming Availability, measured (30 Dec 2026).** Savannah opened a free account
(1,000 requests a month; the key is `STREAMING_AVAILABILITY_API_KEY` in the main checkout's
`.env`, used by nothing in the app). 1,315 "new episode" changes over five days, US and
Australia, matched to TMDB air dates:

- Netflix: first seen 2 hours after midnight Pacific at best, but the median was 26 hours
  (US) and 41 hours (Australia), and a tenth were over 80 hours late. A weekly Netflix
  original (The Great Indian Kapil Show) was seen 65 hours after its date.
- Apple TV: no subscription episode at all in five days, in either country, though TMDB
  dates two Apple originals in that window. Only store purchases appear.
- Stan: nothing in 30 days. HBO Max, Disney+, Paramount+, Binge: a handful of fresh
  episodes each, one to three days late.
- It did see live events promptly (WWE Raw 53 minutes after its start), and it saw the live
  tennis event 18 hours after midnight Pacific, which supports leaving live shows out.
- Polling two countries daily would also outrun the free quota.

So it cannot confirm a release in time, cannot let a show "earn" same-day alerts, and is
not wired. Holiday week, one sample: worth one re-measure in a normal week before ruling
it out for good.

**Known gap.** A release later than the service's usual time: an evening event premiere (the
last season of Stranger Things came out at 5 p.m. Pacific) on a scripted show. No source
found gives that ahead of time. A confirmation feed would close it; none is wired.

**Why 10:00 UTC and not earlier.** The ordinary pass says yesterday's episodes are out. The
12:35 a.m. network slot ends on the US Pacific feed at about 09:37 UTC in winter, so 09:00
would announce a late-night episode mid-broadcast. 10:00 UTC is 8 or 9 p.m. in eastern
Australia.

**Left as accepted.** If TMDB's season list changes overnight (comes back empty, or with
different dates), the next day's ordinary pass can key a multi-episode drop on a different
first episode, and a follower who already had the same-day alert gets a second one. The
reviewer rated it low; nothing guards it.

**Disney+ joins the evening run.** Disney publishes a monthly schedule
(press.disneyplus.com, "Next on Disney+") that prints a time only on the exceptions. In
April, May, September, October and December 2026 every timed Disney+ Original was at 6 p.m.
Pacific (Daredevil: Born Again, The Punisher special); the rest have no time and are out
earlier in the day. TMDB dates the 6 p.m. episodes on that US day (all of Daredevil: Born
Again season 2 checked), and the Australian press gives the same instant, 1 p.m. AEDT the
next day. So a show whose only TMDB network is Disney+ is announced by the evening run, two
and a quarter hours after the latest listed time. A show with Hulu beside Disney+ (Percy
Jackson) is not, and neither is anything typed Reality or Talk: the same schedule has a
reality show at 10 p.m. Pacific and live shows at their own times. Not done: the morning
alert for Disney+'s untimed releases. Their usual hour is not printed anywhere official, and
a 6 p.m. show cannot be told from them without reading that schedule every month.

**The evening run, for HBO Max (30 Dec 2026).** HBO Max puts an HBO episode up as it starts
on HBO's US East Coast feed, in the US and in Australia (the service's own help pages for
both). That is the US evening, so those followers used to hear at the next daily run: the
following evening in Australia. Now the daily run notes the followed HBO shows with an
episode dated today in the table `episode_evening_due`, and a second call at 04:30 UTC
(`{"pass": "evening"}`, cron job `new-episode-evening`) asks TMDB about those shows only and
announces them. Rules, in `_shared/episodeSameDay.ts`:

- Every network TMDB lists for the show is HBO, HBO Max or Max (TMDB lists the renamed
  service twice on one show). The same kinds of show as the morning rule: no talk, news,
  sport or reality.
- It is past 11:15 p.m. US Eastern on the listed date. The start time is not in TMDB, so the
  rule waits for the latest scripted start rather than guess per show.
- The follower is in the US or Australia and TMDB lists HBO Max itself for the show there.
  Seen live: The Gilded Age is on Paramount+ in Australia and Hacks on Stan, so those
  followers keep the next-day alert. Other countries keep it too until their release time
  is read from the service.

04:30 UTC is 3:30 p.m. in Sydney in summer (2:30 p.m. in winter). The phone alert goes at
05:25 UTC: 9:25 p.m. Pacific and 10:25 p.m. Mountain in the US winter. Eastern and Central
phones are in quiet hours by then and get it at 7 a.m.; the alert is in the app that night.
If the list is not written, or the evening run fails, the daily run announces the episode as
before. The evening run costs two TMDB calls per noted show and reads only those shows'
followers. On a night with nothing noted the job does not call the function at all, which
also means it can never reach a deployed function that predates the evening run.

Accepted: an HBO episode that starts after 11:15 p.m. Eastern would be announced before it
starts. TMDB has no start time to check; none was found on HBO's scripted schedule.

**Switches.** `{"dry_run": true}` reports what the run would write, with the same-day titles
by name. The `EPISODE_SAME_DAY` function secret set to `off` stops the same-day pass and the evening run
without a deploy. `{"pass": "evening", "dry_run": true}` is the evening run's practice mode.
