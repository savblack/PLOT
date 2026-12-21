/**
 * Start the auto-merge workflow every 15 minutes.
 *
 * WHY: `.github/workflows/auto-merge.yml` is scheduled every 15 minutes, but
 * GitHub's scheduler starts it about five times a day (16 to 18 Dec 2026: eight
 * runs in 54 hours, where the schedule asks for 216). A fix that had passed
 * every check then waited hours to merge. Cloudflare's cron fires on time.
 *
 * No extra cron trigger: the 5-minute uptime firing calls this, and only the
 * firings on a quarter hour dispatch. The workflow's concurrency group keeps
 * two runs from overlapping, so a start from GitHub's own schedule landing
 * beside one of these is harmless. It reads and writes GitHub only, never the
 * database.
 *
 * Uses the same GITHUB_DISPATCH_TOKEN as the database checks (dbChecks.js).
 * A failed dispatch is logged and nothing more: this runs 96 times a day, so
 * an email per failure would bury the inbox, GitHub's own schedule is still
 * there as the slow fallback, and the weekly batch start (weeklyBatch.js)
 * already emails when the shared token stops working.
 */
import { dispatchToken } from './dbChecks.js';

/** True on the firings at :00, :15, :30 and :45. Exported for tests. */
export function isAutoMergeMinute(now) {
  return new Date(now).getUTCMinutes() % 15 === 0;
}

/**
 * Dispatch the workflow if this firing is on a quarter hour.
 * @param {object} env
 * @param {{ now?: number, http?: typeof fetch }} [opts] `now` is the firing's scheduled time, in ms
 * @returns {Promise<{ started: boolean, skipped?: string, status?: number, reason?: string }>}
 */
export async function startAutoMerge(env, { now = Date.now(), http = fetch } = {}) {
  if (!env.AUTO_MERGE_WORKFLOW) return { started: false, skipped: 'AUTO_MERGE_WORKFLOW unset' };
  if (!isAutoMergeMinute(now)) return { started: false, skipped: 'not a quarter hour' };
  if (!dispatchToken(env) || !env.GITHUB_REPO) {
    return { started: false, reason: 'GITHUB_DISPATCH_TOKEN or GITHUB_REPO unset' };
  }
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${encodeURIComponent(env.AUTO_MERGE_WORKFLOW)}/dispatches`;
  try {
    const res = await http(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${dispatchToken(env)}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'plot-uptime-watch',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (res.status === 204) return { started: true, status: 204 };
    return { started: false, status: res.status, reason: `GitHub would not start it (${res.status})` };
  } catch (err) {
    return { started: false, reason: `GitHub could not be reached (${err?.message || err})` };
  }
}
