/**
 * Resolves a critic score (Rotten Tomatoes %, via OMDb) for a title by IMDb id,
 * plus OMDb's Awards text (e.g. "Won 4 Oscars. 159 wins & 220 nominations
 * total") from the same record.
 *
 * OMDb's free tier is capped at ~1,000 req/day and RT scores rarely change, so
 * every lookup checks the `critic_scores` cache table first and only calls
 * OMDb on a miss or a stale (30+ day old) row. Best-effort: with no key, no
 * IMDb id, or an OMDb miss, this returns `{ criticScore: null }` rather than
 * an error — the panel simply omits the critic score.
 *
 * Awards ride on the same cached row and the same OMDb call, so they cost no
 * extra quota. Rows cached before the `awards` column existed read as null
 * until their normal TTL expires; this deliberately does not refetch them early.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import { serviceKey } from '../_shared/serviceKey.ts'
import { reportError } from '../_shared/posthogLog.ts'

function allowedOrigin(origin: string | null) {
  if (!origin) return 'https://app.theplot.tv';
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) return origin;
    if (hostname === 'theplot.tv' || hostname.endsWith('.theplot.tv')) return origin;
    if (protocol === 'https:' && hostname.endsWith('.plot-5wr.pages.dev')) return origin;
  } catch { /* use canonical origin */ }
  return 'https://app.theplot.tv';
}

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': allowedOrigin(origin),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

function json(body: unknown, origin: string | null, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
}

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const NEGATIVE_CACHE_TTL_MS = 60 * 60 * 1000; // retry misses after 1 hour
const OMDB_BASE = 'https://www.omdbapi.com/';

// Only the platform-set connection header. x-forwarded-for and x-real-ip are
// caller-controlled on a direct invocation, so a caller could pick its own
// bucket. Null when absent; the caller refuses rather than sharing one bucket.
async function callerBucket(req: Request, salt: string): Promise<string | null> {
  const address = req.headers.get('cf-connecting-ip');
  if (!address) return null;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${salt}:${address}`),
  );
  return `caller:${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, origin, 405);

  const imdbId = new URL(req.url).searchParams.get('imdb_id') || '';
  if (!/^tt\d{7,10}$/.test(imdbId)) return json({ error: 'Invalid imdb_id' }, origin, 400);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRole = serviceKey();
  const admin = createClient(supabaseUrl, serviceRole);

  const { data: cached, error: cacheError } = await admin
    .from('critic_scores')
    .select('critic_score, source, awards, fetched_at')
    .eq('imdb_id', imdbId)
    .maybeSingle();
  // An unreadable cache (an outage, or this code deployed before the `awards`
  // column migration applied) must not turn every panel open into an OMDb
  // call: the write below would fail too, so nothing would ever be cached.
  if (cacheError) {
    reportError('critic-score', '[critic-score] cache read failed; skipping OMDb', cacheError.message);
    return json({ criticScore: null, source: null, awards: null }, origin);
  }

  const cacheTtl = cached?.critic_score == null ? NEGATIVE_CACHE_TTL_MS : CACHE_TTL_MS;
  if (cached && Date.now() - new Date(cached.fetched_at).getTime() < cacheTtl) {
    return json({ criticScore: cached.critic_score, source: cached.source, awards: cached.awards }, origin);
  }

  const key = Deno.env.get('OMDB_API_KEY');
  if (!key) return json({ criticScore: cached?.critic_score ?? null, source: cached?.source ?? null, awards: cached?.awards ?? null }, origin);

  // One database transaction admits both the caller and the global daily
  // budget. It also bounds/prunes caller buckets so address rotation cannot
  // turn the limiter itself into unbounded storage growth.
  const bucket = await callerBucket(req, Deno.env.get('CRITIC_RATE_LIMIT_SALT') || serviceRole);
  if (!bucket) {
    reportError('critic-score', '[critic-score] no cf-connecting-ip header; refusing rather than sharing one rate bucket');
    return json({ error: 'Service unavailable' }, origin, 503);
  }
  const { data: allowed, error: quotaError } = await admin.rpc('admit_critic_score_request', {
    p_caller_bucket: bucket,
  });
  if (quotaError || !allowed) {
    return json({ criticScore: cached?.critic_score ?? null, source: cached?.source ?? null, awards: cached?.awards ?? null, rateLimited: true }, origin);
  }

  let criticScore: number | null = null;
  let source: string | null = null;
  let awards: string | null = null;
  let providerResponded = false;
  try {
    // A stalled OMDb must not hold the title page's request open. A timeout
    // throws into the catch below, so the cached score is kept and nothing is
    // written: it is never stored as "no score".
    const res = await fetch(`${OMDB_BASE}?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(imdbId)}&tomatoes=true`, {
      signal: AbortSignal.timeout(10_000),
    });
    const data = res.ok ? await res.json().catch(() => null) : null;
    // OMDb answers quota and key failures with 200 + Response 'False'. Only a
    // real "no such title" may overwrite the cache; anything else keeps the
    // last good score and awards.
    const providerError = data?.Response === 'False' ? String(data.Error ?? '') : '';
    providerResponded = Boolean(data) && (!providerError || /not found|incorrect imdb id/i.test(providerError));
    if (data && data.Response !== 'False') {
      const rt = data.Ratings?.find((r: { Source: string }) => r.Source === 'Rotten Tomatoes')?.Value;
      const parsed = rt ? parseInt(rt, 10) : NaN;
      if (Number.isFinite(parsed)) {
        criticScore = parsed;
        source = 'Rotten Tomatoes';
      }
      // OMDb uses the literal 'N/A' for "none"; store that as null.
      const awardsText = typeof data.Awards === 'string' ? data.Awards.trim() : '';
      if (awardsText && awardsText !== 'N/A') awards = awardsText.slice(0, 300);
    }
  } catch {
    // Preserve a stale valid score and retry transient provider failures later.
  }

  if (providerResponded) {
    await admin
      .from('critic_scores')
      .upsert({ imdb_id: imdbId, critic_score: criticScore, source, awards, fetched_at: new Date().toISOString() });
  }

  return json({
    criticScore: providerResponded ? criticScore : cached?.critic_score ?? null,
    source: providerResponded ? source : cached?.source ?? null,
    awards: providerResponded ? awards : cached?.awards ?? null,
  }, origin);
});
