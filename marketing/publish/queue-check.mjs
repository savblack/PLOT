// Watchdog: is anything actually queued for the days ahead?
//
// This exists because of a week of silence. The weekly batch scheduled for
// 2026-08-30 never ran — GitHub declined to start the job over a billing
// problem — so nothing was planned for the following week and /whats-on went
// stale from 28 August. marketing-weekly-batch.yml has an "Alert on failure"
// step, and it never fired: a failure handler inside the job it guards cannot
// report the job never starting.
//
// So the check lives here instead, in the daily reconcile job, which kept running
// throughout that outage. Different workflow, different schedule, different
// failure mode — which is the entire point. A watchdog sharing a single point of
// failure with the thing it watches is not a watchdog.
//
// Reports rather than throws: an empty queue is a content problem for a human,
// not a broken publish run, and failing here would fire the publish job's own
// alert with a misleading message.
//
// Usage:
//   node marketing/publish/queue-check.mjs [--days=3]
import { appendFileSync } from 'node:fs';
import { getSupabase } from '../lib/supabase.mjs';

const arg = (name, fallback) => {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

// Counts as queued: approved and waiting for its day (or a needs_review row
// left over from before 2026-12-22, whose social posts still go out).
// Anything else (published, vetoed, failed, skipped) says nothing about whether
// there is content coming.
const QUEUED_STATUSES = ['needs_review', 'approved'];

const main = async () => {
  const days = Math.max(1, Math.min(30, Number(arg('days', '3')) || 3));
  const supabase = getSupabase();

  const now = new Date();
  const until = new Date(now.getTime() + days * 86400_000);

  const { data, error } = await supabase
    .from('marketing_posts')
    .select('status, scheduled_for, post_type')
    .in('status', QUEUED_STATUSES)
    .gte('scheduled_for', now.toISOString())
    .lte('scheduled_for', until.toISOString())
    .order('scheduled_for', { ascending: true });
  if (error) throw new Error(error.message);

  const rows = data || [];
  const byStatus = rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});

  console.log(`Queue for the next ${days} day(s): ${rows.length} post(s).`);
  for (const [status, count] of Object.entries(byStatus)) console.log(`  ${status}: ${count}`);
  for (const r of rows) {
    console.log(`  ${String(r.scheduled_for).slice(0, 16)}  ${r.status.padEnd(13)} ${r.post_type}`);
  }

  const empty = rows.length === 0;
  if (empty) {
    console.log('\nNothing is queued. Either the weekly batch did not run, or every post failed its checks.');
  }
  // 'approved' is what puts an ARTICLE on /whats-on. The batch approves each
  // post as it renders, so a queue with nothing approved is all leftovers from
  // the old review flow: their social posts go out, and no article appears.
  if (!empty && !byStatus.approved) {
    console.log('\nNothing is approved, so no article will appear on /whats-on. These rows predate 2026-12-22, when articles stopped needing approval.');
  }

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `empty=${empty}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, `days=${days}\n`);
  }
};

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
