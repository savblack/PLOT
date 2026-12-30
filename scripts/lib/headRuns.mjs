/**
 * What the Actions runs of a head commit say that its check runs do not.
 *
 * Shared by scripts/merge-pr.mjs and scripts/auto-merge.mjs. Two gaps:
 *
 * 1. A run waiting in a concurrency queue (staging-tests.yml queues, it never
 *    overlaps) has no check run yet. The commit's checks then show only what
 *    ran before, which can be a green or skipped check from an earlier event,
 *    and the merge would go ahead before the queued run ever started. So any
 *    run on the head that has not finished keeps the merge waiting.
 *
 * 2. The workflows below skip a draft pull request at the job level, and run
 *    again on `ready_for_review`. A skipped check counts as green, so in the
 *    seconds between "marked ready" and the new run appearing, the draft's
 *    skipped run would pass. When the newest run of one of them for this pull
 *    request is skipped and the pull request is no longer a draft, the merge
 *    waits for the ready-for-review run instead.
 */

/** Workflows whose jobs skip a draft pull request (their `if:`). */
export const DRAFT_SKIPPING_WORKFLOWS = new Set([
  '.github/workflows/ci.yml',
  '.github/workflows/staging-tests.yml',
  '.github/workflows/migration-test.yml',
  '.github/workflows/staging-import-e2e.yml',
]);

/** Run statuses that mean "not finished". GitHub's list: queued, waiting, pending, requested, in_progress. */
const UNFINISHED = new Set(['queued', 'waiting', 'pending', 'requested', 'in_progress']);

const newestFirst = (runs) => [...runs].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

/**
 * Reasons to keep waiting, from GET /repos/{o}/{r}/actions/runs?head_sha=<sha>.
 *
 * @param {Array<object>} actionsRuns runs on the head commit, any order
 * @param {object} a
 * @param {string} a.sha             the head commit
 * @param {number} a.prNumber        the pull request
 * @param {boolean} a.draft          whether it is still a draft
 * @param {Array<string|number>} [a.ignoreRunIds] runs to leave out (the caller's own)
 * @param {Array<string>} [a.ignorePaths]         workflow files to leave out (the caller's own)
 * @returns {string[]} pending reasons; empty when nothing is in the way
 */
export function headRunsPending(actionsRuns, { sha, prNumber, draft, ignoreRunIds = [], ignorePaths = [] }) {
  const ignoreIds = new Set(ignoreRunIds.map(String));
  const ignore = new Set(ignorePaths);
  const runs = newestFirst((actionsRuns || []).filter((w) => w.head_sha === sha
    && !ignoreIds.has(String(w.id))
    && !ignore.has(w.path)));
  const pending = [];
  for (const w of runs) {
    if (UNFINISHED.has(w.status)) pending.push(`${w.name || w.path} is ${w.status === 'in_progress' ? 'still running' : `${w.status} (not started yet)`}`);
  }
  if (!draft) {
    for (const path of DRAFT_SKIPPING_WORKFLOWS) {
      const forPr = runs.filter((w) => w.path === path
        && w.event === 'pull_request'
        && (w.pull_requests || []).some((p) => p.number === prNumber));
      // Every run, not only the newest. A push while still a draft and "ready
      // for review" in the same second make two runs with one created_at, in
      // either order, and the draft's skipped one then looked like the newest
      // for good (#2200 and #2202, 30 Dec 2026). A run that really ran on this
      // commit is the ready-for-review run, wherever it sorts.
      const latest = forPr[0];
      if (latest && forPr.every((w) => w.status === 'completed' && w.conclusion === 'skipped')) {
        pending.push(`${latest.name || path} was skipped while this was a draft; waiting for its ready-for-review run`);
      }
    }
  }
  return [...new Set(pending)];
}
