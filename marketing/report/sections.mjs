// The seven sections of the weekly report, as data.
//
// Every builder here is pure: it takes what a source returned (or the reason
// it could not) and returns a section the renderer turns into HTML and plain
// text. Nothing in this file reads the network, the clock or the environment,
// which is what lets tests/weekly-report.test.mjs run them on fixtures.
//
// A source result is one of
//   { ok: true, data }
//   { ok: false, notConnected: true, needs: 'what is missing, in plain words' }
//   { ok: false, error: 'what went wrong' }
// and every builder accepts all three, so one source failing costs one line
// of the email, never the email.
//
// Section shape:
//   { id, title, source, blocks }
// Block shapes:
//   { kind: 'stats', rows: [{ label, value, previous }] }
//   { kind: 'list', heading, items: [{ text, href, meta, detail, links }], more }
//   { kind: 'note', text, tone }   tone: 'plain' | 'quiet' | 'warn'
//
// Copy rules: American English, plain words, no em dashes. The reader has no
// development background, so a section says what happened, not which API.

export const NOTHING = 'Nothing to report.';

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

/** The one line a section shows when its source did not load. */
export const unavailable = (result, what) => {
  if (result?.notConnected) return { kind: 'note', tone: 'warn', text: `Not connected yet: ${what}. ${result.needs}` };
  return { kind: 'note', tone: 'warn', text: `Could not load ${what} this week (${result?.error || 'no answer'}). The rest of this email is unaffected.` };
};

const clip = (text, max) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

// ── 1. Money ────────────────────────────────────────────────────────────────

/**
 * @param {object} stripe source result; data is
 *   { current: { newSubscribers, cancellations, revenue }, previous: {...}, active }
 *   where revenue is a { currency: cents } map.
 */
export const moneySection = (stripe) => {
  const section = { id: 'money', title: 'Money', source: 'Stripe', blocks: [] };
  if (!stripe?.ok) {
    section.blocks.push(unavailable(stripe, 'Stripe'));
    return section;
  }
  const { current, previous, active } = stripe.data;
  section.blocks.push({
    kind: 'stats',
    rows: [
      { label: 'New subscribers', value: num(current.newSubscribers), previous: num(previous.newSubscribers) },
      { label: 'Cancellations', value: num(current.cancellations), previous: num(previous.cancellations) },
      { label: 'Active subscribers now', value: num(active) },
      { label: 'Revenue this week', value: moneyTotals(current.revenue), previous: moneyTotals(previous.revenue) },
    ],
  });
  const quiet = !current.newSubscribers && !current.cancellations && !Object.values(current.revenue || {}).some(Boolean);
  if (quiet) section.blocks.push({ kind: 'note', tone: 'quiet', text: 'No payments, new subscribers or cancellations this week.' });
  return section;
};

// ── 2. People ───────────────────────────────────────────────────────────────

const TYPE_LABEL = { screen: 'Movies and TV', books: 'Books', games: 'Games', anime: 'Anime' };

/** "2 Movies and TV, 1 Books" from { screen: 2, books: 1 }. */
export const choiceSummary = (choices) => {
  const parts = Object.entries(choices || {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([type, n]) => `${n} ${TYPE_LABEL[type] || type}`);
  return parts.join(', ');
};

/**
 * @param {object} people source result; data is
 *   { source, current: { signups, active, onboarded }, previous: {...},
 *     day15: { reached, choices: { screen, books, games }, subscribed } | null }
 */
export const peopleSection = (people) => {
  const section = { id: 'people', title: 'People', source: people?.data?.source || 'PostHog', blocks: [] };
  if (!people?.ok) {
    section.blocks.push(unavailable(people, 'PostHog'));
    return section;
  }
  const { current, previous, day15 } = people.data;
  const rows = [{ label: 'Sign-ups', value: num(current.signups), previous: num(previous.signups) }];
  if (current.active != null) rows.push({ label: 'People active this week', value: num(current.active), previous: num(previous.active) });
  if (current.onboarded != null) rows.push({ label: 'Finished onboarding', value: num(current.onboarded), previous: num(previous.onboarded) });
  section.blocks.push({ kind: 'stats', rows });

  if (!day15) {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'Day 15 choices are not available from this source.' });
  } else if (!day15.reached) {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'Nobody reached day 15 (the end of the 14 free days) this week.' });
  } else {
    const picked = Object.values(day15.choices || {}).reduce((sum, n) => sum + n, 0);
    const noPick = Math.max(0, day15.reached - picked - (day15.subscribed || 0));
    const parts = [];
    if (day15.subscribed) parts.push(`${day15.subscribed} subscribed`);
    if (picked) parts.push(`${picked} picked one free thing (${choiceSummary(day15.choices)})`);
    if (noPick) parts.push(`${noPick} made no pick and keep Movies and TV`);
    section.blocks.push({
      kind: 'note',
      tone: 'plain',
      text: `${plural(day15.reached, 'person', 'people')} reached day 15 this week: ${parts.join(', ')}.`,
    });
  }
  if (people.data.caveat) section.blocks.push({ kind: 'note', tone: 'quiet', text: people.data.caveat });
  return section;
};

// ── 3. What went out ────────────────────────────────────────────────────────

const CHANNEL = { twitter: 'X', x: 'X', instagram: 'Instagram', threads: 'Threads' };
export const channelName = (service) => CHANNEL[service] || service || 'Unknown channel';

/** "120 views, 4 likes" from a metrics map. Zeros are left out. */
export const metricSummary = (metrics) => {
  const order = [['views', 'view'], ['reach', 'reached', 'reached'], ['reactions', 'like'], ['comments', 'comment'], ['reposts', 'repost'], ['shares', 'share'], ['saves', 'save']];
  const parts = [];
  for (const [key, one, many] of order) {
    const n = Math.round(Number(metrics?.[key] || 0));
    if (n > 0) parts.push(`${num(n)} ${n === 1 ? one : (many || `${one}s`)}`);
  }
  return parts.join(', ');
};

/**
 * Why a piece did not go out, in plain words. `error` is whatever the pipeline
 * saved on the row; without one the status is the only evidence.
 */
export const dropReason = (row) => {
  const error = String(row?.error || '').trim();
  if (error) return clip(error, 160);
  if (row?.status === 'planned') return 'No copy passed the copy checks before its day.';
  if (row?.status === 'failed') return 'Its card images could not be made.';
  if (row?.status === 'skipped') return 'Its day had passed before it could be scheduled.';
  return 'It did not finish before its day.';
};

const POST_KIND = {
  trending: 'Trending chart', upcoming: 'New releases', watch_tonight: 'What to watch tonight', countdown: 'Countdown',
  trailer: 'Trailer', now_streaming: 'Now streaming', hidden_gem: 'Hidden gem', on_this_day: 'On this day',
  question: 'Question', guide: 'Guide',
};
const postLabel = (post) => post?.title || `${POST_KIND[post?.post_type] || post?.post_type || 'Post'} (${String(post?.scheduled_for || '').slice(0, 10)})`;

/** A readable stand-in for an article's title when only its address is known. */
export const titleFromSlug = (slug) => {
  const words = String(slug || '').replace(/-\d{4}-\d{2}-\d{2}$/, '').replace(/-/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Article';
};

/**
 * Pieces a quality gate stopped, from the week's marketing_posts rows.
 * A whole post that never rendered is one line. A single channel that was
 * skipped or failed is one line too.
 *
 * @param {object[]} posts rows scheduled inside the week, with `publications`
 * @param {Date} now
 */
export const droppedPieces = (posts, now) => {
  const out = [];
  for (const post of posts || []) {
    const due = new Date(post.scheduled_for) <= now;
    if (due && ['planned', 'copy_ready', 'generated', 'failed'].includes(post.status)) {
      out.push({ what: postLabel(post), why: dropReason(post) });
      continue;
    }
    for (const pub of post.publications || []) {
      if (pub.status === 'skipped' || pub.status === 'failed') {
        out.push({ what: `${postLabel(post)}, ${channelName(pub.platform)} post`, why: dropReason(pub) });
      }
    }
  }
  return out;
};

/**
 * @param {object} input
 *   posts:  source result; data { current: rows, previous: rows } of marketing_posts
 *   buffer: source result; data { current: sentPosts, previous: sentPosts }
 *   views:  source result; data { [slug]: pageViews }
 *   now:    Date
 */
export const wentOutSection = ({ posts, buffer, views, now }) => {
  const section = { id: 'went-out', title: 'What went out', source: 'Plot database, Buffer, PostHog', blocks: [] };
  const live = (rows) => (rows || []).filter((p) => p.slug && ['approved', 'published', 'partially_published'].includes(p.status) && new Date(p.scheduled_for) <= now);

  const stats = [];
  if (posts?.ok) stats.push({ label: 'Articles published', value: num(live(posts.data.current).length), previous: num(live(posts.data.previous).length) });
  if (buffer?.ok) stats.push({ label: 'Social posts sent', value: num(buffer.data.current.length), previous: num(buffer.data.previous.length) });
  if (stats.length) section.blocks.push({ kind: 'stats', rows: stats });

  if (!posts?.ok) {
    section.blocks.push(unavailable(posts, 'the list of articles'));
  } else {
    const articles = live(posts.data.current);
    const viewsNote = views?.ok ? null : (views?.notConnected ? 'Page views are not connected yet.' : 'Page views could not be loaded this week.');
    section.blocks.push(articles.length ? {
      kind: 'list',
      heading: 'Articles',
      items: articles.map((post) => ({
        text: post.title || postLabel(post),
        href: post.url,
        meta: views?.ok ? plural(views.data[post.slug] || 0, 'page view') : null,
      })),
      footnote: viewsNote,
    } : { kind: 'note', tone: 'quiet', text: 'No articles were published this week.' });
    const mostRead = views?.ok ? Object.entries(views.data).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3) : [];
    if (mostRead.length) {
      section.blocks.push({
        kind: 'list',
        heading: 'Most read on What\'s On this week, any age',
        items: mostRead.map(([slug, n]) => ({
          text: articles.find((a) => a.slug === slug)?.title || titleFromSlug(slug),
          href: `https://theplot.tv/whats-on/${slug}`,
          meta: plural(n, 'page view'),
        })),
      });
    }
  }

  if (!buffer?.ok) {
    section.blocks.push(unavailable(buffer, 'Buffer'));
  } else if (buffer.data.current.length) {
    section.blocks.push({
      kind: 'list',
      heading: 'Social posts',
      items: buffer.data.current.map((post) => ({
        text: clip(post.text, 110),
        href: post.url || null,
        meta: [channelName(post.service), metricSummary(post.metrics) || 'no numbers yet'].join(' · '),
      })),
    });
  } else {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'No social posts were sent this week.' });
  }

  if (posts?.ok) {
    const dropped = droppedPieces(posts.data.current, now);
    section.blocks.push(dropped.length ? {
      kind: 'list',
      heading: `Dropped by a quality check (${dropped.length})`,
      items: dropped.slice(0, 10).map((d) => ({ text: d.what, detail: d.why })),
      more: dropped.length > 10 ? { text: `and ${dropped.length - 10} more` } : null,
    } : { kind: 'note', tone: 'quiet', text: 'Nothing was dropped by a quality check.' });
  }
  return section;
};

// ── 4. Replies to make ──────────────────────────────────────────────────────

/**
 * @param {object} input
 *   comments: source result; data [{ id, service, author, text, url, kind }]
 *   drafts:   source result; data { [id]: 'suggested reply' }
 */
export const repliesSection = ({ comments, drafts }) => {
  const section = { id: 'replies', title: 'Replies to make', source: 'Buffer', blocks: [] };
  if (!comments?.ok) {
    section.blocks.push(unavailable(comments, 'comments and mentions on X, Instagram and Threads'));
    return section;
  }
  const waiting = comments.data || [];
  if (!waiting.length) {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'No comments or mentions are waiting for a reply.' });
    return section;
  }
  const suggestions = drafts?.ok ? drafts.data : {};
  section.blocks.push({
    kind: 'list',
    items: waiting.slice(0, 15).map((c) => ({
      text: `${c.author ? `@${String(c.author).replace(/^@/, '')}` : 'Someone'} on ${channelName(c.service)}: “${clip(c.text, 160)}”`,
      detail: suggestions[c.id] ? `Suggested reply: ${suggestions[c.id]}` : 'No suggested reply yet. The Monday batch writes them.',
      links: c.url ? [{ label: 'Open to reply', href: c.url }] : [],
    })),
    more: waiting.length > 15 ? { text: `and ${waiting.length - 15} more in Buffer`, href: 'https://publish.buffer.com' } : null,
  });
  if (drafts && !drafts.ok) section.blocks.push({ kind: 'note', tone: 'quiet', text: 'Suggested replies could not be loaded this week.' });
  return section;
};

// ── 5. What changed in the product ──────────────────────────────────────────

const TITLE = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/;

/** Which of the three groups a merged pull request belongs to, from its title. */
export const prGroup = (title) => {
  const type = TITLE.exec(String(title || ''))?.[1]?.toLowerCase();
  if (type === 'fix') return 'fixed';
  if (type === 'feat' || type === 'perf') return 'improved';
  return 'behind';
};

const stripMarkdown = (text) => String(text)
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/[*_`]+/g, '')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * The first sentence of `text`, plus the second when the first is shorter
 * than `min`. A full stop only ends a sentence when a space or the end
 * follows it, so "billing.md" and "v1.9.0" stay in one piece.
 */
export const leadingSentences = (text, min = 60) => {
  const END = /[.!?](?=\s|$)/g;
  let match;
  while ((match = END.exec(text))) {
    const end = match.index + 1;
    if (end >= min || end === text.length) return text.slice(0, end).trim();
  }
  return text.trim();
};

/**
 * The pull request in one plain line: the first real paragraph of its body
 * (AGENTS.md asks for a plain-English opening), cut to one or two sentences.
 * Falls back to the title without its prefix.
 */
export const prSummary = (pr) => {
  const paragraphs = String(pr?.body || '').replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split(/\n\s*\n/);
  for (const raw of paragraphs) {
    const first = raw.trim();
    if (!first || /^(#|[-*] |\d+\. |\||```|>|🤖)/.test(first)) continue;
    // "In plain words:" is how many pull requests open. It is not content.
    const text = stripMarkdown(first).replace(/^in plain (words|english)\s*[:.,]?\s*/i, '');
    if (text.length < 20) continue;
    const line = leadingSentences(text, 60);
    return clip(line.charAt(0).toUpperCase() + line.slice(1), 220);
  }
  const bare = TITLE.exec(String(pr?.title || ''))?.[4] || pr?.title || '';
  return bare ? bare.charAt(0).toUpperCase() + bare.slice(1) : 'No description.';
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
    const said = (word) => alt.includes(word) || lead.lastIndexOf(word) > -1;
    let label = null;
    if (alt.includes('before')) label = 'before';
    else if (alt.includes('after')) label = 'after';
    else if (said('before') || said('after')) label = lead.lastIndexOf('after') > lead.lastIndexOf('before') ? 'after' : 'before';
    if (label && !links.some((l) => l.href === href)) links.push({ label, href });
  }
  return links.slice(0, 4);
};

const isDependencyBump = (pr) => /dependabot|renovate/i.test(pr?.author || '') || /^chore\(deps/i.test(pr?.title || '');

/**
 * @param {object} github source result; data { prs: [{ number, title, url, body, author }], listUrl }
 */
export const productSection = (github) => {
  const section = { id: 'product', title: 'What changed in the product', source: 'GitHub', blocks: [] };
  if (!github?.ok) {
    section.blocks.push(unavailable(github, 'the list of merged changes'));
    return section;
  }
  const { prs = [], listUrl } = github.data;
  if (!prs.length) {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'Nothing was merged this week.' });
    return section;
  }
  const bumps = prs.filter(isDependencyBump);
  const groups = { fixed: [], improved: [], behind: [] };
  for (const pr of prs) if (!isDependencyBump(pr)) groups[prGroup(pr.title)].push(pr);

  const block = (heading, list, cap) => {
    if (!list.length) return;
    section.blocks.push({
      kind: 'list',
      heading: `${heading} (${list.length})`,
      items: list.slice(0, cap).map((pr) => ({
        text: prSummary(pr),
        links: [{ label: `#${pr.number}`, href: pr.url }, ...prScreenshots(pr.body)],
      })),
      more: list.length > cap ? { text: `and ${list.length - cap} more`, href: listUrl } : null,
    });
  };
  block('Fixed', groups.fixed, 12);
  block('Improved', groups.improved, 12);
  block('Behind the scenes', groups.behind, 6);
  if (bumps.length) section.blocks.push({ kind: 'note', tone: 'quiet', text: `${plural(bumps.length, 'routine update')} to the code Plot is built on also went in.` });
  return section;
};

// ── 6. Health ───────────────────────────────────────────────────────────────

const megabytes = (bytes) => `${Math.round(Number(bytes || 0) / (1024 * 1024)).toLocaleString('en-US')} MB`;

/**
 * Failed runs of the jobs that keep Plot running, one line per job. Failed
 * checks on a pull request are counted, not listed: a red check on work in
 * progress is the check doing its job.
 *
 * @param {object[]} runs [{ workflow, event, conclusion, createdAt, url, switchedOff }], any order
 */
export const summarizeFailures = (runs) => {
  const byWorkflow = new Map();
  let prFailures = 0;
  for (const run of [...(runs || [])].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) {
    // 'dynamic' is GitHub's own work (Dependabot updates, its code scan), not
    // one of Plot's jobs.
    if (run.event === 'dynamic') continue;
    if (run.event === 'pull_request' || run.event === 'pull_request_target') {
      if (run.conclusion === 'failure') prFailures += 1;
      continue;
    }
    if (!['success', 'failure', 'timed_out'].includes(run.conclusion)) continue;
    const entry = byWorkflow.get(run.workflow) || { workflow: run.workflow, failed: 0, lastFailureUrl: null, latest: null, off: false };
    if (run.conclusion !== 'success') { entry.failed += 1; entry.lastFailureUrl = run.url; }
    entry.latest = run.conclusion;
    entry.off = !!run.switchedOff;
    byWorkflow.set(run.workflow, entry);
  }
  const jobs = [...byWorkflow.values()].filter((e) => e.failed).map((e) => ({
    workflow: e.workflow,
    failed: e.failed,
    url: e.lastFailureUrl,
    recovered: e.latest === 'success',
    switchedOff: e.off,
  })).sort((a, b) => Number(a.recovered || a.switchedOff) - Number(b.recovered || b.switchedOff) || b.failed - a.failed);
  return { jobs, prFailures };
};

/**
 * @param {object} input
 *   runs:      source result; data { week: runs[], minutesThisMonth, monthLabel }
 *   incidents: source result; data [{ title, url, open }]
 *   database:  source result; data { bytes, limitBytes }
 *   minutesTarget: number
 */
export const healthSection = ({ runs, incidents, database, minutesTarget = 2000 }) => {
  const section = { id: 'health', title: 'Health', source: 'GitHub, Supabase', blocks: [] };

  if (!runs?.ok) {
    section.blocks.push(unavailable(runs, 'the list of automated jobs'));
  } else {
    const { jobs, prFailures } = summarizeFailures(runs.data.week);
    if (jobs.length) {
      section.blocks.push({
        kind: 'list',
        heading: 'Automated jobs that failed',
        items: jobs.slice(0, 8).map((job) => ({
          text: `${job.workflow}: failed ${job.failed === 1 ? 'once' : `${job.failed} times`}`,
          detail: job.switchedOff
            ? 'This job is switched off now, so it cannot fail again.'
            : job.recovered
              ? 'It did not matter: the most recent run worked.'
              : 'Still failing: its most recent run failed too.',
          links: job.url ? [{ label: 'Open the run', href: job.url }] : [],
        })),
        more: jobs.length > 8 ? { text: `and ${jobs.length - 8} more, all working again` } : null,
      });
    } else {
      section.blocks.push({ kind: 'note', tone: 'quiet', text: 'No automated job failed this week.' });
    }
    if (prFailures) section.blocks.push({ kind: 'note', tone: 'quiet', text: `${plural(prFailures, 'check')} failed on changes that were still being worked on. That is the checks doing their job.` });
  }

  if (!incidents?.ok) {
    section.blocks.push(unavailable(incidents, 'the list of urgent alerts'));
  } else if (incidents.data.length) {
    const restarts = incidents.data.filter((i) => /restart/i.test(i.title)).length;
    section.blocks.push({
      kind: 'list',
      heading: `Urgent alerts (${incidents.data.length})${restarts ? `, including ${plural(restarts, 'database restart')}` : ''}`,
      items: incidents.data.slice(0, 8).map((i) => ({
        text: clip(i.title, 120),
        detail: i.open ? 'Still open.' : 'Closed.',
        links: [{ label: 'Open', href: i.url }],
      })),
      more: incidents.data.length > 8 ? { text: `and ${incidents.data.length - 8} more` } : null,
    });
  } else {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'No urgent alerts and no database restarts this week.' });
  }

  const rows = [];
  if (runs?.ok && runs.data.minutesThisMonth != null) {
    const used = Math.round(runs.data.minutesThisMonth);
    rows.push({
      label: `GitHub Actions minutes in ${runs.data.monthLabel}`,
      value: `about ${num(used)} of ${num(minutesTarget)}`,
      note: used > minutesTarget ? 'Over the target.' : 'Inside the target.',
    });
  }
  if (database?.ok) {
    rows.push({
      label: 'Database size',
      value: database.data.limitBytes ? `${megabytes(database.data.bytes)} of ${megabytes(database.data.limitBytes)}` : megabytes(database.data.bytes),
    });
  }
  if (rows.length) section.blocks.push({ kind: 'stats', rows });
  if (runs?.ok && runs.data.minutesThisMonth != null) {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'Minutes are an estimate from how long each job ran, with Mac jobs counted ten times. Nothing is billed while the code is public.' });
  }
  if (database && !database.ok) section.blocks.push(unavailable(database, 'the database size'));
  return section;
};

// ── 7. Needs you ────────────────────────────────────────────────────────────

/**
 * @param {object} linear source result; data { items: [{ title, url }], boardUrl }
 */
export const needsYouSection = (linear) => {
  const section = { id: 'needs-you', title: 'Needs you', source: 'Linear', blocks: [] };
  if (!linear?.ok) {
    section.blocks.push(unavailable(linear, 'Linear tickets labelled Review'));
    return section;
  }
  const items = linear.data.items || [];
  if (!items.length) {
    section.blocks.push({ kind: 'note', tone: 'quiet', text: 'Nothing needs you this week.' });
    return section;
  }
  section.blocks.push({
    kind: 'list',
    items: items.slice(0, 5).map((item) => ({ text: clip(item.title, 140), href: item.url })),
    more: items.length > 5 ? { text: `and ${items.length - 5} more labelled Review`, href: linear.data.boardUrl } : null,
  });
  return section;
};
