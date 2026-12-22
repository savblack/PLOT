// The weekly report: one email to Savannah, every Monday morning in Sydney.
// It is the only routine email about Plot.
//
//   node marketing/report/weekly-report.mjs --dry-run [--out=<file.html>]
//     Builds the report from the real, read-only sources and writes the HTML
//     (and a .txt beside it) to a file. Sends nothing.
//
//   node marketing/report/weekly-report.mjs
//     Builds it and sends it through Resend to MARKETING_ADMIN_EMAIL.
//
// Run by .github/workflows/weekly-report.yml. Every source fails soft
// (sources.mjs): a section that cannot load says so and the email still goes.
//
// The week is the seven days up to the moment it runs, compared with the
// seven days before that.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  soft, loadStripe, loadPeople, loadArticleViews, loadPosts, loadSentPosts, loadComments,
  loadReplyDrafts, loadMergedPrs, loadRuns, loadIncidents, loadDatabaseSize, loadNeedsYou,
} from './sources.mjs';
import {
  moneySection, peopleSection, wentOutSection, repliesSection, productSection, healthSection, needsYouSection,
  summaryLines,
} from './sections.mjs';
import { renderHtml, renderText } from './render.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DAY_MS = 86_400_000;
const REPORT_TZ = 'Australia/Sydney';
const FROM = 'Plot <hello@theplot.tv>';
export const ACTIONS_MINUTES_TARGET = 2000;
// Where the urgent alerts are listed: every watcher opens an `incident` issue.
const INCIDENTS_URL = 'https://github.com/savblack/PLOT/issues?q=label%3Aincident';

/** The seven days ending now, and the seven before them. */
export const reportWindow = (now = new Date()) => ({
  end: now,
  start: new Date(now.getTime() - 7 * DAY_MS),
  prevStart: new Date(now.getTime() - 14 * DAY_MS),
});

/** "Dec 15 to Dec 21, 2026", in Sydney's calendar. The last day is the day before the run. */
export const weekLabel = (window) => {
  const day = (date) => date.toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: REPORT_TZ });
  const last = new Date(window.end.getTime() - DAY_MS);
  const year = last.toLocaleString('en-US', { year: 'numeric', timeZone: REPORT_TZ });
  return `${day(window.start)} to ${day(last)}, ${year}`;
};

/** The subject: "Plot Weekly Report: 15 to 21 Dec", or "29 Nov to 5 Dec" across a month end. */
export const reportSubject = (window) => {
  const part = (date, options) => date.toLocaleString('en-US', { ...options, timeZone: REPORT_TZ });
  const first = window.start;
  const last = new Date(window.end.getTime() - DAY_MS);
  const month = (date) => part(date, { month: 'short' });
  const from = month(first) === month(last) ? part(first, { day: 'numeric' }) : `${part(first, { day: 'numeric' })} ${month(first)}`;
  return `Plot Weekly Report: ${from} to ${part(last, { day: 'numeric' })} ${month(last)}`;
};

/**
 * Put the report together from source results. Pure: tests call it with
 * fixtures, and with every source failed.
 */
export const buildReport = (results, window, now = window.end) => {
  // "Needs you" is first because it is the only part that asks anything of
  // her. The rest is for reading, in the order she asked for.
  const sections = [
    needsYouSection(results.linear),
    moneySection(results.stripe),
    peopleSection(results.people),
    wentOutSection({ posts: results.posts, buffer: results.sent, views: results.views, now }),
    repliesSection({ comments: results.comments, drafts: results.drafts }),
    productSection(results.prs),
    healthSection({ runs: results.runs, incidents: results.incidents, database: results.database, minutesTarget: ACTIONS_MINUTES_TARGET, issuesUrl: INCIDENTS_URL }),
  ];
  const label = weekLabel(window);
  const needs = results.linear?.ok ? results.linear.data.items.length : 0;
  return {
    // She filters her mail on this prefix. Keep it exactly.
    subject: reportSubject(window),
    preheader: needs ? `${needs} thing${needs === 1 ? '' : 's'} need${needs === 1 ? 's' : ''} you this week.` : 'Nothing needs you this week.',
    weekLabel: label,
    summary: summaryLines(results),
    sections,
    footer: 'The only routine email about Plot, every Monday morning. Urgent problems still email you straight away.',
  };
};

const loadAll = async (env, window) => {
  const jobs = {
    stripe: () => loadStripe(env, window),
    people: () => loadPeople(env, window),
    views: () => loadArticleViews(env, window),
    posts: () => loadPosts(env, window),
    sent: () => loadSentPosts(env, window),
    comments: () => loadComments(env),
    drafts: () => loadReplyDrafts(env),
    prs: () => loadMergedPrs(env, window),
    runs: () => loadRuns(env, window),
    incidents: () => loadIncidents(env, window),
    database: () => loadDatabaseSize(env),
    linear: () => loadNeedsYou(env),
  };
  const entries = await Promise.all(Object.entries(jobs).map(async ([name, job]) => [name, await soft(job)]));
  return Object.fromEntries(entries);
};

const send = async (env, { subject, html, text }) => {
  const key = env.RESEND_API_KEY;
  const to = env.MARKETING_ADMIN_EMAIL || env.ADMIN_EMAIL;
  if (!key) throw new Error('RESEND_API_KEY is not set');
  if (!to) throw new Error('MARKETING_ADMIN_EMAIL is not set');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}`);
};

const main = async () => {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const out = args.find((a) => a.startsWith('--out='))?.slice(6);
  const window = reportWindow(new Date());

  const results = await loadAll(process.env, window);
  for (const [name, result] of Object.entries(results)) {
    console.log(`${name}: ${result.ok ? 'ok' : result.notConnected ? 'not connected' : `failed (${result.error})`}`);
  }
  const report = buildReport(results, window);
  const html = renderHtml(report);
  const text = renderText(report);

  if (dryRun) {
    const file = resolve(out || join(HERE, 'out', 'weekly-report.html'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
    writeFileSync(file.replace(/\.html?$/, '') + '.txt', text);
    console.log(`Dry run. Nothing was sent. Report written to ${file}`);
    return;
  }
  await send(process.env, { subject: report.subject, html, text });
  console.log('Weekly report sent.');
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
