#!/usr/bin/env node
/**
 * On a push to main: did this commit arrive the safe way?
 *
 * The last step of .github/workflows/ci.yml on main. It fails the run (a red
 * run in the Actions tab, which the weekly report lists) when the commit is
 *   - not the squash merge of exactly one pull request into main, or
 *   - the merge of a pull request whose head commit had no green
 *     pull_request run of .github/workflows/ci.yml.
 *
 * WHY. While the repository is public, branch protection stops both. A
 * private repository on GitHub Free has no branch protection, so a direct
 * push, or `gh pr merge` on a red or unfinished pull request, would land on
 * main and deploy with nothing saying so. scripts/merge-pr.mjs, auto-merge.mjs
 * and dependabot-automerge.yml each check CI before they merge; this is the
 * after-the-fact record for everything that went round them. It cannot undo
 * the merge, and it does not send an email: by docs/ops/monitoring.md a new
 * check stays out of the urgent list unless Savannah says otherwise.
 *
 * A GitHub outage (5xx, network) is a warning, not a failure: a red run must
 * mean a bad merge, not a hiccup. A refused token (401, 403) fails, because
 * it would otherwise turn the check off for good without anyone noticing.
 *
 * Env: GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN (actions: read,
 * pull-requests: read).
 *   node scripts/ci-merge-audit.mjs
 */
import { headPassedCi, mergedPull } from './ci-already-tested.mjs';

/**
 * The problem with how this commit reached main, or null when it is fine.
 * Pure, so it can be tested.
 * @param {Array<object>} pulls  GET /commits/{sha}/pulls
 * @param {Array<object>} runs   ci.yml pull_request runs on the PR's head, newest first
 */
export function auditMerge(pulls, sha, runs, repo) {
  const pr = mergedPull(pulls, sha);
  if (!pr) return 'This commit reached main without a pull request (or as more than one). Every change should go through a pull request and pass CI first.';
  if (!headPassedCi(runs, pr.head.sha, repo)) {
    return `Pull request #${pr.number} was merged before CI passed on its last commit (${pr.head.sha.slice(0, 7)}). Merge with \`pnpm run pr:merge -- <number>\`, which waits for CI.`;
  }
  return null;
}

async function main() {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GH_TOKEN: token } = process.env;
  const api = async (path) => {
    const res = await fetch(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'plot-ci',
      },
    });
    if (!res.ok) throw Object.assign(new Error(`${path}: ${res.status}`), { status: res.status });
    return res.json();
  };
  const pulls = await api(`/repos/${repo}/commits/${sha}/pulls`);
  const pr = mergedPull(pulls, sha);
  const runs = pr
    ? (await api(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${pr.head.sha}&event=pull_request&per_page=50`)).workflow_runs
    : [];
  return auditMerge(pulls, sha, runs, repo);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then((problem) => {
      if (!problem) {
        console.log('This commit is the merge of a pull request that passed CI.');
        return;
      }
      console.log(`::error title=Unchecked change on main::${problem}`);
      process.exitCode = 1;
    })
    .catch((err) => {
      if (err.status === 401 || err.status === 403) {
        console.log(`::error title=Merge audit::GitHub refused the token, so this check cannot run (${err.message}).`);
        process.exitCode = 1;
        return;
      }
      console.log(`::warning title=Merge audit::Could not check how this commit reached main (${err.message}).`);
    });
}
