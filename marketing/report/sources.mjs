// Where the weekly report gets its numbers. Read-only, every one of them.
//
// Each loader either returns data or throws. weekly-report.mjs wraps every
// call in soft(), so a loader that throws costs its own section one line and
// the email still sends. A loader whose key is missing throws NotConnected
// naming what is missing in a few words (the email shows it on one line as
// "Not connected yet. Needs ..."; the how-to is in docs/ops/gtm-automations.md).
//
// Cost, once a week: one production database read (the week's
// marketing_posts), one Supabase Management API call (database size, which
// asks Postgres for a single number), and API calls to Stripe, PostHog,
// Buffer, GitHub and Linear, none of which touch the database. There is no
// scheduled database job behind any of this.
//
// The shaping functions (summarizeStripe, bucketSentPosts, estimateMinutes,
// ...) are exported and pure so tests/weekly-report.test.mjs can run them on
// fixtures.
import { readFileSync, existsSync } from 'node:fs';
import { entryUrl, chartUrl } from '../lib/feed.mjs';
import { sqlFilters } from '../newsletter/people-on-plot.mjs';

export class NotConnected extends Error {
  constructor(needs) {
    super(needs);
    this.needs = needs;
  }
}

/** Run one loader. Never throws. */
export const soft = async (fn) => {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    if (err instanceof NotConnected) return { ok: false, notConnected: true, needs: err.needs };
    return { ok: false, error: String(err?.message || err).replace(/\s+/g, ' ').slice(0, 140) };
  }
};

const TIMEOUT_MS = 25_000;

const getJson = async (url, init = {}, label = 'request') => {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* not JSON: reported by status below */ }
  // Only the status goes in the message. A response body can echo a token.
  if (!res.ok) {
    const err = new Error(`${label} answered ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
};

const inWindow = (value, from, to) => {
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(t) && t >= from.getTime() && t < to.getTime();
};

// ── Stripe ──────────────────────────────────────────────────────────────────

const STRIPE = 'https://api.stripe.com/v1';
const LIVE_SUBSCRIPTION = new Set(['active', 'trialing', 'past_due']);
const NEVER_STARTED = new Set(['incomplete', 'incomplete_expired']);

/**
 * @param {{ subscriptions: object[], invoices: object[] }} raw Stripe objects
 * @param {{ start: Date, end: Date, prevStart: Date }} window
 */
export const summarizeStripe = ({ subscriptions, invoices }, window) => {
  const sec = (s) => new Date(Number(s) * 1000);
  const week = (from, to) => {
    const revenue = {};
    for (const invoice of invoices) {
      const paidAt = invoice.status_transitions?.paid_at || invoice.created;
      if (invoice.status !== 'paid' || !inWindow(sec(paidAt), from, to)) continue;
      revenue[invoice.currency] = (revenue[invoice.currency] || 0) + Number(invoice.amount_paid || 0);
    }
    return {
      newSubscribers: subscriptions.filter((s) => !NEVER_STARTED.has(s.status) && inWindow(sec(s.created), from, to)).length,
      // canceled_at is when the person asked to cancel, including a
      // cancellation that only takes effect at the end of the paid period.
      cancellations: subscriptions.filter((s) => s.canceled_at && inWindow(sec(s.canceled_at), from, to)).length,
      revenue,
    };
  };
  return {
    current: week(window.start, window.end),
    previous: week(window.prevStart, window.start),
    active: subscriptions.filter((s) => LIVE_SUBSCRIPTION.has(s.status)).length,
  };
};

const stripeList = async (key, path, params, maxPages = 10) => {
  const out = [];
  let after = null;
  for (let page = 0; page < maxPages; page += 1) {
    const query = new URLSearchParams({ ...params, limit: '100', ...(after ? { starting_after: after } : {}) });
    const body = await getJson(`${STRIPE}/${path}?${query}`, { headers: { Authorization: `Bearer ${key}` } }, 'Stripe');
    out.push(...(body?.data || []));
    if (!body?.has_more || !body.data?.length) break;
    after = body.data.at(-1).id;
  }
  return out;
};

export const loadStripe = async (env, window) => {
  const key = env.STRIPE_REPORT_KEY;
  if (!key) {
    // A restricted key with Read on Subscriptions and Invoices, nothing else.
    throw new NotConnected('the GitHub secret STRIPE_REPORT_KEY (a read-only Stripe key)');
  }
  const since = String(Math.floor(window.prevStart.getTime() / 1000));
  const [subscriptions, invoices] = await Promise.all([
    stripeList(key, 'subscriptions', { status: 'all' }),
    stripeList(key, 'invoices', { status: 'paid', 'created[gte]': since }),
  ]);
  return summarizeStripe({ subscriptions, invoices }, window);
};

// ── PostHog ─────────────────────────────────────────────────────────────────

const POSTHOG = 'https://us.posthog.com/api/projects/471234/query/';

// "Any in-app action" (Tier 1) from docs/analytics/README.md. It leaves out
// $pageview and $autocapture on purpose, so a bot cannot count as a person.
// The tier lives in PostHog as an Action; this list is its copy for a query
// and has to follow that page when the tier changes.
export const ACTIVE_EVENTS = [
  'watchlist_saved', 'marked_watched', 'rating_set', 'review_written', 'list_item_added',
  'custom_list_created', 'collection_saved_as_list', 'watching_started', 'season_watched',
  'series_completed', 'episode_watched', 'import_completed',
  'title_viewed', 'search_performed', 'discover_tab_changed', 'watch_link_clicked',
  'tonight_picks_drawn', 'tonight_pick_opened', 'collection_viewed', 'user_followed',
  'watchlist_removed', 'history_entry_removed', 'episode_unwatched', 'season_unwatched',
  'action_undone', 'title_shared', 'list_shared', 'profile_shared',
];

const stamp = (date) => date.toISOString().slice(0, 19).replace('T', ' ');
const DAY_MS = 86_400_000;

/** The one query behind the People section. Exported so a test can read it. */
export const peopleSql = (window) => {
  const at = (date) => `toDateTime('${stamp(date)}', 'UTC')`;
  const cur = `timestamp >= ${at(window.start)} AND timestamp < ${at(window.end)}`;
  const prev = `timestamp >= ${at(window.prevStart)} AND timestamp < ${at(window.start)}`;
  // Someone reaches day 15 fourteen days after signing up.
  const day15 = `timestamp >= ${at(new Date(window.start.getTime() - 14 * DAY_MS))} AND timestamp < ${at(new Date(window.end.getTime() - 14 * DAY_MS))}`;
  const active = ACTIVE_EVENTS.map((e) => `'${e}'`).join(', ');
  return `
SELECT
  uniqIf(person_id, event = 'user_signed_up' AND ${cur}) AS signups,
  uniqIf(person_id, event = 'user_signed_up' AND ${prev}) AS signups_prev,
  uniqIf(person_id, event IN (${active}) AND ${cur}) AS active,
  uniqIf(person_id, event IN (${active}) AND ${prev}) AS active_prev,
  uniqIf(person_id, event = 'onboarding_completed' AND ${cur}) AS onboarded,
  uniqIf(person_id, event = 'onboarding_completed' AND ${prev}) AS onboarded_prev,
  uniqIf(person_id, event = 'user_signed_up' AND ${day15}) AS reached_day15,
  uniqIf(person_id, event = 'premium_converted' AND ${cur}) AS subscribed,
  uniqIf(person_id, event = 'free_type_chosen' AND ${cur} AND toString(properties.type) = 'screen' AND toString(properties.changed) != 'true') AS chose_screen,
  uniqIf(person_id, event = 'free_type_chosen' AND ${cur} AND toString(properties.type) = 'books' AND toString(properties.changed) != 'true') AS chose_books,
  uniqIf(person_id, event = 'free_type_chosen' AND ${cur} AND toString(properties.type) = 'games' AND toString(properties.changed) != 'true') AS chose_games,
  uniqIf(person_id, event = 'free_type_chosen' AND ${cur} AND toString(properties.type) = 'anime' AND toString(properties.changed) != 'true') AS chose_anime
FROM events
WHERE timestamp >= ${at(new Date(window.prevStart.getTime() - 14 * DAY_MS))} AND timestamp < ${at(window.end)}
  AND ${sqlFilters()}
`;
};

/** One result row (in peopleSql's column order) as the People section's data. */
export const shapePeople = (row) => {
  const n = (i) => Number(row?.[i] || 0);
  return {
    source: 'PostHog',
    current: { signups: n(0), active: n(2), onboarded: n(4) },
    previous: { signups: n(1), active: n(3), onboarded: n(5) },
    day15: {
      reached: n(6),
      subscribed: n(7),
      choices: { screen: n(8), books: n(9), games: n(10), anime: n(11) },
    },
  };
};

const hogql = async (env, query) => {
  const key = env.POSTHOG_PERSONAL_API_KEY;
  if (!key) {
    throw new NotConnected('the GitHub secret POSTHOG_PERSONAL_API_KEY');
  }
  const body = await getJson(POSTHOG, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
  }, 'PostHog');
  return body?.results || [];
};

export const loadPeople = async (env, window) => shapePeople((await hogql(env, peopleSql(window)))[0]);

/** Page views of each What's On article this week, keyed by slug. */
export const loadArticleViews = async (env, window) => {
  const at = (date) => `toDateTime('${stamp(date)}', 'UTC')`;
  const rows = await hogql(env, `
SELECT toString(properties.$pathname) AS path, count() AS views
FROM events
WHERE event = '$pageview'
  AND timestamp >= ${at(window.start)} AND timestamp < ${at(window.end)}
  AND startsWith(toString(properties.$pathname), '/whats-on/')
  AND ${sqlFilters()}
GROUP BY path
ORDER BY views DESC
LIMIT 500
`);
  const views = {};
  for (const [path, count] of rows) {
    const slug = String(path).replace(/^\/whats-on\//, '').replace(/\/$/, '');
    if (slug) views[slug] = (views[slug] || 0) + Number(count || 0);
  }
  return views;
};

// ── Plot database (one read) ────────────────────────────────────────────────

/** A marketing_posts row as the report uses it. */
export const shapePost = (row) => ({
  id: row.id,
  post_type: row.post_type,
  status: row.status,
  slug: row.slug,
  scheduled_for: row.scheduled_for,
  error: row.error,
  title: row.title || null,
  url: row.slug ? (row.post_type === 'trending' ? chartUrl() : entryUrl(row.slug)) : null,
  publications: row.publications || [],
});

export const loadPosts = async (env, window) => {
  const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
  if (!base || !key) throw new NotConnected('the Supabase address and service key');
  const query = new URLSearchParams({
    select: 'id,post_type,status,slug,scheduled_for,error,title:copy->>page_title,publications:marketing_post_publications(platform,status,error)',
    order: 'scheduled_for.asc',
    limit: '400',
  });
  // Two filters on one column have to be appended, not set.
  query.append('scheduled_for', `gte.${window.prevStart.toISOString()}`);
  query.append('scheduled_for', `lt.${window.end.toISOString()}`);
  const rows = await getJson(`${base.replace(/\/$/, '')}/rest/v1/marketing_posts?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  }, 'The Plot database');
  const posts = (rows || []).map(shapePost);
  return {
    current: posts.filter((p) => inWindow(p.scheduled_for, window.start, window.end)),
    previous: posts.filter((p) => inWindow(p.scheduled_for, window.prevStart, window.start)),
  };
};

// ── Buffer ──────────────────────────────────────────────────────────────────

const BUFFER = 'https://api.buffer.com';

const bufferQuery = async (env, query) => {
  const key = env.BUFFER_API_KEY;
  if (!key) throw new NotConnected('the Buffer key (BUFFER_API_KEY)');
  const res = await fetch(BUFFER, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data: body.data, errors: body.errors || [] };
};

const bufferOrg = async (env) => {
  const { ok, status, data, errors } = await bufferQuery(env, 'query { account { organizations { id } } }');
  const id = data?.account?.organizations?.[0]?.id;
  if (!ok || errors.length || !id) throw new Error(`Buffer answered ${status}`);
  return id;
};

/** Buffer's metrics list as a plain { views, reactions, ... } map. */
export const metricMap = (metrics) => {
  const out = {};
  for (const m of metrics || []) if (m?.type && m.unit === 'count') out[m.type] = Number(m.value || 0);
  return out;
};

/** Sent Buffer posts, split into this week and last, newest first. */
export const bucketSentPosts = (nodes, window) => {
  const posts = (nodes || [])
    .filter((node) => node?.status === 'sent' && node.sentAt)
    .map((node) => ({
      id: node.id,
      service: node.channelService,
      text: node.text || '',
      url: node.externalLink || null,
      sentAt: node.sentAt,
      metrics: metricMap(node.metrics),
    }))
    .sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)));
  return {
    current: posts.filter((p) => inWindow(p.sentAt, window.start, window.end)),
    previous: posts.filter((p) => inWindow(p.sentAt, window.prevStart, window.start)),
  };
};

export const loadSentPosts = async (env, window) => {
  const org = await bufferOrg(env);
  // A post sent this week was due this week, give or take: a day of slack on
  // the early side catches one Buffer sent late.
  const from = new Date(window.prevStart.getTime() - DAY_MS).toISOString();
  const { ok, status, data, errors } = await bufferQuery(env, `query {
    posts(first: 100, input: {
      organizationId: ${JSON.stringify(org)},
      filter: { status: [sent], dueAt: { start: ${JSON.stringify(from)}, end: ${JSON.stringify(window.end.toISOString())} } }
    }) { edges { node { id status channelService sentAt externalLink text metrics { type unit value } } } }
  }`);
  if (!ok || errors.length) throw new Error(`Buffer answered ${status}${errors[0]?.extensions?.code ? ` (${errors[0].extensions.code})` : ''}`);
  return bucketSentPosts((data?.posts?.edges || []).map((edge) => edge.node), window);
};

/** Comments and mentions still waiting for a reply, oldest first. */
export const waitingComments = (nodes) => (nodes || [])
  .filter((n) => n && !n.isOwnEngagement && n.status === 'unreplied' && String(n.text || '').trim())
  .map((n) => ({
    id: n.id,
    kind: n.kind,
    service: n.serviceType,
    author: n.author?.username || n.author?.name || null,
    text: n.text,
    url: n.publicUrl || null,
    at: n.publishedAt || n.createdAt || null,
  }))
  .sort((a, b) => String(a.at).localeCompare(String(b.at)));

// Buffer reads comments through its "engagements" API, and the key Plot uses
// was issued without that permission (checked 2026-12-22: the API answers
// INSUFFICIENT_SCOPE, required engagements:read). Until a key with it exists
// this throws NotConnected and the email says so. It is not faked. The fix is
// a new Buffer API key that includes it, saved over BUFFER_API_KEY in GitHub;
// Buffer may only offer that on a paid plan.
export const COMMENTS_NEED = 'a Buffer key that can read comments (engagements:read)';

export const loadComments = async (env) => {
  const org = await bufferOrg(env);
  const channels = await bufferQuery(env, `query { channels(input: { organizationId: ${JSON.stringify(org)} }) { id isLocked isDisconnected } }`);
  const ids = (channels.data?.channels || []).filter((c) => !c.isLocked && !c.isDisconnected).map((c) => JSON.stringify(c.id));
  if (!ids.length) throw new Error('Buffer has no connected channels');
  const nodes = [];
  for (const kind of ['comment', 'mention']) {
    const { ok, status, data, errors } = await bufferQuery(env, `query {
      engagementInboxByChannelIds(first: 50, input: {
        organizationId: ${JSON.stringify(org)}, channelIds: [${ids.join(', ')}], engagementType: ${kind}
      }) { edges { node { ... on Engagement {
        id serviceType status isOwnEngagement publicUrl publishedAt createdAt text author { username name }
      } } } }
    }`);
    if (errors.some((e) => e?.extensions?.code === 'INSUFFICIENT_SCOPE')) throw new NotConnected(COMMENTS_NEED);
    if (!ok || errors.length) throw new Error(`Buffer answered ${status}${errors[0]?.extensions?.code ? ` (${errors[0].extensions.code})` : ''}`);
    for (const edge of data?.engagementInboxByChannelIds?.edges || []) nodes.push({ ...edge.node, kind });
  }
  return waitingComments(nodes);
};

/**
 * Suggested replies the Monday batch wrote (marketing/replies/drafts.mjs),
 * keyed by comment id. No file means the batch had no comments to answer.
 */
export const loadReplyDrafts = async (env) => {
  const file = env.REPLY_DRAFTS_FILE;
  if (!file || !existsSync(file)) return {};
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  const out = {};
  for (const reply of parsed?.replies || []) {
    if (reply?.id && typeof reply.reply === 'string' && reply.reply.trim()) out[reply.id] = reply.reply.trim();
  }
  return out;
};

// ── GitHub ──────────────────────────────────────────────────────────────────

const GITHUB = 'https://api.github.com';

const github = async (env, path) => {
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  if (!token) throw new NotConnected('a GitHub token');
  return getJson(`${GITHUB}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  }, 'GitHub');
};

const repoOf = (env) => env.GITHUB_REPOSITORY || 'savblack/PLOT';

const USER_FACING_LOOKUPS = 30;

/** True when a pull request's changed files include one of the three apps (tests aside). */
export const touchesApps = (files) => (files || []).some((f) => (
  /^apps\/(web|mobile|website)\//.test(f?.filename || '') && !/(^|\/)(tests?|__tests__|stories)\/|\.(test|stories)\./.test(f.filename)
));

export const loadMergedPrs = async (env, window) => {
  const repo = repoOf(env);
  const since = window.start.toISOString().slice(0, 19) + 'Z';
  const q = encodeURIComponent(`repo:${repo} is:pr is:merged merged:>=${since}`);
  const prs = [];
  for (let page = 1; page <= 3; page += 1) {
    const body = await github(env, `/search/issues?q=${q}&per_page=100&page=${page}&sort=updated&order=desc`);
    for (const item of body?.items || []) {
      prs.push({ number: item.number, title: item.title, url: item.html_url, body: item.body || '', author: item.user?.login || '', mergedAt: item.pull_request?.merged_at || null });
    }
    if ((body?.items || []).length < 100) break;
  }
  const merged = prs.filter((pr) => !pr.mergedAt || inWindow(pr.mergedAt, window.start, window.end));
  // The report lists at most five changes a person using Plot would notice.
  // For the feat and fix pull requests that could be one of them, look at
  // which files changed: only apps/web, apps/mobile and apps/website count.
  // Capped, and a failed lookup just leaves the title to decide.
  const candidates = merged.filter((pr) => /^(feat|fix)\b/i.test(pr.title)).slice(0, USER_FACING_LOOKUPS);
  await Promise.all(candidates.map(async (pr) => {
    try {
      const files = await github(env, `/repos/${repo}/pulls/${pr.number}/files?per_page=100`);
      pr.userFacing = touchesApps(files);
    } catch { /* leave it undecided */ }
  }));
  return {
    prs: merged,
    listUrl: `https://github.com/${repo}/pulls?q=${encodeURIComponent(`is:pr is:merged merged:>=${since.slice(0, 10)}`)}`,
  };
};

// Workflows that ran on a Mac, which GitHub bills at ten times the Linux
// rate (docs/ops/actions-minutes.md), and the date each stopped. Add a file
// here if another one moves to a Mac. The weekly batch moved to Linux on
// 2026-12-24; its first Linux run is the one for the week of 28 December, so
// a run started before 27 December was on a Mac.
const MAC_WORKFLOWS = new Map([['.github/workflows/marketing-weekly-batch.yml', '2026-12-27T00:00:00Z']]);
const ranOnMac = (run) => MAC_WORKFLOWS.has(run.path) && run.startedAt < MAC_WORKFLOWS.get(run.path);
const RUN_CAP_MINUTES = 120;

/**
 * Billable-style minutes for a set of runs: each run's time from start to
 * finish, rounded up to a whole minute, Mac runs counted ten times, skipped
 * runs counted as nothing. An estimate: a run with several jobs side by side
 * is counted once, and GitHub rounds each job, not each run.
 */
export const estimateMinutes = (runs) => {
  let total = 0;
  for (const run of runs || []) {
    // GitHub's own runs (Dependabot, its code scan) are not billed.
    if (run.event === 'dynamic') continue;
    if (!run.startedAt || !run.updatedAt || run.conclusion === 'skipped' || run.status !== 'completed') continue;
    const ms = new Date(run.updatedAt).getTime() - new Date(run.startedAt).getTime();
    if (!Number.isFinite(ms) || ms < 0) continue;
    const minutes = Math.min(RUN_CAP_MINUTES, Math.max(1, Math.ceil(ms / 60_000)));
    total += minutes * (ranOnMac(run) ? 10 : 1);
  }
  return total;
};

const dayStrings = (from, to) => {
  const days = [];
  for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()); t < to.getTime(); t += DAY_MS) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
};

/**
 * Every workflow run of this month and of the report's week. GitHub returns at
 * most 1,000 runs for one filter, so this asks one day at a time.
 */
export const loadRuns = async (env, window) => {
  const repo = repoOf(env);
  const monthStart = new Date(Date.UTC(window.end.getUTCFullYear(), window.end.getUTCMonth(), 1));
  const from = monthStart < window.start ? monthStart : window.start;
  // Which jobs are switched off in GitHub today, so a job that failed and
  // was then turned off is not reported as "still failing" for ever.
  const listed = await github(env, `/repos/${repo}/actions/workflows?per_page=100`);
  const off = new Set((listed?.workflows || []).filter((w) => w.state !== 'active').map((w) => w.path));
  const runs = [];
  for (const day of dayStrings(from, window.end)) {
    for (let page = 1; page <= 10; page += 1) {
      const body = await github(env, `/repos/${repo}/actions/runs?created=${day}&per_page=100&page=${page}&exclude_pull_requests=true`);
      const batch = body?.workflow_runs || [];
      for (const run of batch) {
        runs.push({
          workflow: run.name, path: run.path, event: run.event, status: run.status, conclusion: run.conclusion,
          createdAt: run.created_at, startedAt: run.run_started_at, updatedAt: run.updated_at, url: run.html_url,
          switchedOff: off.has(run.path),
        });
      }
      if (batch.length < 100) break;
    }
  }
  return {
    week: runs.filter((r) => inWindow(r.createdAt, window.start, window.end)),
    minutesThisMonth: estimateMinutes(runs.filter((r) => inWindow(r.createdAt, monthStart, window.end))),
    monthLabel: monthStart.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }),
    actionsUrl: `https://github.com/${repo}/actions?query=${encodeURIComponent('is:failure')}`,
  };
};

/** Issues labelled `incident` opened this week. The watchers open one for every urgent alert. */
export const loadIncidents = async (env, window) => {
  const repo = repoOf(env);
  const body = await github(env, `/repos/${repo}/issues?labels=incident&state=all&since=${window.start.toISOString()}&per_page=100`);
  return (body || [])
    .filter((issue) => !issue.pull_request && inWindow(issue.created_at, window.start, window.end))
    .map((issue) => ({ title: issue.title, url: issue.html_url, open: issue.state === 'open' }));
};

// ── Supabase (database size) ────────────────────────────────────────────────

// The Free plan's database limit. Change it here if the plan changes.
const DATABASE_LIMIT_BYTES = 500 * 1024 * 1024;

export const loadDatabaseSize = async (env) => {
  const token = env.SUPABASE_ACCESS_TOKEN;
  const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co/.exec(String(base || ''))?.[1];
  if (!token || !ref) throw new NotConnected('the Supabase access token (SUPABASE_ACCESS_TOKEN)');
  const rows = await getJson(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'select pg_database_size(current_database()) as bytes', read_only: true }),
  }, 'Supabase');
  const bytes = Number(rows?.[0]?.bytes);
  if (!Number.isFinite(bytes)) throw new Error('Supabase did not return a size');
  return { bytes, limitBytes: DATABASE_LIMIT_BYTES };
};

// ── Linear ──────────────────────────────────────────────────────────────────

export const loadNeedsYou = async (env) => {
  const key = env.LINEAR_API_KEY;
  if (!key) {
    // Linear, Settings, Security and access, Personal API keys. Read is enough.
    throw new NotConnected('the GitHub secret LINEAR_API_KEY (a read-only Linear key)');
  }
  const query = `query {
    organization { urlKey }
    issues(first: 10, orderBy: updatedAt, filter: {
      labels: { name: { eq: "Review" } },
      project: { name: { eq: "Plot" } },
      state: { type: { nin: ["completed", "canceled"] } }
    }) { nodes { title url priority } }
  }`;
  const body = await getJson('https://api.linear.app/graphql', {
    method: 'POST',
    headers: { Authorization: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  }, 'Linear');
  if (body?.errors?.length) throw new Error('Linear refused the request');
  // Linear's priority: 1 is urgent, 4 is low, 0 is none. None goes last.
  const rank = (p) => (p ? p : 5);
  const items = [...(body?.data?.issues?.nodes || [])]
    .sort((a, b) => rank(a.priority) - rank(b.priority))
    .map((issue) => ({ title: issue.title, url: issue.url }));
  const urlKey = body?.data?.organization?.urlKey;
  return { items, boardUrl: urlKey ? `https://linear.app/${urlKey}` : 'https://linear.app' };
};
