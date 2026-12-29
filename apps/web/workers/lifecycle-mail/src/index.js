/**
 * Lifecycle mail: once a day, send each new Plot account the email for the day
 * it is on (welcome, day 2, day 7, three days left, free plan starts, day 30).
 * The welcome is normally sent at signup by supabase/functions/notify-signup;
 * the welcome step here only covers a signup where that send failed.
 *
 * It reads the Brevo "PLOT App Users" list, works out how many days ago each
 * contact signed up, and sends that day's Brevo template. It never touches
 * Supabase: the whole point is a lifecycle that adds no database load.
 *
 * What makes it safe to leave running:
 *   - OFF by default. LIFECYCLE_SEND_ENABLED must be exactly "true" to send.
 *   - LIFECYCLE_DRY_RUN = "true" reads Brevo and logs who would get what,
 *     and sends nothing, whatever the switch says.
 *   - Only contacts created on or after LIFECYCLE_GO_LIVE are eligible, so
 *     switching it on never mails the existing accounts.
 *   - Each send is recorded on the contact (LIFECYCLE_SENT) straight after it
 *     succeeds, so a rerun or a second firing cannot send it twice. If that
 *     record cannot be written the run stops, because carrying on would risk
 *     more unrecorded sends.
 *   - A cap per run, well under Brevo's 300 emails a day.
 *   - Every email carries a signed Unsubscribe link and a one-click
 *     List-Unsubscribe header (supabase/functions/_shared/emailUnsubscribe.js
 *     at the repo root). Without EMAIL_PREFS_SECRET there is no link, so
 *     a send run stops before the first email. Someone who unsubscribed, or
 *     said no at sign-up or in Settings, has LIFECYCLE_EMAILS = false and
 *     gets nothing after the welcome (src/plan.js).
 *
 * The rules themselves live in src/plan.js. A run that fails sends no email:
 * it is not on the urgent list (docs/ops/monitoring.md). It logs
 * "LIFECYCLE MAIL run failed" with each problem, and tomorrow's run picks up
 * anyone who was missed. The Premium welcome is not sent here: stripe-webhook
 * sends it when a subscription starts.
 */
import { brevoClient } from './brevo.js';
import { maskEmail, planRun, withSent } from './plan.js';
import { SENT_ATTRIBUTE, STEPS } from './steps.js';
import { LIFECYCLE_PREF_ATTRIBUTE, UNSUBSCRIBE_PARAM, unsubscribeLinks } from '../../../../../supabase/functions/_shared/emailUnsubscribe.js';

const PAGE_SIZE = 500;
// 20 pages is 10,000 contacts. Past that this needs a different design (and a
// paid Brevo plan), so stop and say so rather than read forever.
const MAX_PAGES = 20;
// Each send is two requests (the email, then the record), plus one spare for
// the record's retry.
const REQUESTS_PER_SEND = 3;
const MAX_SEND_FAILURES = 3;

const isOn = (value) => String(value ?? '').trim().toLowerCase() === 'true';

/** A whole number from a var, or the fallback when it is missing or nonsense. */
function wholeNumber(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/**
 * The run's settings, read from the Worker's vars. Exported for tests.
 * @param {Record<string, unknown>} env
 */
export function settings(env) {
  const dryRun = isOn(env.LIFECYCLE_DRY_RUN);
  return {
    // Dry run wins: with both set, nothing is sent.
    mode: dryRun ? 'dry-run' : isOn(env.LIFECYCLE_SEND_ENABLED) ? 'send' : 'off',
    goLive: Date.parse(String(env.LIFECYCLE_GO_LIVE ?? '')),
    // When the 14 days begin for anyone who signed up before it (free_type_rule.starts_at).
    trialStart: Date.parse(String(env.LIFECYCLE_TRIAL_START ?? '')),
    listId: wholeNumber(env.BREVO_LIST_ID, 0),
    maxSends: wholeNumber(env.MAX_SENDS_PER_RUN, 20),
    requestBudget: wholeNumber(env.REQUEST_BUDGET, 45),
    prefsUrl: String(env.EMAIL_PREFS_URL ?? '').trim(),
    appUrl: String(env.APP_URL ?? '').trim(),
  };
}

/**
 * One run. Returns a summary; throws only for a problem that stops the run
 * before it can plan (bad settings, Brevo not answering).
 * @param {Record<string, any>} env
 * @param {{ now?: number, fetchImpl?: typeof fetch, forceDryRun?: boolean, log?: (line: string) => void }} [options]
 */
export async function run(env, { now = Date.now(), fetchImpl = fetch, forceDryRun = false, log = console.log } = {}) {
  const config = settings(env);
  const mode = forceDryRun ? 'dry-run' : config.mode;
  if (mode === 'off') return { mode, ok: true, sent: 0 };

  if (!env.BREVO_API_KEY) throw new Error('BREVO_API_KEY is not set on this Worker.');
  if (!config.listId) throw new Error('BREVO_LIST_ID is not set.');
  if (!Number.isFinite(config.goLive)) throw new Error('LIFECYCLE_GO_LIVE is not a date, so nobody is eligible.');

  const brevo = brevoClient({ apiKey: env.BREVO_API_KEY, fetchImpl });

  if (mode === 'send') {
    // Every email needs its Unsubscribe link. No secret, no link, no email.
    if (!env.EMAIL_PREFS_SECRET) throw new Error('EMAIL_PREFS_SECRET is not set, so no email could carry an Unsubscribe link. Nothing was sent.');
    if (!config.prefsUrl || !config.appUrl) throw new Error('EMAIL_PREFS_URL or APP_URL is not set. Nothing was sent.');

    // Brevo accepts a write to an attribute that does not exist and stores
    // nothing. Without the record every send would repeat tomorrow, and
    // without the preference an opt-out would be lost, so check both before
    // the first send.
    const names = await brevo.attributeNames();
    for (const name of [SENT_ATTRIBUTE, LIFECYCLE_PREF_ATTRIBUTE]) {
      if (!names.has(name)) throw new Error(`The ${name} contact attribute does not exist in Brevo. Nothing was sent.`);
    }
  }

  const contacts = [];
  for (let page = 0; ; page += 1) {
    if (page >= MAX_PAGES) throw new Error(`The Brevo list has more than ${MAX_PAGES * PAGE_SIZE} contacts. Nothing was sent.`);
    const { contacts: batch, count } = await brevo.listPage(config.listId, { limit: PAGE_SIZE, offset: page * PAGE_SIZE });
    contacts.push(...batch);
    if (batch.length < PAGE_SIZE || contacts.length >= count) break;
  }

  const plan = planRun(contacts, { now, goLive: config.goLive, trialStart: config.trialStart, steps: STEPS, maxSends: config.maxSends, sentAttribute: SENT_ATTRIBUTE });
  const summary = {
    mode,
    ok: true,
    contacts: contacts.length,
    due: plan.sends.length + plan.deferred,
    sent: 0,
    // How many were due and left for tomorrow, by the cap or the request budget.
    deferred: plan.deferred,
    capHit: plan.deferred > 0,
    skipped: plan.skipped,
    /** @type {Record<string, number>} */
    bySteps: {},
    /** @type {string[]} */
    errors: [],
  };

  if (mode === 'dry-run') {
    for (const { contact, step } of plan.sends) {
      log(`lifecycle-mail dry run: contact ${contact.id} (${maskEmail(contact.email)}) would get "${step.key}"`);
      summary.bySteps[step.key] = (summary.bySteps[step.key] ?? 0) + 1;
    }
    return summary;
  }

  let failures = 0;
  for (let i = 0; i < plan.sends.length; i += 1) {
    const { contact, step } = plan.sends[i];
    if (brevo.requests + REQUESTS_PER_SEND > config.requestBudget) {
      summary.deferred += plan.sends.length - i;
      summary.capHit = true;
      break;
    }
    try {
      const links = await unsubscribeLinks({ secret: env.EMAIL_PREFS_SECRET, email: contact.email, functionUrl: config.prefsUrl, appUrl: config.appUrl });
      await brevo.sendTemplate({
        templateId: step.templateId,
        email: contact.email,
        tag: `lifecycle_${step.key}`,
        params: { [UNSUBSCRIBE_PARAM]: links.pageUrl },
        headers: links.headers,
      });
    } catch (error) {
      // Not sent, not recorded: tomorrow's run tries again while the grace lasts.
      summary.errors.push(`"${step.key}" to contact ${contact.id}: ${error.message}`);
      failures += 1;
      if (failures >= MAX_SEND_FAILURES) {
        summary.errors.push(`Stopped after ${failures} failed sends.`);
        break;
      }
      continue;
    }
    summary.sent += 1;
    summary.bySteps[step.key] = (summary.bySteps[step.key] ?? 0) + 1;

    const value = withSent(contact.attributes?.[SENT_ATTRIBUTE], step.key);
    try {
      await brevo.setAttributes(contact.email, { [SENT_ATTRIBUTE]: value });
    } catch {
      try {
        await brevo.setAttributes(contact.email, { [SENT_ATTRIBUTE]: value });
      } catch (error) {
        // The email went out and Brevo does not know. Stop here: that one
        // person may get this email again tomorrow, and carrying on could
        // make it many people.
        summary.errors.push(`"${step.key}" was sent to contact ${contact.id} but could not be recorded (${error.message}). They may receive it again. Stopped the run.`);
        break;
      }
    }
  }

  if (summary.capHit) {
    log(`lifecycle-mail: the cap was hit. ${summary.deferred} due email(s) were left for the next run.`);
  }
  summary.ok = summary.errors.length === 0;
  return summary;
}

/**
 * The scheduled path: run, and log the summary either way. A failed run logs
 * each problem as an error and emails nobody. The usual causes are an expired
 * Brevo key or a Brevo template that was switched off; the runbook is
 * docs/ops/gtm-automations.md, section 11. Exported for tests.
 */
export async function runAndReport(env, options = {}) {
  let summary;
  try {
    summary = await run(env, options);
  } catch (error) {
    summary = { mode: settings(env).mode, ok: false, sent: 0, errors: [error instanceof Error ? error.message : String(error)] };
  }
  console.log('lifecycle-mail:', JSON.stringify(summary));
  if (!summary.ok) console.error('LIFECYCLE MAIL run failed:', JSON.stringify(summary.errors));
  return summary;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runAndReport(env));
  },

  /**
   * Manual check, gated by a shared token (404 without it). It never sends a
   * lifecycle email: it answers with what a run would do right now.
   */
  async fetch(request, env) {
    const expected = env.LIFECYCLE_TOKEN;
    if (!expected || request.headers.get('x-lifecycle-token') !== expected) {
      return new Response('Not found', { status: 404 });
    }
    try {
      const lines = [];
      const summary = await run(env, { forceDryRun: true, log: (line) => lines.push(line) });
      return Response.json({ configuredMode: settings(env).mode, ...summary, wouldSend: lines });
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 503 });
    }
  },
};
