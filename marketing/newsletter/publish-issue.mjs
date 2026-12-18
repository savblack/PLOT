// Puts one issue of the week on the What's On review board.
//
// The issue becomes a marketing_posts row at needs_review, which is not public.
// The Notion mirror shows it on the What's On Articles board like any other
// article. Setting its Status to Scheduled there is the approval, and the feed
// then serves it at theplot.tv/whats-on in the Weekly roundup section from the
// issue's Monday. This script never approves anything.
//
//   node --env-file=.env marketing/newsletter/publish-issue.mjs marketing/newsletter/issues/2026-11-02.md
//   node --env-file=.env marketing/newsletter/publish-issue.mjs <issue.md> --dry-run
import { readFileSync } from 'node:fs';
import { publishAtOn } from '../lib/dates.mjs';
import { postSlug } from '../lib/feed.mjs';
import { getSupabase } from '../lib/supabase.mjs';
import { theWeekPostFields } from '../../supabase/functions/_shared/theWeek.js';
import { lintIssue, parseIssue } from './render-issue.mjs';

// A row the reader can already see. It is not rewritten from here.
const isLive = (row, now) =>
  row.status === 'published' || row.status === 'partially_published'
  || (row.status === 'approved' && new Date(row.scheduled_for) <= now);

/**
 * The row an issue file becomes. Throws when the issue fails its checks.
 * @param {string} raw the issue file's text
 */
export function issueRow(raw) {
  const issue = parseIssue(raw);
  const problems = lintIssue(issue);
  if (problems.length) {
    const error = new Error(problems.join('\n'));
    error.problems = problems;
    throw error;
  }
  const fields = theWeekPostFields(issue);
  const scheduledFor = publishAtOn(issue.date, 'guide').toISOString();
  return {
    ...fields,
    slug: postSlug(fields.copy.page_title, scheduledFor),
    scheduled_for: scheduledFor,
  };
}

/**
 * What to write for an issue, given the row already there (if any).
 *
 * A new issue is inserted for review. A redraft replaces the words and always
 * lands back in review, so changed words are never public without a fresh yes.
 * An issue that is already public is left alone.
 *
 * @param {ReturnType<typeof issueRow>} row
 * @param {{ id: string, status: string, scheduled_for: string } | null} existing
 * @param {Date} [now]
 * @returns {{ action: 'insert', values: object } | { action: 'update', id: string, values: object } | { action: 'refuse', reason: string }}
 */
export function publishPlan(row, existing, now = new Date()) {
  if (!existing) return { action: 'insert', values: { ...row, status: 'needs_review' } };
  if (isLive(existing, now)) {
    return { action: 'refuse', reason: 'This issue is already public on What\'s On. It was not changed.' };
  }
  // Only the words and the review state. The row's identity, slug and day stay
  // as they are: the day may have been moved on the review board.
  return { action: 'update', id: existing.id, values: { copy: row.copy, status: 'needs_review' } };
}

const findExisting = async (supabase, topicKey) => {
  const { data, error } = await supabase
    .from('marketing_posts')
    .select('id, status, scheduled_for')
    .eq('topic_key', topicKey)
    .maybeSingle();
  if (error) throw new Error(`Could not read the issue's row: ${error.message}`);
  return data;
};

export async function publishIssue(path, { supabase = getSupabase(), dryRun = false, now = new Date() } = {}) {
  const row = issueRow(readFileSync(path, 'utf8'));
  let plan = publishPlan(row, await findExisting(supabase, row.topic_key), now);
  if (dryRun || plan.action === 'refuse') return { ...plan, slug: row.slug, title: row.copy.page_title };

  if (plan.action === 'insert') {
    const { error } = await supabase.from('marketing_posts').insert(plan.values);
    if (error && /duplicate key|unique/i.test(error.message)) {
      // Another run created it between the read and the insert. Update that row.
      plan = publishPlan(row, await findExisting(supabase, row.topic_key), now);
      if (plan.action === 'refuse') return { ...plan, slug: row.slug, title: row.copy.page_title };
    } else if (error) {
      throw new Error(`Could not add the issue for review: ${error.message}`);
    }
  }
  if (plan.action === 'update') {
    const { error } = await supabase.from('marketing_posts').update(plan.values).eq('id', plan.id);
    if (error) throw new Error(`Could not update the issue for review: ${error.message}`);
  }
  return { ...plan, slug: row.slug, title: row.copy.page_title };
}

const isMain = process.argv[1] && process.argv[1].endsWith('publish-issue.mjs');
if (isMain) {
  const path = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  const dryRun = process.argv.includes('--dry-run');
  if (!path) {
    console.error('Pass the issue file, such as marketing/newsletter/issues/2026-11-02.md.');
    process.exit(1);
  }
  publishIssue(path, { dryRun }).then((out) => {
    if (out.action === 'refuse') {
      console.error(out.reason);
      process.exit(1);
    }
    const verb = out.action === 'insert' ? 'Added for review' : 'Updated and sent back to review';
    console.log(`${dryRun ? 'Dry run. Would have: ' : ''}${verb}: ${out.title}`);
    console.log('It is not public. Set its Status to Scheduled on the What\'s On Articles board to publish it.');
    console.log(`After approval: https://theplot.tv/whats-on/${out.slug}`);
  }).catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
