import { createClient } from 'jsr:@supabase/supabase-js@2';
import { serviceKey } from '../_shared/serviceKey.ts';
import { confirmedPremium } from '../_shared/securityGuards.js';
import { buildFeedEvents, type CalEvent } from '../_shared/calendarFeedEvents.ts';
import { createSeasonFetcher, createShowFetcher, feedTooIncomplete } from '../_shared/calendarSeasons.ts';

// TMDB answers are cached per isolate, and a failed lookup is never cached:
// see _shared/calendarSeasons.ts.
const fetchSeason = createSeasonFetcher();
const fetchShow = createShowFetcher();
// A feed is up to 500 saved titles and 500 shows in progress. All at once is
// what gets a 429 from TMDB.
const TMDB_CONCURRENCY = 6;

// A calendar app that gets an error keeps the copy it already has and asks
// again later. A 401, or a 200 with events missing, makes it drop them.
function unavailable(retryAfterSeconds: number): Response {
  return new Response('Calendar temporarily unavailable', {
    status: 503,
    headers: { 'Retry-After': String(retryAfterSeconds), 'Cache-Control': 'no-store' },
  });
}

// ── ICS helpers ──────────────────────────────────────────────────────────────

function fmtDate(dateStr: string): string {
  return dateStr.replace(/-/g, '');
}

function nextDay(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function esc(str: string): string {
  return (str || '').replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\r\n?|\n/g, '\\n');
}

function fold(line: string): string {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  let i = 75;
  while (i < line.length) {
    parts.push(' ' + line.slice(i, i + 74));
    i += 74;
  }
  return parts.join('\r\n');
}

function generateICS(events: CalEvent[]): string {
  const now = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Plot//Plot Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Plot Calendar',
    'X-WR-CALDESC:Your movies and TV calendar from Plot',
  ];

  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(fold(`UID:${ev.uid}`));
    lines.push(`DTSTAMP:${now}`);
    lines.push(`DTSTART;VALUE=DATE:${fmtDate(ev.date)}`);
    lines.push(`DTEND;VALUE=DATE:${nextDay(ev.date)}`);
    lines.push(fold(`SUMMARY:${esc(ev.summary)}`));
    if (ev.description) lines.push(fold(`DESCRIPTION:${esc(ev.description)}`));
    lines.push('X-APPLE-DEFAULT-ALARM:FALSE');
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:NONE');
    lines.push('TRIGGER;VALUE=DURATION:-PT0S');
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// ── Handler ───────────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  const url = new URL(req.url);
  const token = url.searchParams.get('token');
  if (!token) {
    return new Response('Missing token', { status: 400 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = serviceKey();
  const tmdbKey = Deno.env.get('TMDB_API_KEY');

  const db = createClient(supabaseUrl, serviceRoleKey);

  // Resolve token → user
  // maybeSingle: no row is "unknown token" (data null, no error), so an error
  // here is the database failing, not a bad link. Answering 401 for that made
  // calendar apps drop the subscription over a blip.
  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('id')
    .eq('calendar_token', token)
    .maybeSingle();

  if (profileError) {
    console.error('[calendar-feed] token lookup failed:', profileError.code || 'unknown');
    return unavailable(120);
  }
  if (!profile) {
    return new Response('Invalid token', { status: 401 });
  }

  const userId = profile.id;

  // Calendar apps poll this URL with no JWT. premium_extras_on() is the
  // entitlement: Premium, or the account's 14 days, when every Premium
  // feature is on (20261226100000; @plot/core/freeType.js premiumExtrasOn).
  // Only a confirmed entitlement may expose events through this public token
  // URL. A definite "no" (the 14 days over without Premium, or a lapsed
  // member) is an empty calendar (200), not a 401: clients keep the
  // subscription and simply stop showing events, and Premium brings them back.
  const { data: premium, error: premiumError } = await db.rpc('premium_extras_on', { p_user: userId });
  // Not knowing is not "not Premium": an empty calendar would wipe a paying
  // subscriber's events until the next poll.
  if (premiumError) {
    console.error('[calendar-feed] entitlement check failed:', premiumError.code || 'unknown');
    return unavailable(120);
  }
  if (!confirmedPremium({ data: premium, error: premiumError })) {
    return icsResponse([]);
  }

  const today = new Date().toISOString().slice(0, 10);

  // Fetch all sources in parallel
  const [watchlistRes, watchingRes, remindersRes] = await Promise.all([
    // Every saved show (its episodes are read from TMDB), and any other saved
    // title with a release or streaming date still ahead.
    db
      .from('list_items')
      .select('tmdb_id, media_type, title, release_date, streaming_date')
      .eq('user_id', userId)
      .or(`media_type.eq.tv,release_date.gte.${today},streaming_date.gte.${today}`)
      .order('created_at', { ascending: false })
      .limit(500),
    db
      .from('watching_progress')
      .select('tmdb_id, title, current_season, current_episode')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(500),
    db
      .from('reminders')
      .select('tvmaze_ep_id, show_name, network_name, air_date, air_time')
      .eq('user_id', userId)
      .gte('air_date', today)
      .order('air_date')
      .limit(500),
  ]);

  // A source that could not be read would leave its events out of the feed.
  const sourceError = watchlistRes.error || watchingRes.error || remindersRes.error;
  if (sourceError) {
    console.error('[calendar-feed] source read failed:', sourceError.code || 'unknown');
    return unavailable(120);
  }

  const watchlist = watchlistRes.data ?? [];
  const watching = watchingRes.data ?? [];
  // No key means no episode can be read at all.
  if (!tmdbKey && (watching.length > 0 || watchlist.some((item) => item.media_type === 'tv'))) {
    console.error('[calendar-feed] TMDB_API_KEY is not configured');
    return unavailable(300);
  }

  // The same rules as the in-app calendar: see _shared/calendarFeedEvents.ts.
  const { events, shows, failed } = await buildFeedEvents({
    sources: { watchlist, watching, reminders: remindersRes.data ?? [] },
    today,
    fetchShow: (tmdbId) => fetchShow(tmdbKey!, tmdbId),
    fetchSeason: (tmdbId, season) => fetchSeason(tmdbKey!, tmdbId, season),
    concurrency: TMDB_CONCURRENCY,
  });
  // Serving the feed without those shows would delete their episodes from
  // the subscriber's calendar. See feedTooIncomplete for the threshold.
  if (feedTooIncomplete(shows, failed)) {
    console.error(`[calendar-feed] ${failed} of ${shows} shows could not be read; answering 503`);
    return unavailable(300);
  }
  if (failed > 0) console.warn(`[calendar-feed] ${failed} of ${shows} shows could not be read; serving the rest`);

  events.sort((a, b) => a.date.localeCompare(b.date));

  return icsResponse(events);
});

function icsResponse(events: CalEvent[]): Response {
  return new Response(generateICS(events), {
    headers: {
      'Content-Type': 'text/calendar;charset=utf-8',
      'Content-Disposition': 'inline; filename="plot-calendar.ics"',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  });
}
