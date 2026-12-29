#!/usr/bin/env node
/**
 * Merges agent fixes that Savannah has agreed may go live on their own.
 * Run by .github/workflows/auto-merge.yml when CI finishes green on such a
 * PR, when a PR is given the label, or by hand. It is not polled.
 *
 * A candidate is an open, non-draft PR labelled `agent-fix` from an `agent/`
 * branch. It merges (squash) only when ALL of these hold:
 *   - scripts/lib/autoMergePolicy.mjs allows every file it changes
 *   - every check and status on the head commit finished green, and the two
 *     that matter ran: the CI workflow (.github/workflows/ci.yml) and
 *     GitHub's CodeQL security scan
 *     (Strix was the reviewer until its trial ended on 2026-11-12)
 *   - the subject the squash would land is a conventional commit
 *     (scripts/lib/prTitle.mjs; CI checks it too, but a title can be edited
 *     after CI passed)
 *   - no review thread is left unresolved
 *   - GitHub reports it mergeable with no conflict
 * A PR the policy refuses is labelled `needs-savannah` with the reasons, once.
 * A merged PR is labelled `auto-merged`, which the daily report reads.
 *
 * Env: GITHUB_REPOSITORY, READ_TOKEN (the workflow token, for reads, labels
 * and comments), MERGE_TOKEN (a fine-grained token that can merge; a merge by
 * the workflow token would not start the deploy workflows on main). Without
 * MERGE_TOKEN it reports what it would merge and merges nothing.
 * OWN_RUN_ID is this workflow run's id, so its own check is not waited on.
 *
 * WAITING. Nothing wakes this script when GitHub's CodeQL scan finishes, and
 * a CI run that began before the PR was labelled does not announce itself
 * (ci.yml marks its run title only when the label was already there). So when
 * the only things in the way are checks still running, and no marked CI run is
 * going to start this workflow again, it polls for up to WAIT_MINUTES. A PR
 * with anything else in the way (a failure, a thread, a conflict) is left at
 * once.
 */
import { decide } from './lib/autoMergePolicy.mjs';
import { headRunsPending } from './lib/headRuns.mjs';
import { titleProblems } from './lib/prTitle.mjs';
import { squashMessage } from './merge-pr.mjs';

const REPO = process.env.GITHUB_REPOSITORY;
const READ = process.env.READ_TOKEN;
const MERGE = process.env.MERGE_TOKEN || '';
const API = 'https://api.github.com';
const OWN_RUN_ID = process.env.OWN_RUN_ID || '';
const OWN_WORKFLOW = '.github/workflows/auto-merge.yml';
// ci.yml puts this in the run title for a PR that already carries the label,
// and auto-merge.yml starts on such a run finishing.
const CI_MARK = '[agent-fix]';
const WAIT_MINUTES = 12;
const WAIT_SECONDS_BETWEEN = 30;
const GREEN = new Set(['success', 'neutral', 'skipped']);
// Each required check is trusted only from its real source, so a job, a
// status or a check run that merely borrows the name cannot satisfy it.
const REQUIRED = [
  // GitHub's own code scanning summary. Only GitHub posts under this app, so a
  // workflow job named "CodeQL" (app github-actions) does not count.
  { name: 'CodeQL', kind: 'check', app: 'github-advanced-security' },
  // The CI workflow, identified by its file rather than its name: any
  // workflow can call itself "CI" or name a job "check". The policy keeps
  // changes to this file waiting for Savannah, so a PR cannot weaken it.
  { name: 'CI', kind: 'workflow', path: '.github/workflows/ci.yml' },
];

/**
 * Whether one Actions run of the CI file vouches for this PR. A pull_request
 * run uses the workflow file from the PR's merge commit (its head merged into
 * its base), not from the head alone, so a second PR with the same head and a
 * decoy base (whose ci.yml just exits 0) would produce a green run for the
 * same commit. So a pull_request run counts only when it belongs to
 * this PR against main, and a push run only when it is a push to main.
 * workflow_dispatch and the like never count: anyone with write access can
 * start those.
 */
function ciRunCounts(w, prNumber) {
  if (w.head_repository?.full_name && REPO && w.head_repository.full_name !== REPO) return false;
  if (w.event === 'push') return w.head_branch === 'main';
  if (w.event === 'pull_request') {
    return (w.pull_requests || []).some((p) => p.number === prNumber && p.base?.ref === 'main');
  }
  return false;
}

async function gh(path, { token = READ, method = 'GET', body } = {}) {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'plot-auto-merge',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

async function all(path) {
  const out = [];
  for (let page = 1; page < 20; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const rows = await gh(`${path}${sep}per_page=100&page=${page}`);
    const list = Array.isArray(rows) ? rows : (rows.check_runs ?? rows.workflow_runs);
    out.push(...list);
    if (list.length < 100) break;
  }
  return out;
}

/**
 * Every check run and commit status on the head. Any entry with a required
 * name that is not green fails the PR, whoever posted it; a required check
 * passes only if its real source reported success. `workflowRuns` are the
 * Actions runs of the commit (newest first); a required workflow is judged by
 * its latest run from that exact file, for that exact commit.
 */
export function judgeChecks(runs, statuses, workflowRuns = [], sha = null, prNumber = null) {
  const pending = [];
  const failed = [];
  for (const r of runs) {
    if (r.status !== 'completed') pending.push(r.name);
    else if (!GREEN.has(r.conclusion)) failed.push(`${r.name} (${r.conclusion})`);
  }
  // statuses: newest first; judge only the latest per context per creator.
  const seen = new Set();
  for (const st of statuses) {
    const key = `${st.context}|${st.creator?.login ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (st.state === 'pending') pending.push(st.context);
    else if (st.state !== 'success') failed.push(`${st.context} (${st.state})`);
  }
  const missing = [];
  for (const req of REQUIRED) {
    if (req.kind === 'workflow') {
      const latest = workflowRuns.find((w) => w.path === req.path
        && ciRunCounts(w, prNumber)
        && (sha === null || w.head_sha === sha));
      if (!latest) missing.push(req.name);
      else if (latest.status !== 'completed') pending.push(req.name);
      // Candidates are never drafts, so a skipped run is the draft's, before
      // its ready-for-review run appeared (ci.yml skips drafts). Not a pass.
      else if (latest.conclusion === 'skipped' && latest.event === 'pull_request') pending.push(req.name);
      else if (latest.conclusion !== 'success') failed.push(`${req.name} (${latest.conclusion})`);
      continue;
    }
    const ok = req.kind === 'check'
      ? runs.some((r) => r.name === req.name && r.app?.slug === req.app && r.status === 'completed' && r.conclusion === 'success')
      : statuses.find((st) => st.context === req.name && (st.creator?.login ?? null) === req.creator)?.state === 'success';
    if (!ok && !pending.includes(req.name)) missing.push(req.name);
  }
  return { pending: [...new Set(pending)], failed: [...new Set(failed)], missing };
}

// GitHub's default CodeQL setup records one analysis per language under this
// key. Uploaded SARIF (anyone with security_events write) gets a different
// key, so the check run alone is not proof that the real scan ran.
const CODEQL_KEY = 'dynamic/github-code-scanning/codeql:analyze';
const CODEQL_CATEGORIES = ['/language:javascript-typescript', '/language:actions'];

/**
 * Blockers from the code-scanning record of one commit: every language the
 * default setup scans must have a clean analysis of exactly this SHA, no
 * other CodeQL analysis may claim it, and no code-scanning alert may be open
 * on the PR. CodeQL is a scanner, not a reviewer, so open alerts of any
 * severity block. Exported for tests.
 */
export function judgeCodeql(analyses, sha, openAlerts) {
  const mine = analyses.filter((a) => a.commit_sha === sha && a.tool?.name === 'CodeQL');
  const blockers = [];
  const foreign = mine.filter((a) => a.analysis_key !== CODEQL_KEY);
  if (foreign.length) blockers.push(`a CodeQL result for this commit did not come from GitHub's own setup (${foreign.map((a) => a.analysis_key).join(', ')})`);
  for (const category of CODEQL_CATEGORIES) {
    const run = mine.find((a) => a.analysis_key === CODEQL_KEY && a.category === category);
    if (!run) blockers.push(`waiting on the CodeQL scan for ${category.replace('/language:', '')}`);
    else if (run.error) blockers.push(`CodeQL scan for ${category.replace('/language:', '')} errored`);
  }
  if (openAlerts > 0) blockers.push(`${openAlerts} open code-scanning alert(s) on this PR`);
  return blockers;
}

async function codeqlBlockers(number, sha) {
  const ref = encodeURIComponent(`refs/pull/${number}/head`);
  const analyses = await all(`/repos/${REPO}/code-scanning/analyses?ref=${ref}&tool_name=CodeQL`);
  const alerts = await all(`/repos/${REPO}/code-scanning/alerts?ref=${ref}&state=open`);
  return judgeCodeql(analyses, sha, alerts.length);
}

/**
 * The Actions run a check run belongs to, or null when it is not an Actions
 * check. GitHub sets these URLs; a workflow cannot choose them. Exported for
 * tests.
 */
export function actionsRunId(run) {
  if (run.app?.slug !== 'github-actions') return null;
  const m = /\/actions\/runs\/(\d+)(\/|$)/.exec(run.html_url || run.details_url || '');
  return m ? m[1] : null;
}

/**
 * Drop this workflow's own check runs. A run started by a label on the PR is
 * itself a check on that PR, still in progress while the script reads the
 * checks, so without this it would wait on itself. An earlier run that was
 * cancelled, or failed on a network error, would likewise block the PR for
 * good. Those say something about the merger, not about the PR.
 *
 * A check is dropped only when its run is this run, or GitHub says the run
 * came from this workflow's file. Never by name, which any workflow can
 * borrow. Green checks are kept as they are: they block nothing.
 */
async function withoutOwnRuns(runs) {
  const out = [];
  for (const r of runs) {
    const green = r.status === 'completed' && GREEN.has(r.conclusion);
    const id = green ? null : actionsRunId(r);
    if (id && (id === OWN_RUN_ID || (await gh(`/repos/${REPO}/actions/runs/${id}`)).path === OWN_WORKFLOW)) continue;
    out.push(r);
  }
  return out;
}

/**
 * True when a CI run that counts for this PR is still going and carries the
 * mark, so its finishing will start this workflow again and there is nothing
 * to wait here for. Exported for tests.
 */
export function ciWillWake(workflowRuns, sha, prNumber) {
  const ci = REQUIRED.find((r) => r.kind === 'workflow');
  const latest = workflowRuns.find((w) => w.path === ci.path && ciRunCounts(w, prNumber) && w.head_sha === sha);
  return Boolean(latest) && latest.status !== 'completed' && String(latest.display_title || '').includes(CI_MARK);
}

export async function checkState(sha, prNumber) {
  const runs = await withoutOwnRuns(await all(`/repos/${REPO}/commits/${sha}/check-runs?filter=all`));
  const statuses = await all(`/repos/${REPO}/commits/${sha}/statuses`);
  const ci = REQUIRED.find((r) => r.kind === 'workflow');
  const workflowRuns = await all(`/repos/${REPO}/actions/workflows/${ci.path.split('/').pop()}/runs?head_sha=${sha}`);
  const judged = judgeChecks(runs, statuses, workflowRuns, sha, prNumber);
  // A run queued behind a concurrency group has no check run yet, and a check
  // skipped while the PR was a draft looks green (scripts/lib/headRuns.mjs).
  // This workflow's own runs are left out, or it would wait on itself.
  const actionsRuns = await all(`/repos/${REPO}/actions/runs?head_sha=${sha}`);
  judged.pending = [...new Set([...judged.pending, ...headRunsPending(actionsRuns, {
    sha, prNumber, draft: false, ignoreRunIds: OWN_RUN_ID ? [OWN_RUN_ID] : [], ignorePaths: [OWN_WORKFLOW],
  })])];
  return { ...judged, ciWillWake: ciWillWake(workflowRuns, sha, prNumber) };
}

/**
 * Whether to look again shortly instead of leaving the PR for the next event.
 * `hard` are blockers that time alone will not clear; `soft` are checks still
 * running or not yet posted. Exported for tests.
 */
export function worthWaiting({ hard, soft, ciWillWake: willWake }) {
  return hard.length === 0 && soft.length > 0 && !willWake;
}

async function unresolvedThreads(number) {
  const [owner, name] = REPO.split('/');
  const query = `query($o:String!,$n:String!,$p:Int!){repository(owner:$o,name:$n){pullRequest(number:$p){reviewThreads(first:100){pageInfo{hasNextPage} nodes{isResolved}}}}}`;
  const data = await gh('/graphql', { method: 'POST', body: { query, variables: { o: owner, n: name, p: number } } });
  const threads = data.data.repository.pullRequest.reviewThreads;
  // Over 100 threads is treated as unresolved rather than read partly.
  return threads.pageInfo.hasNextPage ? Infinity : threads.nodes.filter((t) => !t.isResolved).length;
}

async function label(number, name) {
  await gh(`/repos/${REPO}/issues/${number}/labels`, { method: 'POST', body: { labels: [name] } });
}

async function main() {
  const prs = await all(`/repos/${REPO}/pulls?state=open`);
  const candidates = prs.filter((p) => !p.draft
    && p.head.ref.startsWith('agent/')
    && p.head.repo?.full_name === REPO
    && p.labels.some((l) => l.name === 'agent-fix'));
  console.log(`${candidates.length} candidate PR(s)${MERGE ? '' : ' (no MERGE_TOKEN: report only)'}`);

  let errors = 0;
  let waiting = candidates;
  const deadline = Date.now() + WAIT_MINUTES * 60_000;
  for (;;) {
    const again = [];
    for (const pr of waiting) {
      try {
        if ((await consider(pr)) === 'wait') again.push(pr);
      } catch (err) {
        errors++;
        console.error(`#${pr.number}: ${err.message}`);
      }
    }
    waiting = again;
    if (!waiting.length || Date.now() >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, WAIT_SECONDS_BETWEEN * 1000));
  }
  for (const pr of waiting) console.log(`#${pr.number}: still waiting after ${WAIT_MINUTES} minutes. Run this workflow by hand once its checks finish.`);
  if (errors) process.exitCode = 1;
}

/** @returns {Promise<'wait' | undefined>} 'wait' when it is worth looking again in this run */
async function consider(pr) {
  const n = pr.number;
  const labels = pr.labels.map((l) => l.name);
  // Pin the head first, read the files, then confirm the head did not move:
  // the files judged are then exactly the commit that would merge.
  const full = await gh(`/repos/${REPO}/pulls/${n}`);
  const sha = full.head.sha;
  const files = await all(`/repos/${REPO}/pulls/${n}/files`);
  const verdict = decide(files, full.changed_files);
  if (!verdict.allowed) {
    console.log(`#${n}: waits for Savannah: ${verdict.reasons.join('; ')}`);
    if (!labels.includes('needs-savannah')) {
      await label(n, 'needs-savannah');
      await gh(`/repos/${REPO}/issues/${n}/comments`, {
        method: 'POST',
        body: { body: `This fix needs Savannah's OK before it goes live, so it will not merge on its own:\n\n${verdict.reasons.map((r) => `- ${r}`).join('\n')}` },
      });
    }
    return;
  }

  const checks = await checkState(sha, n);
  const scan = await codeqlBlockers(n, sha);
  const threads = await unresolvedThreads(n);
  const commits = await all(`/repos/${REPO}/pulls/${n}/commits`);
  const again = await gh(`/repos/${REPO}/pulls/${n}`);
  if (again.merged) {
    console.log(`#${n}: already merged`);
    return;
  }
  const title = titleProblems({
    title: again.title,
    commitSubjects: commits.filter((c) => (c.parents || []).length < 2).map((c) => String(c.commit?.message || '').split('\n')[0]),
  });
  const computing = again.mergeable_state == null || again.mergeable_state === 'unknown';
  // Soft: still running, or not posted yet. Time may clear these.
  const soft = [
    ...checks.pending.map((c) => `waiting on ${c}`),
    ...checks.missing.map((c) => `has not run from its real source: ${c}`),
    ...scan.filter((b) => b.startsWith('waiting on ')),
    ...(computing ? ['GitHub has not yet computed whether it can merge'] : []),
  ];
  const hard = [
    ...(again.head.sha !== sha ? ['new commits arrived while it was being checked'] : []),
    ...checks.failed.map((c) => `failed: ${c}`),
    ...scan.filter((b) => !b.startsWith('waiting on ')),
    ...title,
    ...(threads ? [`${threads === Infinity ? 'over 100' : threads} unresolved review thread(s)`] : []),
    // clean only: not behind main (untested on top of it), not conflicting, not blocked.
    ...(!computing && again.mergeable_state !== 'clean' ? [`GitHub reports it ${again.mergeable_state}`] : []),
  ];
  const blockers = [...hard, ...soft];
  if (blockers.length) {
    console.log(`#${n}: allowed (${verdict.kinds.join(', ')}) but not ready: ${blockers.join('; ')}`);
    return worthWaiting({ hard, soft, ciWillWake: checks.ciWillWake }) ? 'wait' : undefined;
  }
  if (!MERGE) {
    console.log(`#${n}: would merge (${verdict.kinds.join(', ')}); set AUTO_MERGE_TOKEN to enable`);
    return;
  }
  // `sha` makes GitHub refuse the merge if the head moved after this point.
  // The explicit title and message drop any [skip ci]-style token from the
  // PR body, which would otherwise stop CI and the deploy running on main.
  await gh(`/repos/${REPO}/pulls/${n}/merge`, { token: MERGE, method: 'PUT', body: { merge_method: 'squash', sha, ...squashMessage(again) } });
  console.log(`#${n}: merged (${verdict.kinds.join(', ')})`);
  await label(n, 'auto-merged');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
