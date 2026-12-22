/**
 * Automatic database restart: when the database (REST) check has found the
 * production database not answering for DB_RESTART_AFTER_MINUTES, restart
 * the Supabase project through the Management API, then send the urgent
 * email saying so.
 *
 * WHY: production is on Supabase's free plan, a server with about 400 MB of
 * memory. It swaps constantly, uses up its daily Disk IO budget, and then
 * stops answering (18, 19 and 20 Dec 2026; measured on 20 Dec, see
 * docs/ops/monitoring.md). A restart clears it within minutes, but on
 * 20 Dec nobody noticed for five hours. This turns that into about 20 minutes.
 * It does not stop the hangs; only a bigger server does.
 *
 * Deliberately narrow, because a restart drops every connection:
 *   - Only the `rest` check triggers it, and only when the database did not
 *     answer at all (a timeout, a refused connection, or a 5xx from the API
 *     in front of it). A 401 or 404 means a key or a table changed, which a
 *     restart cannot fix.
 *   - Only after it has failed on every run for DB_RESTART_AFTER_MINUTES, so
 *     a short wobble (19 Dec cleared by itself) is left alone.
 *   - Only when Supabase itself reports the project ACTIVE_HEALTHY: never in
 *     the middle of a restart, a pause, a restore or an upgrade.
 *   - At most once every DB_RESTART_COOLDOWN_MINUTES and DB_RESTART_MAX_PER_DAY
 *     times a day; after that it is left for a person.
 *   - Off unless DB_RESTART = "on", and inert without SUPABASE_ACCESS_TOKEN.
 *
 * The token is a Supabase personal access token. Prefer a scoped one (PLOT
 * Production only, with the permission to restart it); a classic token can
 * do anything on the account. It costs no database load: the trigger reuses
 * the five-minute check's result, and the only extra requests go to
 * api.supabase.com, not to the database.
 */
export const SUPABASE_API = 'https://api.supabase.com/v1';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Which required settings are missing, so a half setup reports itself. */
export function restartMissing(env) {
  const missing = ['SUPABASE_ACCESS_TOKEN'].filter((k) => !env[k]);
  if (!projectRef(env)) missing.push('SUPABASE_URL');
  return missing;
}

/** The project ref from SUPABASE_URL (https://<ref>.supabase.co). Exported for tests. */
export function projectRef(env) {
  try {
    const host = new URL(env.SUPABASE_URL || '').hostname;
    const m = host.match(/^([a-z0-9]{20})\.supabase\.co$/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/**
 * Whether a broken `rest` reason means the database did not answer, as
 * opposed to answering wrongly. Matches the reasons classify.rest and
 * guarded() in index.js produce. Exported for tests.
 * @param {string} reason
 */
export function notAnswering(reason) {
  const text = String(reason || '');
  if (/^request failed:/.test(text)) return true;
  const status = Number(text.match(/database did not answer \(HTTP (\d{3})\)/)?.[1]);
  return status >= 500 && status <= 599;
}

/**
 * Pure decision, run every five minutes. Exported for tests.
 *
 * @param {{ rest: { state: string, reason: string } | null | undefined, state: any, now: number,
 *   afterMinutes: number, cooldownMinutes: number, maxPerDay: number }} input
 * @returns {{ action: 'restart'|'wait'|'none', reason: string, state: any }}
 *   `state` is what to store, whatever the action.
 */
export function chooseRestart({ rest, state, now, afterMinutes, cooldownMinutes, maxPerDay }) {
  const history = (state?.history ?? []).filter((at) => now - at < DAY);
  const kept = { history, last: state?.last ?? null, failedAt: state?.failedAt ?? null };
  if (!rest || rest.state !== 'broken' || !notAnswering(rest.reason)) {
    const why = !rest ? 'the database check did not run' : rest.state === 'broken' ? 'the database answered, wrongly' : 'the database answers';
    return { action: 'none', reason: why, state: { ...kept, failingSince: null } };
  }
  const failingSince = state?.failingSince ?? now;
  const next = { ...kept, failingSince };
  const failingFor = now - failingSince;
  if (failingFor < afterMinutes * MINUTE) {
    return { action: 'wait', reason: `not answering for ${Math.round(failingFor / MINUTE)} of ${afterMinutes} minutes`, state: next };
  }
  if (kept.last && now - kept.last < cooldownMinutes * MINUTE) {
    return { action: 'none', reason: `restarted ${Math.round((now - kept.last) / MINUTE)} minutes ago; waiting ${cooldownMinutes} between restarts`, state: next };
  }
  if (history.length >= maxPerDay) {
    return { action: 'none', reason: `already restarted ${history.length} times in 24 hours; leaving it for a person`, state: next };
  }
  return { action: 'restart', reason: `not answering for ${Math.round(failingFor / MINUTE)} minutes`, state: next };
}

async function api(env, path, init = {}, http = fetch) {
  const res = await http(`${SUPABASE_API}/projects/${projectRef(env)}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'plot-uptime-watch' },
    signal: AbortSignal.timeout(20_000),
  });
  let json = null;
  try { json = await res.json(); } catch { /* the restart answers with no body */ }
  if (!res.ok) {
    throw new Error(`Supabase ${init.method || 'GET'} ${path || '/'}: HTTP ${res.status}${json?.message ? ` (${json.message})` : ''}`);
  }
  return json;
}

/**
 * Look, decide, and restart if the decision says so. Never throws: a failed
 * attempt is reported as `{ action: 'failed' }`. It keeps the failing window,
 * so the next run tries again, and `notify` is true only for the first
 * failure in a cooldown, so a restart that keeps failing sends one email,
 * not one every five minutes.
 *
 * @returns {Promise<{ action: 'restart'|'wait'|'none'|'failed'|'off', reason: string, state?: any, notify?: boolean }>}
 */
export async function maybeRestart(env, { rest, now, state, http = fetch }) {
  if (env.DB_RESTART !== 'on') return { action: 'off', reason: 'DB_RESTART is not "on"' };
  const missing = restartMissing(env);
  if (missing.length) return { action: 'off', reason: `not configured: ${missing.join(', ')} unset` };

  const decision = chooseRestart({
    rest,
    state,
    now,
    afterMinutes: Number(env.DB_RESTART_AFTER_MINUTES ?? 15),
    cooldownMinutes: Number(env.DB_RESTART_COOLDOWN_MINUTES ?? 120),
    maxPerDay: Number(env.DB_RESTART_MAX_PER_DAY ?? 3),
  });
  if (decision.action !== 'restart') return decision;

  const cooldown = Number(env.DB_RESTART_COOLDOWN_MINUTES ?? 120) * MINUTE;
  const failed = (reason) => {
    const notify = !(state?.failedAt && now - state.failedAt < cooldown);
    return { action: 'failed', reason, notify, state: { ...decision.state, failedAt: notify ? now : state.failedAt } };
  };
  try {
    const project = await api(env, '', {}, http);
    if (project?.status !== 'ACTIVE_HEALTHY') {
      return { action: 'none', reason: `Supabase reports the project as ${project?.status || 'unknown'}, so it was not restarted`, state: decision.state };
    }
  } catch (err) {
    return failed(`could not read the project: ${err?.message || err}`);
  }
  try {
    await api(env, '/restart', { method: 'POST' }, http);
  } catch (err) {
    return failed(`restart refused: ${err?.message || err}`);
  }
  return {
    action: 'restart',
    reason: decision.reason,
    // A fresh window after a restart: it gets the full wait again before the
    // next one, on top of the cooldown.
    state: { history: [...decision.state.history, now], last: now, failingSince: now, failedAt: null },
  };
}

/**
 * The urgent email for a restart, or for one that failed, as the plain-text
 * parts urgentEmail() takes. Exported for tests (plain English, no em dashes).
 */
export function restartEmail(result, { reason, maxPerDay = 3 }) {
  if (result.action === 'restart') {
    return {
      headline: 'the database stopped answering, so it was restarted',
      happened: `The live database had not answered for ${result.reason.replace(/^not answering for /, '')}.`,
      users: 'Yes, while it was down: signing in, saving and lists were failing. It usually answers again within a few minutes of a restart.',
      automatic: `The watcher restarted the database. It does this at most every two hours and ${maxPerDay} times a day, then leaves it for a person.`,
      todo: 'Nothing if the "Plot is working again" email follows. If it has not arrived within 30 minutes, ask an agent to look and forward them this email.',
      detail: `${reason || ''}. PLOT Production in Supabase. This is the free plan's small server running out of memory and Disk IO budget. A restart clears it for a while; it does not stop it happening again.`,
    };
  }
  return {
    headline: 'the database is down and could not be restarted automatically',
    happened: 'The live database is not answering.',
    users: 'Yes. Signing in, saving and lists are failing on the web app and the iPhone app.',
    automatic: 'The watcher tried to restart the database, and could not.',
    todo: 'Restart it by hand: Supabase dashboard, PLOT Production, Project Settings, General, "Restart project". Or ask an agent to do it now and forward them this email.',
    detail: `${reason || ''}. ${result.reason || 'unknown error'}.`,
  };
}
