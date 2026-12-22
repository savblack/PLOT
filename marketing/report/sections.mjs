// The weekly report's sections, as data.
//
// Every builder here is pure: it takes what a source returned (or the reason
// it could not) and returns a section the renderer turns into HTML and plain
// text. Nothing in this file reads the network, the clock or the environment,
// which is what lets tests/weekly-report.test.mjs run them on fixtures.
//
// THE LENGTH BUDGET IS THE DESIGN. The whole email has to fit in about two to
// three phone screens on a normal week, because a long report is the noise
// this email exists to replace. So every section is:
//   one headline line (a number or a sentence),
//   at most MAX_ITEMS items, chosen as the ones worth her attention,
//   then "and N more" linking to the full list somewhere else.
// A section with nothing to say, or whose source is not connected, collapses
// to one gray line (`collapsed`). Do not add a list without a cap.
//
// A source result is one of
//   { ok: true, data }
//   { ok: false, notConnected: true, needs: 'what is missing, a few words' }
//   { ok: false, error: 'what went wrong' }
// and every builder accepts all three, so one source failing costs one line
// of the email, never the email.
//
// Section shape:
//   { id, title, collapsed }            one gray line, or
//   { id, title, blocks }
// Block shapes:
//   { kind: 'stats', rows: [{ label, value, previous, note }] }
//   { kind: 'list', items: [{ text, href, meta, detail, links }], more }
//   { kind: 'note', text, tone }        tone: 'plain' | 'quiet'
//
// Copy rules: American English, plain words, no em dashes. The reader has no
// development background, so a section says what happened, not which API.

export const MAX_ITEMS = 5;
export const TOP = 3;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const num = (n) => Number(n || 0).toLocaleString('en-US');

/** Cents to dollars: 2400 -> "$24.00". Other currencies keep their code. */
export const money = (cents, currency = 'usd') => {
  const amount = (Number(cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency === 'usd' ? `$${amount}` : `${amount} ${String(currency).toUpperCase()}`;
};

/** Every currency in a { usd: cents } map, or "$0.00" when nothing was paid. */
export const moneyTotals = (totals) => {
  const entries = Object.entries(totals || {}).filter(([, cents]) => cents);
  if (!entries.length) return money(0);
  return entries.map(([currency, cents]) => money(cents, currency)).join(' + ');
};

/** The one short line shown when a source did not load. */
export const unavailable = (result) => (
  result?.notConnected
    ? `Not connected yet. Needs ${result.needs}.`
    : `Could not load this week (${result?.error || 'no answer'}).`
);

const clip = (text, max) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

const more = (total, shown, text, href) => (total > shown ? { text: `and ${total - shown} more${text ? ` ${text}` : ''}`, href } : null);

// ── Money ───────────────────────────────────────────────────────────────────

/**
 * @param {object} stripe source result; data is
 *   { current: { newSubscribers, cancellations, revenue }, previous: {...}, active }
 *   where revenue is a { currency: cents } map.
 */
export const moneySection = (stripe) => {
  const section = { id: 'money', title: 'Money' };
  if (!stripe?.ok) return { ...section, collapsed: unavailable(stripe) };
  const { current, previous, active } = stripe.data;
  return {
    ...section,
    blocks: [{
      kind: 'stats',
      rows: [
        { label: 'Revenue', value: moneyTotals(current.revenue), previous: moneyTotals(previous.revenue) },
        { label: 'New subscribers', value: num(current.newSubscribers), previous: num(previous.newSubscribers) },
        { label: 'Cancellations', value: num(current.cancellations), previous: num(previous.cancellations) },
        { label: 'Active subscribers', value: num(active) },
      ],
    }],
  };
};

/** Money in one line, for the summary at the top. */
export const moneyLine = (stripe) => {
  if (!stripe?.ok) return stripe?.notConnected ? 'not connected yet' : 'could not be loaded';
  const { current, active } = stripe.data;
  return `${moneyTotals(current.revenue)} this week, ${plural(current.newSubscribers, 'new subscriber')}, ${num(active)} active`;
};

// ── People ──────────────────────────────────────────────────────────────────

const TYPE_LABEL = { screen: 'Movies and TV', books: 'Books', games: 'Games', anime: 'Anime' };

/** "2 Movies and TV, 1 Books" from { screen: 2, books: 1 }. */
export const choiceSummary = (choices) => Object.entries(choices || {})
  .filter(([, n]) => n > 0)
  .sort((a, b) => b[1] - a[1])
  .map(([type, n]) => `${n} ${TYPE_LABEL[type] || type}`)
  .join(', ');

/** What the people who reached day 15 did, in one sentence, or null when nobody did. */
export const day15Line = (day15) => {
  if (!day15?.reached) return null;
  const picked = Object.values(day15.choices || {}).reduce((sum, n) => sum + n, 0);
  const noPick = Math.max(0, day15.reached - picked - (day15.subscribed || 0));
  const parts = [];
  if (day15.subscribed) parts.push(`${day15.subscribed} subscribed`);
  if (picked) parts.push(`${picked} picked one free thing (${choiceSummary(day15.choices)})`);
  if (noPick) parts.push(`${noPick} made no pick and keep Movies and TV`);
  return `${plural(day15.reached, 'person', 'people')} reached day 15: ${parts.join(', ')}.`;
};

/**
 * @param {object} people source result; data is
 *   { current: { signups, active, onboarded }, previous: {...},
 *     day15: { reached, choices: { screen, books, games }, subscribed } }
 */
export const peopleSection = (people) => {
  const section = { id: 'people', title: 'People' };
  if (!people?.ok) return { ...section, collapsed: unavailable(people) };
  const { current, previous, day15 } = people.data;
  return {
    ...section,
    blocks: [
      {
        kind: 'stats',
        rows: [
          { label: 'Sign-ups', value: num(current.signups), previous: num(previous.signups) },
          { label: 'Active this week', value: num(current.active), previous: num(previous.active) },
          { label: 'Finished onboarding', value: num(current.onboarded), previous: num(previous.onboarded) },
        ],
      },
      { kind: 'note', tone: 'quiet', text: day15Line(day15) || 'Nobody reached day 15 this week.' },
    ],
  };
};

/** People in one line, for the summary at the top. */
export const peopleLine = (people) => {
  if (!people?.ok) return people?.notConnected ? 'not connected yet' : 'could not be loaded';
  const { current, previous } = people.data;
  return `${plural(current.signups, 'sign-up')} (last week ${num(previous.signups)}), ${num(current.active)} active (last week ${num(previous.active)})`;
};

// ── What went out ───────────────────────────────────────────────────────────

const CHANNEL = { twitter: 'X', x: 'X', instagram: 'Instagram', threads: 'Threads' };
export const channelName = (service) => CHANNEL[service] || service || 'Unknown channel';

/** "120 views, 4 likes" from a metrics map. Zeros are left out. */
export const metricSummary = (metrics) => {
  const order = [['views', 'view'], ['reactions', 'like'], ['comments', 'comment'], ['reposts', 'repost'], ['shares', 'share'], ['saves', 'save']];
  const parts = [];
  for (const [key, one] of order) {
    const n = Math.round(Number(metrics?.[key] || 0));
    if (n > 0) parts.push(`${num(n)} ${n === 1 ? one : `${one}s`}`);
  }
  return parts.join(', ');
};

/** One number to rank posts by. A reply or a share is worth more than a view. */
export const postScore = (metrics) => Number(metrics?.views || 0)
  + 20 * (Number(metrics?.reactions || 0) + Number(metrics?.saves || 0))
  + 50 * (Number(metrics?.comments || 0) + Number(metrics?.reposts || 0) + Number(metrics?.shares || 0));

/**
 * Why a piece did not go out, as a short phrase that can be counted: the
 * saved reason with its details stripped, so "x is 301 characters" and
 * "x is 290 characters" are the same reason.
 */
export const dropReason = (row) => {
  const error = String(row?.error || '').trim();
  if (/^copy rejected/i.test(error)) return 'the copy failed a copy check';
  if (/never scheduled|had already passed/i.test(error) || (!error && row?.status === 'skipped')) return 'its day had passed before it could be scheduled';
  if (/cards? missing|render|card/i.test(error) || (!error && row?.status === 'failed')) return 'its card images could not be made';
  if (!error && row?.status === 'planned') return 'no copy passed the copy checks in time';
  return error ? clip(error.replace(/\d[\d:.TZ-]*/g, '').replace(/[.\s]+$/, ''), 70).toLowerCase() : 'it did not finish before its day';
};

/**
 * Pieces a quality gate stopped, from the week's marketing_posts rows: a whole
 * post that never rendered, or one channel's post that was skipped or failed.
 * A count and the single most common reason, never a list.
 *
 * @param {object[]} posts rows scheduled inside the week, with `publications`
 * @param {Date} now
 * @returns {{ count: number, topReason: string|null }}
 */
export const droppedPieces = (posts, now) => {
  const reasons = new Map();
  let count = 0;
  const add = (row) => { count += 1; const why = dropReason(row); reasons.set(why, (reasons.get(why) || 0) + 1); };
  for (const post of posts || []) {
    if (new Date(post.scheduled_for) <= now && ['planned', 'copy_ready', 'generated', 'failed'].includes(post.status)) {
      add(post);
      continue;
    }
    for (const pub of post.publications || []) if (pub.status === 'skipped' || pub.status === 'failed') add(pub);
  }
  const topReason = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return { count, topReason };
};

/**
 * @param {object} input
 *   posts:  source result; data { current: rows, previous: rows } of marketing_posts
 *   buffer: source result; data { current: sentPosts, previous: sentPosts }
 *   views:  source result; data { [slug]: pageViews }
 *   now:    Date
 */
export const wentOutSection = ({ posts, buffer, views, now }) => {
  const section = { id: 'went-out', title: 'What went out' };
  if (!posts?.ok && !buffer?.ok) return { ...section, collapsed: unavailable(posts) };
  const blocks = [];
  const live = (rows) => (rows || []).filter((p) => p.slug && ['approved', 'published', 'partially_published'].includes(p.status) && new Date(p.scheduled_for) <= now);

  const stats = [];
  if (posts?.ok) stats.push({ label: 'Articles published', value: num(live(posts.data.current).length), previous: num(live(posts.data.previous).length) });
  else stats.push({ label: 'Articles published', value: 'unknown' });
  if (buffer?.ok) stats.push({ label: 'Social posts sent', value: num(buffer.data.current.length), previous: num(buffer.data.previous.length) });
  else stats.push({ label: 'Social posts sent', value: 'unknown' });
  blocks.push({ kind: 'stats', rows: stats });

  if (posts?.ok) {
    const count = (post) => (views?.ok ? views.data[post.slug] || 0 : 0);
    const articles = live(posts.data.current).sort((a, b) => count(b) - count(a) || String(b.scheduled_for).localeCompare(String(a.scheduled_for)));
    if (articles.length) {
      blocks.push({
        kind: 'list',
        items: articles.slice(0, TOP).map((post) => ({
          text: clip(post.title || 'Article', 80),
          href: post.url,
          meta: views?.ok ? plural(count(post), 'page view') : null,
        })),
        more: more(articles.length, TOP, 'on What\'s On', 'https://theplot.tv/whats-on'),
      });
    }
  }

  if (buffer?.ok && buffer.data.current.length) {
    const sent = [...buffer.data.current].sort((a, b) => postScore(b.metrics) - postScore(a.metrics) || String(b.sentAt).localeCompare(String(a.sentAt)));
    blocks.push({
      kind: 'list',
      items: sent.slice(0, TOP).map((post) => ({
        text: clip(post.text, 70),
        href: post.url || null,
        meta: [channelName(post.service), metricSummary(post.metrics) || 'no numbers yet'].join(' · '),
      })),
      more: more(sent.length, TOP, 'in Buffer', 'https://publish.buffer.com'),
    });
  }

  if (posts?.ok) {
    const dropped = droppedPieces(posts.data.current, now);
    if (dropped.count) {
      blocks.push({ kind: 'note', tone: 'quiet', text: `${dropped.count} dropped by a quality check. Most common reason: ${dropped.topReason}.` });
    }
  }
  return { ...section, blocks };
};

// ── Replies to make ─────────────────────────────────────────────────────────

/** Most worth answering first: a question, then a mention, then the newest. */
export const rankComments = (comments) => [...(comments || [])].sort((a, b) => (
  Number(/\?/.test(b.text)) - Number(/\?/.test(a.text))
  || Number(b.kind === 'mention') - Number(a.kind === 'mention')
  || String(b.at).localeCompare(String(a.at))
));

/**
 * @param {object} input
 *   comments: source result; data [{ id, kind, service, author, text, url, at }]
 *   drafts:   source result; data { [id]: 'suggested reply' }
 */
export const repliesSection = ({ comments, drafts }) => {
  const section = { id: 'replies', title: 'Replies to make' };
  if (!comments?.ok) return { ...section, collapsed: unavailable(comments) };
  const waiting = rankComments(comments.data);
  if (!waiting.length) return { ...section, collapsed: 'No comments or mentions are waiting for a reply.' };
  const suggestions = drafts?.ok ? drafts.data : {};
  return {
    ...section,
    blocks: [{
      kind: 'list',
      items: waiting.slice(0, MAX_ITEMS).map((c) => ({
        text: `${c.author ? `@${String(c.author).replace(/^@/, '')}` : 'Someone'} on ${channelName(c.service)}: “${clip(c.text, 110)}”`,
        detail: suggestions[c.id] ? `Suggested reply: ${suggestions[c.id]}` : null,
        links: c.url ? [{ label: 'Reply', href: c.url }] : [],
      })),
      more: more(waiting.length, MAX_ITEMS, 'in Buffer', 'https://publish.buffer.com'),
    }],
  };
};

// ── What changed in the product ─────────────────────────────────────────────

const TITLE = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/;

/** Which of the three groups a merged pull request belongs to, from its title. */
export const prGroup = (title) => {
  const type = TITLE.exec(String(title || ''))?.[1]?.toLowerCase();
  if (type === 'fix') return 'fixed';
  if (type === 'feat' || type === 'perf') return 'improved';
  return 'behind';
};

// Removes a pattern until none is left, so "<scr<b>ipt>" cannot leave a tag
// behind. The renderer escapes everything anyway; this keeps the text clean.
const removeAll = (text, pattern) => {
  let before;
  let out = String(text);
  do { before = out; out = out.replace(pattern, ''); } while (out !== before);
  return out;
};

const stripMarkdown = (text) => removeAll(String(text)
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'), /<[^>]+>/g)
  .replace(/[*_`]+/g, '')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * The first sentence of `text`. A full stop only ends a sentence when a space
 * or the end follows it, so "billing.md" and "v1.9.0" stay in one piece.
 */
export const firstSentence = (text) => {
  const match = /[.!?](?=\s|$)/.exec(text);
  return (match ? text.slice(0, match.index + 1) : text).trim();
};

/**
 * The pull request in one plain line: the first sentence of the first real
 * paragraph of its body (AGENTS.md asks for a plain-English opening). Falls
 * back to the title without its prefix.
 */
export const prSummary = (pr) => {
  const paragraphs = removeAll(String(pr?.body || '').replace(/\r/g, ''), /<!--[\s\S]*?-->/g).split(/\n\s*\n/);
  for (const raw of paragraphs) {
    const first = raw.trim();
    if (!first || /^(#|[-*] |\d+\. |\||```|>|🤖)/.test(first)) continue;
    // "In plain words:" is how many pull requests open. It is not content.
    const text = stripMarkdown(first).replace(/^in plain (words|english)\s*[:.,]?\s*/i, '');
    if (text.length < 20) continue;
    const line = firstSentence(text);
    return clip(line.charAt(0).toUpperCase() + line.slice(1), 120);
  }
  const bare = TITLE.exec(String(pr?.title || ''))?.[4] || pr?.title || '';
  return bare ? clip(bare.charAt(0).toUpperCase() + bare.slice(1), 120) : 'No description.';
};

const IMAGE = /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)|<img[^>]*?(?:alt="([^"]*)"[^>]*?)?src="(https?:\/\/[^"]+)"[^>]*>/gi;

/**
 * Before and after screenshots in a pull request body, as links. An image
 * counts when its own label, or the nearest text before it, says which it is.
 */
export const prScreenshots = (body) => {
  const text = String(body || '');
  const links = [];
  let match;
  IMAGE.lastIndex = 0;
  while ((match = IMAGE.exec(text))) {
    const alt = (match[1] || match[3] || '').toLowerCase();
    const href = match[2] || match[4];
    const lead = text.slice(Math.max(0, match.index - 160), match.index).toLowerCase();
    let label = null;
    if (alt.includes('before')) label = 'before';
    else if (alt.includes('after')) label = 'after';
    else if (lead.includes('before') || lead.includes('after')) label = lead.lastIndexOf('after') > lead.lastIndexOf('before') ? 'after' : 'before';
    if (label && !links.some((l) => l.href === href || l.label === label)) links.push({ label, href });
  }
  return links.slice(0, 2);
};

// Scopes that are never something a person using Plot would notice.
const INTERNAL_SCOPE = /^(ci|db|deps|deps-dev|docs|ops|infra|supabase|migrations?|scripts?|tests?|handoff|agents?|security|deploy|backup|monitoring|actions|auto-merge|workflows?|lint|build|release|staging|analytics|marketing|edge)$/i;

/**
 * How likely a person using Plot would notice this change, or -1 for "never
 * list it". Only feat and fix can be listed: docs, chore, ci, refactor,
 * dependency and handoff pull requests are counted, never shown.
 *
 * `userFacing` is set by the source when it could read the changed files:
 * true when the change touches apps/web, apps/mobile or apps/website.
 */
export const noticeScore = (pr) => {
  const parsed = TITLE.exec(String(pr?.title || ''));
  const type = parsed?.[1]?.toLowerCase();
  if (type !== 'feat' && type !== 'fix') return -1;
  if (/dependabot|renovate/i.test(pr.author || '') || /handoff|\[skip ci\]/i.test(pr.title)) return -1;
  if (INTERNAL_SCOPE.test(parsed[2] || '')) return -1;
  if (pr.userFacing === false) return -1;
  return (type === 'feat' ? 2 : 1) + (pr.userFacing ? 3 : 0) + (prScreenshots(pr.body).length ? 1 : 0);
};

/**
 * @param {object} github source result; data { prs: [{ number, title, url, body, author, userFacing }], listUrl }
 */
export const productSection = (github) => {
  const section = { id: 'product', title: 'What changed in the product' };
  if (!github?.ok) return { ...section, collapsed: unavailable(github) };
  const { prs = [], listUrl } = github.data;
  if (!prs.length) return { ...section, collapsed: 'Nothing was merged this week.' };

  const counts = { fixed: 0, improved: 0, behind: 0 };
  for (const pr of prs) counts[prGroup(pr.title)] += 1;
  const headline = `${plural(counts.fixed, 'fix', 'fixes')}, ${plural(counts.improved, 'improvement')}, ${counts.behind} behind the scenes.`;

  const noticeable = prs
    .map((pr) => ({ pr, score: noticeScore(pr) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ITEMS)
    .map(({ pr }) => ({ text: prSummary(pr), links: [{ label: `#${pr.number}`, href: pr.url }, ...prScreenshots(pr.body)] }));

  return {
    ...section,
    blocks: [
      { kind: 'note', tone: 'plain', text: headline },
      {
        kind: 'list',
        items: noticeable,
        more: noticeable.length ? more(prs.length, noticeable.length, 'on GitHub', listUrl) : { text: 'See them all on GitHub', href: listUrl },
      },
    ],
  };
};

// ── Health ──────────────────────────────────────────────────────────────────

const megabytes = (bytes) => `${Math.round(Number(bytes || 0) / (1024 * 1024)).toLocaleString('en-US')} MB`;

// A job whose failure can reach users or their data: production deploys,
// backups, the uptime watch, payments, and publishing. Staging never counts.
const STAGING = /staging/i;
const MATTERS = /deploy|backup|uptime|stripe|payment|billing|publish|reconcile|weekly batch/i;

/**
 * Failed runs of Plot's own jobs, one entry per job.
 *   listed:    still failing at the end of the week, or a job that matters
 *              (see MATTERS) that failed at all. Repeats are one line.
 *   recovered: jobs that failed and then passed, and do not matter. A count.
 * Never listed: pull request checks, GitHub's own runs, cancelled runs,
 * Staging jobs, and jobs that have since been switched off.
 *
 * @param {object[]} runs [{ workflow, event, conclusion, createdAt, url, switchedOff }], any order
 */
export const summarizeFailures = (runs) => {
  const byWorkflow = new Map();
  for (const run of [...(runs || [])].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) {
    if (run.event === 'dynamic' || run.event === 'pull_request' || run.event === 'pull_request_target') continue;
    if (!['success', 'failure', 'timed_out'].includes(run.conclusion)) continue;
    const entry = byWorkflow.get(run.workflow) || { workflow: run.workflow, failed: 0, url: null, latest: null, off: false };
    if (run.conclusion !== 'success') { entry.failed += 1; entry.url = run.url; }
    entry.latest = run.conclusion;
    entry.off = !!run.switchedOff;
    byWorkflow.set(run.workflow, entry);
  }
  const listed = [];
  let recovered = 0;
  for (const e of byWorkflow.values()) {
    if (!e.failed || e.off || STAGING.test(e.workflow)) continue;
    const stillFailing = e.latest !== 'success';
    if (stillFailing || MATTERS.test(e.workflow)) listed.push({ workflow: e.workflow, failed: e.failed, url: e.url, stillFailing });
    else recovered += 1;
  }
  listed.sort((a, b) => Number(b.stillFailing) - Number(a.stillFailing) || b.failed - a.failed);
  return { listed, recovered, needLook: listed.filter((j) => j.stillFailing).length };
};

/** "Everything that matters ran." or "2 things need a look." */
export const healthVerdict = ({ runs, incidents }) => {
  if (!runs?.ok && !incidents?.ok) return 'Health could not be checked this week.';
  const failing = runs?.ok ? summarizeFailures(runs.data.week).needLook : 0;
  const open = incidents?.ok ? incidents.data.filter((i) => i.open).length : 0;
  const total = failing + open;
  return total ? `${plural(total, 'thing')} need${total === 1 ? 's' : ''} a look.` : 'Everything that matters ran.';
};

/**
 * @param {object} input
 *   runs:      source result; data { week: runs[], minutesThisMonth, monthLabel, actionsUrl }
 *   incidents: source result; data [{ title, url, open }]
 *   database:  source result; data { bytes, limitBytes }
 *   minutesTarget: number
 *   issuesUrl: where the urgent alerts are listed
 */
export const healthSection = ({ runs, incidents, database, minutesTarget = 2000, issuesUrl = null }) => {
  const blocks = [{ kind: 'note', tone: 'plain', text: healthVerdict({ runs, incidents }) }];
  const items = [];
  let moreLink = null;
  // The alerts line below takes one of the five places when there is one.
  const room = MAX_ITEMS - (incidents?.ok && incidents.data.length ? 1 : 0);

  if (runs?.ok) {
    const { listed } = summarizeFailures(runs.data.week);
    for (const job of listed.slice(0, room)) {
      items.push({
        text: `${job.workflow}: failed ${job.failed === 1 ? 'once' : `${job.failed} times`}`,
        meta: job.stillFailing ? 'Still failing' : 'Working again',
        links: job.url ? [{ label: 'Open', href: job.url }] : [],
      });
    }
    moreLink = more(listed.length, room, 'on the Actions page', runs.data.actionsUrl);
  }
  if (incidents?.ok && incidents.data.length) {
    const open = incidents.data.filter((i) => i.open).length;
    const restarts = incidents.data.filter((i) => /restart/i.test(i.title)).length;
    items.push({
      text: `${plural(incidents.data.length, 'urgent alert')}, ${open ? `${open} still open` : 'all closed'}${restarts ? `, ${plural(restarts, 'database restart')}` : ''}`,
      links: issuesUrl ? [{ label: 'Open', href: issuesUrl }] : [],
    });
  }
  if (items.length) blocks.push({ kind: 'list', items, more: moreLink });

  const quiet = [];
  if (runs?.ok) {
    const { recovered } = summarizeFailures(runs.data.week);
    if (recovered) quiet.push(`${plural(recovered, 'other job')} failed and recovered by ${recovered === 1 ? 'itself' : 'themselves'}.`);
  } else {
    quiet.push(`Automated jobs: ${unavailable(runs)}`);
  }
  if (quiet.length) blocks.push({ kind: 'note', tone: 'quiet', text: quiet.join(' ') });

  const rows = [];
  if (runs?.ok && runs.data.minutesThisMonth != null) {
    const used = Math.round(runs.data.minutesThisMonth);
    rows.push({ label: `Actions minutes, ${runs.data.monthLabel} (estimate)`, value: `${num(used)} of ${num(minutesTarget)}`, note: used > minutesTarget ? 'over' : null });
  }
  if (database?.ok) {
    rows.push({ label: 'Database size', value: database.data.limitBytes ? `${megabytes(database.data.bytes)} of ${megabytes(database.data.limitBytes)}` : megabytes(database.data.bytes) });
  }
  if (rows.length) blocks.push({ kind: 'stats', rows });
  return { id: 'health', title: 'Health', blocks };
};

// ── Needs you ───────────────────────────────────────────────────────────────

/**
 * The only part of the email that asks anything of her, so it goes first.
 *
 * @param {object} linear source result; data { items: [{ title, url }], boardUrl }
 */
export const needsYouSection = (linear) => {
  const section = { id: 'needs-you', title: 'Needs you' };
  if (!linear?.ok) return { ...section, collapsed: unavailable(linear) };
  const items = linear.data.items || [];
  if (!items.length) return { ...section, collapsed: 'Nothing needs you this week.' };
  return {
    ...section,
    blocks: [{
      kind: 'list',
      items: items.slice(0, MAX_ITEMS).map((item) => ({ text: clip(item.title, 110), href: item.url })),
      more: more(items.length, MAX_ITEMS, 'labelled Review', linear.data.boardUrl),
    }],
  };
};

/** The three lines under the title: money, people, and the health verdict. */
export const summaryLines = (results) => [
  { label: 'Money', text: moneyLine(results.stripe) },
  { label: 'People', text: peopleLine(results.people) },
  { label: 'Health', text: healthVerdict({ runs: results.runs, incidents: results.incidents }) },
];
