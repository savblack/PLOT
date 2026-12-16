import { createClient } from 'jsr:@supabase/supabase-js@2';
import { serviceKey } from '../_shared/serviceKey.ts';
import { confirmedPremium } from '../_shared/securityGuards.js';
import { createSeasonFetcher, feedTooIncomplete, mapLimit } from '../_shared/calendarSeasons.ts';

// Season payloads are cached per isolate, and a failed lookup is never cached:
// see _shared/calendarSeasons.ts.
const fetchSeason = createSeasonFetcher();
// A feed is up to 500 shows. All at once is what gets a 429 from TMDB.
const SEASON_CONCURRENCY = 6;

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

interface CalEvent {
  date: string;
  type: 'episode' | 'release' | 'reminder';
  summary: string;
  description?: string;
  uid: string;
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

  // Calendar apps poll this URL with no JWT. is_premium() is the entitlement,
  // the same call media-sync uses for the token owner. Only a confirmed
  // entitlement may expose events through this public token URL.
  // A definite non-Premium result is an empty calendar (200), not a 401:
  // clients keep the subscription and simply stop showing events.
  const { data: premium, error: premiumError } = await db.rpc('is_premium', { p_user: userId });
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
    db
      .from('list_items')
      .select('tmdb_id, media_type, title, release_date')
      .eq('user_id', userId)
      .not('release_date', 'is', null)
      .gte('release_date', today)
      .order('release_date')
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

  const events: CalEvent[] = [];

  // Watchlist releases
  for (const item of watchlistRes.data ?? []) {
    events.push({
      date: item.release_date,
      type: 'release',
      summary: item.title,
      description: item.media_type === 'movie' ? 'Movie release' : 'TV release',
      uid: `plot-release-${item.tmdb_id}-${item.release_date}@plot.tv`,
    });
  }

  // EPG reminders
  for (const rem of remindersRes.data ?? []) {
    const parts: string[] = [];
    if (rem.network_name) parts.push(rem.network_name);
    if (rem.air_time) parts.push(rem.air_time);
    events.push({
      date: rem.air_date,
      type: 'reminder',
      summary: rem.show_name,
      description: parts.length ? parts.join(' · ') : undefined,
      uid: `plot-reminder-${rem.tvmaze_ep_id}-${rem.air_date}@plot.tv`,
    });
  }

  // Watching progress: upcoming episode air dates from TMDB, a few at a time.
  const watching = watchingRes.data ?? [];
  if (watching.length > 0) {
    // No key means no episode can be read at all.
    if (!tmdbKey) {
      console.error('[calendar-feed] TMDB_API_KEY is not configured');
      return unavailable(300);
    }
    let failed = 0;
    await mapLimit(watching, SEASON_CONCURRENCY, async (show) => {
      // Already past the point of answering 503: stop asking TMDB.
      if (feedTooIncomplete(watching.length, failed)) return;
      const season = await fetchSeason(tmdbKey, show.tmdb_id, show.current_season);
      if (!season.ok) {
        failed++;
        return;
      }
      for (const ep of season.episodes) {
        if (ep.episode_number < show.current_episode) continue;
        if (!ep.air_date || ep.air_date < today) continue;
        const label = `S${String(show.current_season).padStart(2, '0')}E${String(ep.episode_number).padStart(2, '0')}`;
        events.push({
          date: ep.air_date,
          type: 'episode',
          summary: `${show.title} ${label}`,
          description: ep.name || undefined,
          uid: `plot-episode-${show.tmdb_id}-${label}@plot.tv`,
        });
      }
    });
    // Serving the feed without those shows would delete their episodes from
    // the subscriber's calendar. See feedTooIncomplete for the threshold.
    if (feedTooIncomplete(watching.length, failed)) {
      console.error(`[calendar-feed] ${failed} of ${watching.length} season lookups failed; answering 503`);
      return unavailable(300);
    }
    if (failed > 0) console.warn(`[calendar-feed] ${failed} of ${watching.length} season lookups failed; serving the rest`);
  }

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
