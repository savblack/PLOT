// Load guards for title pages, added after the 16 Dec 2026 outage: one
// scraper at about 70 new movie pages a minute pushed title-page renders into
// Supabase until the Free (Nano) database stopped answering.
//
// Two guards, both answered by the private Worker plot-title-guard
// (apps/web/workers/title-guard) through the TITLE_GUARD service binding:
//
// - admitVisitor: one visitor (by IP) may cause at most 10 fresh renders a
//   minute in a Cloudflare location. Saved copies are never counted or
//   limited, so a reader moving between pages people already visit is never
//   slowed.
// - takeDbToken: every request title pages make to Supabase asks one shared,
//   site-wide counter first (15 a minute). Spread over many addresses or not,
//   title pages cannot send the database more than that.
//
// Both fail open: without the binding (local tests, a preview before setup)
// or when the guard Worker errors, pages behave exactly as before. A guard
// that broke title pages would be worse than the load it prevents.
//
// To keep calls to the guard (and its Durable Object allowance) low, each
// isolate remembers a refusal: a limited visitor is refused here for
// VISITOR_PAUSE_MS without asking again, and a closed budget stays closed
// here until its minute ends.

export const VISITOR_PAUSE_MS = 10 * 60 * 1000;
const GUARD_ORIGIN = 'https://title-guard.internal';

/** The plot-title-guard service binding, or null when it is not bound. */
export function guardFrom(env) {
  const guard = env && env.TITLE_GUARD;
  return guard && typeof guard.fetch === 'function' ? guard : null;
}

const pausedVisitors = new Map();
let budgetClosedUntil = 0;

const logged = new Map();
// One structured line per event per minute: never an address.
function log(event) {
  const now = Date.now();
  if (now - (logged.get(event) ?? 0) < 60_000) return;
  logged.set(event, now);
  console.warn(JSON.stringify({ fn: 'title-guard', event }));
}

/**
 * Whether this visitor may cause a fresh render now.
 *
 * @param {{ TITLE_GUARD?: Fetcher } | undefined} env
 * @param {Request} request
 * @param {number} [now]
 * @returns {Promise<boolean>}
 */
export async function admitVisitor(env, request, now = Date.now()) {
  const guard = guardFrom(env);
  const ip = request.headers.get('CF-Connecting-IP');
  if (!guard || !ip) return true;
  const pausedUntil = pausedVisitors.get(ip);
  if (pausedUntil !== undefined) {
    if (pausedUntil > now) return false;
    pausedVisitors.delete(ip);
  }
  try {
    const res = await guard.fetch(new Request(`${GUARD_ORIGIN}/visitor`, { method: 'POST', headers: { 'x-plot-client-ip': ip } }));
    if (!res.ok) { log('visitor_unavailable'); return true; }
    const { allowed } = await res.json();
    if (allowed !== false) return true;
  } catch {
    log('visitor_unavailable');
    return true;
  }
  // Bound the map: a flood of distinct addresses must not grow it forever.
  if (pausedVisitors.size >= 1000) pausedVisitors.clear();
  pausedVisitors.set(ip, now + VISITOR_PAUSE_MS);
  log('visitor_limited');
  return false;
}

/**
 * Ask for one database request. True means go ahead.
 *
 * @param {{ TITLE_GUARD?: Fetcher } | undefined} env
 * @param {number} [now]
 * @returns {Promise<boolean>}
 */
export async function takeDbToken(env, now = Date.now()) {
  const guard = guardFrom(env);
  if (!guard) return true;
  if (budgetClosedUntil > now) return false;
  try {
    const res = await guard.fetch(new Request(`${GUARD_ORIGIN}/budget`, { method: 'POST' }));
    if (!res.ok) { log('budget_unavailable'); return true; }
    const { granted, retryAfter } = await res.json();
    if (granted !== false) return true;
    budgetClosedUntil = now + Math.max(1, Number(retryAfter) || 1) * 1000;
  } catch {
    log('budget_unavailable');
    return true;
  }
  log('budget_closed');
  return false;
}

/** Forget remembered refusals. Test-only. */
export function _resetGuardsForTest() {
  pausedVisitors.clear();
  budgetClosedUntil = 0;
}
