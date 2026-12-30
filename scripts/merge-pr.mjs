#!/usr/bin/env node
/**
 * Merge one pull request, but only once CI has passed on its exact head.
 *
 *   pnpm run pr:merge -- <number>            merge now, or say what is in the way
 *   pnpm run pr:merge -- <number> --wait     wait up to 30 minutes for checks
 *   pnpm run pr:merge -- <number> --dry-run  report only, merge nothing
 *   pnpm run pr:merge -- <number> --allow-ci-changes
 *        merge a PR that changes CI or the merge scripts (see below)
 *
 * WHY THIS EXISTS. While the repository is public, branch protection makes
 * GitHub refuse a merge until the CI `check` job is green, and `gh pr merge`
 * respects that. On a private repository on GitHub Free there is no branch
 * protection. `gh pr merge` then merges at once, red or still running, and
 * `gh pr merge --auto` merges at once too, because nothing is "required". So
 * the rule moves into this script, which is what agents use to merge
 * (AGENTS.md, Git & PRs). It is the same rule scripts/auto-merge.mjs and
 * dependabot-automerge.yml already apply for themselves:
 *
 *   - the latest run of .github/workflows/ci.yml (identified by its file, not
 *     its name) on the PR's head commit, for this PR against main, succeeded;
 *   - no other check or status on that commit failed or is still running,
 *     and no Actions run on it is still queued or running (a run waiting in a
 *     concurrency queue has no check yet); a check skipped while the PR was a
 *     draft waits for its ready-for-review run (scripts/lib/headRuns.mjs);
 *   - the PR is open, not a draft, targets main, comes from this repository,
 *     has no merge conflict, does not still carry AGENT_HANDOFF.md, and its
 *     squash subject is a conventional commit (scripts/lib/prTitle.mjs).
 *
 * The merge passes the head SHA it judged, so GitHub refuses it if anything
 * was pushed in between. Squash only, as the repository allows. The branch
 * is deleted by the repository's "delete head branches" setting.
 *
 * SKIP TOKENS. The repository's squash message is the PR body. If the commit
 * that lands on main says [skip ci] (or [ci skip], [no ci], [skip actions],
 * [actions skip], skip-checks: true), GitHub starts NO push workflow for it:
 * no CI, no merge audit, and no supabase-deploy.yml, so a migration would sit
 * unapplied (#1883, #1877, #1673). This script sends its own title and
 * message with those tokens taken out. A bare `gh pr merge` does not.
 *
 * CI CHANGES. A pull_request run uses the ci.yml of the PR's merge commit,
 * so a PR that edits ci.yml (or a script CI or this file runs) is judged by
 * its own edited copy. Such a PR is refused unless --allow-ci-changes says a
 * person has read that change.
 *
 * Nothing stops a person or agent from calling `gh pr merge` directly on a
 * private repository. CI on main reports that case afterwards
 * (scripts/ci-merge-audit.mjs): the run goes red and the weekly report lists it.
 *
 * Auth: the signed-in `gh` CLI. Repository: savblack/PLOT unless
 * GITHUB_REPOSITORY says otherwise.
 */
import { execFileSync } from 'node:child_process';
import { headRunsPending } from './lib/headRuns.mjs';
import { titleProblems } from './lib/prTitle.mjs';

const CI_PATH = '.github/workflows/ci.yml';
const GREEN = new Set(['success', 'neutral', 'skipped']);
const WAIT_MINUTES = 30;
const WAIT_SECONDS_BETWEEN = 30;

/** Anything that makes GitHub skip the push workflows for a commit. */
const SKIP_TOKENS = /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]|skip-checks\s*:\s*true/gi;

/** Files that decide what CI checks, or how this script judges it. */
const CI_FILES = /^\.github\/workflows\/|^scripts\/merge-pr\.mjs$|^scripts\/lib\/headRuns\.mjs$|^scripts\/ci-[^/]*\.mjs$|^scripts\/agent\/ciTier\.mjs$|^scripts\/scan-secrets\.sh$/;

/** True when `text` holds a token that makes GitHub skip workflows. */
export function hasSkipToken(text) {
  return new RegExp(SKIP_TOKENS.source, 'i').test(String(text || ''));
}

/**
 * The squash title and message to send, with every skip token removed, so
 * the commit on main always starts CI and the deploy workflows.
 */
export function squashMessage(pr) {
  // Repeat until nothing changes: a token wrapped in another ("[skip [skip ci]ci]")
  // would otherwise rebuild itself after one pass.
  const clean = (t) => {
    let text = String(t || '');
    for (let before = null; before !== text;) { before = text; text = text.replace(SKIP_TOKENS, ''); }
    return text.replace(/[ \t]+$/gm, '').trim();
  };
  return { commit_title: `${clean(pr.title)} (#${pr.number})`, commit_message: clean(pr.body) };
}

/**
 * Whether one Actions run of the CI file vouches for this PR. A pull_request
 * run uses the ci.yml of the PR's merge commit (its base plus its changes).
 * A decoy PR with the same head and another base would run that base's
 * ci.yml, so only a run for this PR against main counts. A PR that changes
 * ci.yml itself is judged by its own copy, which is why mergeBlockers refuses
 * those without --allow-ci-changes. Same rule as ciRunCounts in
 * scripts/auto-merge.mjs, except a run must name its head repository.
 */
export function ciRunCounts(w, prNumber, repo) {
  if (w.path !== CI_PATH || w.event !== 'pull_request') return false;
  if (w.head_repository?.full_name !== repo) return false;
  return (w.pull_requests || []).some((p) => p.number === prNumber && p.base?.ref === 'main');
}

/**
 * Everything standing between this PR and a merge. Pure, so it can be tested.
 *
 * @param {object} a
 * @param {object} a.pr          GET /pulls/{n}
 * @param {Array<object>} a.files      GET /pulls/{n}/files
 * @param {Array<string>} a.commitSubjects first lines of the PR's non-merge commits
 * @param {Array<object>} a.ciRuns     runs of ci.yml for the head SHA, newest first
 * @param {Array<object>} a.checkRuns  check runs on the head SHA
 * @param {Array<object>} a.statuses   commit statuses on the head SHA, newest first
 * @param {Array<object>} [a.actionsRuns] every Actions run on the head SHA
 * @param {string} a.repo              owner/name
 * @param {string} [a.headMessage]     the head commit's full message
 * @param {boolean} [a.allowCiChanges] a person has read the CI changes
 * @returns {{ failed: string[], pending: string[] }} `failed` will not clear by
 *   waiting; `pending` may.
 */
export function mergeBlockers({ pr, files = [], commitSubjects = [], ciRuns = [], checkRuns = [], statuses = [], actionsRuns = [], repo, headMessage = '', allowCiChanges = false }) {
  const failed = [];
  const pending = [];
  const sha = pr.head?.sha;

  if (pr.state !== 'open' || pr.merged) failed.push(`it is ${pr.merged ? 'already merged' : pr.state}`);
  if (pr.draft) failed.push('it is a draft');
  if (pr.base?.ref !== 'main') failed.push(`it targets ${pr.base?.ref}, not main`);
  if (pr.head?.repo?.full_name !== repo) failed.push('it comes from another repository');
  if (files.some((f) => /(^|\/)AGENT_HANDOFF\.md$/.test(f.filename) && f.status !== 'removed')) {
    failed.push('AGENT_HANDOFF.md is still in it (run `pnpm run worktrees -- done` and commit the removal)');
  }
  failed.push(...titleProblems({ title: pr.title, commitSubjects }));
  const ciFiles = files.filter((f) => CI_FILES.test(f.filename) || CI_FILES.test(f.previous_filename || '')).map((f) => f.filename);
  if (ciFiles.length && !allowCiChanges) {
    failed.push(`it changes what CI checks (${ciFiles.join(', ')}); CI judged it by its own edited copy. Have a person read that change, then run again with --allow-ci-changes`);
  }

  if (pr.mergeable_state === 'dirty' || pr.mergeable === false) failed.push('it has a merge conflict with main');
  else if (pr.mergeable_state == null || pr.mergeable_state === 'unknown') pending.push('GitHub has not yet worked out whether it can merge');

  // The required check: the newest run of the CI file that counts for this PR.
  // A run skipped for a draft never outranks one that ran on the same commit:
  // the two can share a created_at and arrive in either order (see headRuns.mjs).
  const counting = ciRuns.filter((w) => w.head_sha === sha && ciRunCounts(w, pr.number, repo));
  const ci = counting.find((w) => !(w.status === 'completed' && w.conclusion === 'skipped')) ?? counting[0];
  if (!ci && hasSkipToken(headMessage)) failed.push('the head commit says [skip ci] (or similar), so CI will never run on it. Push a commit without it');
  else if (!ci) pending.push('CI (.github/workflows/ci.yml) has not run on the head commit for this pull request');
  else if (ci.status !== 'completed') pending.push('CI is still running');
  // Skipped while a draft; marking it ready starts the run that counts.
  else if (ci.conclusion === 'skipped' && !pr.draft) pending.push('CI was skipped while this was a draft; waiting for its ready-for-review run');
  else if (ci.conclusion !== 'success') failed.push(`CI ${ci.conclusion} on the head commit`);

  // Every other check and status on the commit must be green or finished.
  for (const r of checkRuns) {
    if (r.status !== 'completed') pending.push(`${r.name} is still running`);
    else if (!GREEN.has(r.conclusion)) failed.push(`${r.name} ${r.conclusion}`);
  }
  const seen = new Set();
  for (const st of statuses) {
    const key = `${st.context}|${st.creator?.login ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (st.state === 'pending') pending.push(`${st.context} is still running`);
    else if (st.state !== 'success') failed.push(`${st.context} ${st.state}`);
  }
  pending.push(...headRunsPending(actionsRuns, { sha, prNumber: pr.number, draft: Boolean(pr.draft) }));
  return { failed: [...new Set(failed)], pending: [...new Set(pending)] };
}

function api(path, { method = 'GET', fields = {} } = {}) {
  const args = ['api', '-H', 'Accept: application/vnd.github+json', '-X', method, path];
  for (const [k, v] of Object.entries(fields)) args.push('-f', `${k}=${v}`);
  return JSON.parse(execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) || 'null');
}

function all(path, key) {
  const out = [];
  for (let page = 1; page < 20; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const body = api(`${path}${sep}per_page=100&page=${page}`);
    const rows = key ? body[key] : body;
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

function read(repo, number, allowCiChanges) {
  const pr = api(`repos/${repo}/pulls/${number}`);
  const sha = pr.head.sha;
  const commits = all(`repos/${repo}/pulls/${number}/commits`);
  return {
    pr,
    allowCiChanges,
    headMessage: String(commits.find((c) => c.sha === sha)?.commit?.message || ''),
    files: all(`repos/${repo}/pulls/${number}/files`),
    commitSubjects: commits
      .filter((c) => (c.parents || []).length < 2)
      .map((c) => String(c.commit?.message || '').split('\n')[0]),
    ciRuns: all(`repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=pull_request`, 'workflow_runs'),
    checkRuns: all(`repos/${repo}/commits/${sha}/check-runs?filter=latest`, 'check_runs'),
    statuses: all(`repos/${repo}/commits/${sha}/statuses`),
    actionsRuns: all(`repos/${repo}/actions/runs?head_sha=${sha}`, 'workflow_runs'),
    repo,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const number = Number(args.find((a) => /^\d+$/.test(a)));
  const wait = args.includes('--wait');
  const dryRun = args.includes('--dry-run');
  const allowCiChanges = args.includes('--allow-ci-changes');
  const repo = process.env.GITHUB_REPOSITORY || 'savblack/PLOT';
  if (!number) {
    console.error('Usage: pnpm run pr:merge -- <number> [--wait] [--dry-run] [--allow-ci-changes]');
    process.exit(64);
  }

  const deadline = Date.now() + WAIT_MINUTES * 60_000;
  for (;;) {
    const state = read(repo, number, allowCiChanges);
    const { failed, pending } = mergeBlockers(state);
    if (failed.length) {
      console.error(`#${number} will not merge:`);
      for (const b of [...failed, ...pending]) console.error(`  - ${b}`);
      process.exit(1);
    }
    if (pending.length) {
      if (wait && Date.now() < deadline) {
        console.log(`#${number}: waiting (${pending.join('; ')})`);
        await new Promise((resolve) => setTimeout(resolve, WAIT_SECONDS_BETWEEN * 1000));
        continue;
      }
      console.error(`#${number} is not ready yet:`);
      for (const b of pending) console.error(`  - ${b}`);
      console.error(wait ? `Still waiting after ${WAIT_MINUTES} minutes.` : 'Run again with --wait to wait for it.');
      process.exit(2);
    }
    const sha = state.pr.head.sha;
    if (dryRun) {
      console.log(`#${number}: would merge ${sha.slice(0, 7)} (dry run, nothing merged)`);
      return;
    }
    // `sha` makes GitHub refuse the merge if the head moved after it was judged.
    // The explicit message keeps skip tokens off main (see SKIP TOKENS above).
    api(`repos/${repo}/pulls/${number}/merge`, { method: 'PUT', fields: { merge_method: 'squash', sha, ...squashMessage(state.pr) } });
    console.log(`#${number}: merged ${sha.slice(0, 7)}`);
    return;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
