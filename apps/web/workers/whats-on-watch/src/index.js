/**
 * What's On watch: every 30 minutes, load theplot.tv/whats-on the way a reader
 * does and email when it stops showing articles, then again when it recovers.
 *
 * WHY: on 2026-11-06 the page showed its empty state for about an hour and
 * nothing alerted (fixed in #1463). A GitHub workflow (whats-on-health.yml)
 * was the first watcher, but GitHub ran its 30-minute schedule once in 11.5
 * hours and Cloudflare challenged its runners on most attempts. Cloudflare's
 * cron fires on time, so this is the only watcher; the workflow was removed on
 * 2026-12-18.
 *
 * "Broken" is decided by classifyWhatsOn from scripts/lib/whatsOnHealth.mjs.
 *
 * One email per change, not one per run. The last state is kept in KV, so an
 * outage sends one urgent email when it starts and one when it clears
 * (supabase/functions/_shared/urgentEmail.js). `decide` still marks a reminder
 * every REMIND_HOURS, and a "blind" alert when Cloudflare has refused every
 * attempt for BLIND_HOURS; since 2026-12-22 those are logged and stored, not
 * emailed. A run where Cloudflare refused every attempt ("blocked") says
 * nothing about the page and leaves the state alone.
 */
import { classifyWhatsOn } from '../../../../../scripts/lib/whatsOnHealth.mjs';
import { sendUrgentEmail, urgentEmail } from '../../../../../supabase/functions/_shared/urgentEmail.js';

const STATE_KEY = 'state';
const HOUR = 36e5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function attempt(url) {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'plot-whats-on-watch' },
      signal: AbortSignal.timeout(30_000),
    });
    const cache = res.headers.get('x-plot-cache');
    const edge = { fromPlot: cache !== null, mitigated: res.headers.get('cf-mitigated') };
    return { ...classifyWhatsOn(res.status, await res.text(), edge), status: res.status };
  } catch (err) {
    return { ok: false, reason: `request failed: ${err?.message || err}`, posters: 0 };
  }
}

/**
 * Up to `attempts` reads, `waitMs` apart. Healthy if any read a good page;
 * broken if one read a bad page and none read a good one; blocked if every
 * attempt was refused.
 */
export async function probe(url, { attempts, waitMs }, read = attempt, wait = sleep) {
  let lastBroken = null;
  let last = null;
  for (let i = 1; i <= attempts; i++) {
    last = await read(url);
    if (last.ok) return { state: 'healthy', reason: last.reason, attempts: i };
    if (!last.blocked) lastBroken = last;
    if (i < attempts) await wait(waitMs);
  }
  const final = lastBroken || last;
  return { state: final.blocked ? 'blocked' : 'broken', reason: final.reason, attempts };
}

/**
 * Pure transition: given the stored state and this run's verdict, what to
 * store and which email (if any) to send. Exported for tests.
 *
 * @param {{ state: 'healthy'|'broken', since?: number, lastAlertAt?: number, blockedSince?: number|null } | null} prev
 * @param {{ state: 'healthy'|'broken'|'blocked', reason: string }} verdict
 * @param {{ now: number, remindHours: number, blindHours: number, recoverAfter?: number }} opts
 *   recoverAfter: healthy runs in a row needed before 'recovered' (default 1).
 *   Going down already needs two failed reads, so without this a service that
 *   fails on and off could send a down/recovered pair every other run.
 * @returns {{ next: object, email: null | { kind: 'down'|'reminder'|'recovered'|'blind', reason: string, since?: number } }}
 */
export function decide(prev, verdict, { now, remindHours, blindHours, recoverAfter = 1 }) {
  const base = prev || { state: 'healthy', since: now, lastAlertAt: null, blockedSince: null };

  if (verdict.state === 'blocked') {
    const blockedSince = base.blockedSince ?? now;
    const next = { ...base, blockedSince };
    const blindFor = now - blockedSince;
    if (blindFor >= blindHours * HOUR && !base.blindAlerted) {
      return { next: { ...next, blindAlerted: true }, email: { kind: 'blind', reason: verdict.reason, since: blockedSince } };
    }
    return { next, email: null };
  }

  // The watcher can see again, so any blindness is over.
  const seen = { ...base, blockedSince: null, blindAlerted: false };

  if (verdict.state === 'broken') {
    if (base.state !== 'broken') {
      return {
        next: { ...seen, state: 'broken', since: now, lastAlertAt: now, reason: verdict.reason, healthyRuns: 0 },
        email: { kind: 'down', reason: verdict.reason, since: now },
      };
    }
    if (now - (base.lastAlertAt ?? base.since) >= remindHours * HOUR) {
      return {
        next: { ...seen, lastAlertAt: now, reason: verdict.reason, healthyRuns: 0 },
        email: { kind: 'reminder', reason: verdict.reason, since: base.since },
      };
    }
    return { next: { ...seen, reason: verdict.reason, healthyRuns: 0 }, email: null };
  }

  // healthy
  if (base.state === 'broken') {
    const healthyRuns = (base.healthyRuns ?? 0) + 1;
    // Still counted as down until it has stayed up long enough.
    if (healthyRuns < recoverAfter) return { next: { ...seen, healthyRuns }, email: null };
    return {
      next: { ...seen, state: 'healthy', since: now, lastAlertAt: null, reason: verdict.reason, healthyRuns: 0 },
      email: { kind: 'recovered', reason: verdict.reason, since: base.since },
    };
  }
  return { next: { ...seen, state: 'healthy', reason: verdict.reason }, email: null };
}

const duration = (ms) => {
  const mins = Math.max(1, Math.round(ms / 60_000));
  return mins < 90 ? `${mins} minutes` : `${(mins / 60).toFixed(1)} hours`;
};

/**
 * The urgent email for one alert, as the plain-text parts urgentEmail() takes,
 * or null when the alert must stay silent. Urgent: the page stopped showing
 * articles to visitors, and the page came back. Silent: reminders while it
 * lasts (she has been told) and a watcher that cannot see ("blind"); both are
 * still logged and stored. Exported for tests.
 */
export function urgentParts(email, { url, now }) {
  const page = String(url || '').replace(/^https?:\/\//, '');
  switch (email.kind) {
    case 'down':
      return {
        headline: "the What's On page is not showing articles",
        happened: `${page} is not showing any articles to visitors. It stayed that way across several tries a minute apart.`,
        users: 'Yes, anyone who visits that page sees an empty or error page. The app itself is not affected.',
        todo:
          'Nothing yet. You will get one email when the page is back. If that email has not arrived within two hours, ' +
          'ask an agent to look and forward them this email.',
        detail:
          `${email.reason}. A 503 "briefly unavailable" page means a database read is failing (Supabase status, marketing-feed logs). ` +
          'The empty state on a 200 means the read worked but found no visible posts (marketing_posts). ' +
          'Posters on the backend but not on the site means a stale cached copy, which expires within the hour.',
        link: url,
        linkLabel: 'Open the page',
      };
    case 'recovered':
      return {
        headline: "the What's On page is showing articles again",
        happened: `${page} is showing articles again. It was not showing them for about ${duration(now - email.since)}.`,
        users: 'Not any more.',
        automatic: 'Nothing more.',
        detail: email.reason,
      };
    case 'test':
      return {
        headline: "this is only a test (What's On watcher)",
        happened: "Someone asked the What's On watcher to send a test email. Nothing is wrong.",
        users: 'No.',
        automatic: 'Nothing. Real urgent emails arrive from this address, laid out like this one.',
      };
    case 'reminder':
    case 'blind':
      return null;
    default:
      throw new Error(`unknown email kind ${email.kind}`);
  }
}

/** Subject and body for an alert, or null when it is not urgent. Exported for tests. */
export function emailContent(email, opts) {
  const parts = urgentParts(email, opts);
  return parts ? urgentEmail(parts) : null;
}

/** One urgent email through Resend, from the parts above. */
function send(env, parts) {
  return sendUrgentEmail({ apiKey: env.RESEND_API_KEY, from: env.ALERT_FROM, to: env.ALERT_EMAIL }, parts);
}

async function run(env) {
  const now = Date.now();
  const verdict = await probe(env.URL, {
    attempts: Number(env.ATTEMPTS ?? 3),
    waitMs: Number(env.WAIT_SECONDS ?? 60) * 1000,
  });
  const prev = await env.STATE.get(STATE_KEY, 'json');
  const { next, email } = decide(prev, verdict, {
    now,
    remindHours: Number(env.REMIND_HOURS ?? 6),
    blindHours: Number(env.BLIND_HOURS ?? 12),
  });

  let alert = null;
  const parts = email ? urgentParts(email, { url: env.URL, now }) : null;
  if (parts) {
    alert = await send(env, parts);
    // If the email did not go out, keep the old state so the next run tries
    // again rather than recording an alarm nobody received.
    if (!alert.sent) return { verdict, email: email.kind, alert, stored: false };
  } else if (email) {
    // A reminder or a blind watcher: not urgent, so logged and stored only.
    console.log(`what's on watch: ${email.kind}, not urgent, so no email:`, email.reason);
  }
  if (JSON.stringify(next) !== JSON.stringify(prev)) await env.STATE.put(STATE_KEY, JSON.stringify(next));
  return { verdict, email: email?.kind ?? null, alert, stored: true };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      run(env).then((r) => {
        // Logged every run so `wrangler tail` shows the watcher is alive.
        console.log("what's on watch:", JSON.stringify(r));
      }),
    );
  },

  /**
   * Manual endpoint, gated by WATCH_TOKEN (404 without it, so the workers.dev
   * URL reveals nothing). GET runs a check now; ?test-email=1 only sends a
   * test email, to prove the alert path reaches the inbox.
   */
  async fetch(request, env) {
    const expected = env.WATCH_TOKEN;
    if (!expected || request.headers.get('x-watch-token') !== expected) {
      return new Response('Not found', { status: 404 });
    }
    const url = new URL(request.url);
    if (url.searchParams.get('test-email') === '1') {
      return Response.json(await send(env, urgentParts({ kind: 'test' }, { url: env.URL, now: Date.now() })));
    }
    const result = await run(env);
    return Response.json(result, { status: result.verdict.state === 'broken' ? 503 : 200 });
  },
};
