#!/usr/bin/env node
/**
 * On a push to main: did CI already pass on exactly these files?
 *
 * Every merge is a squash of one pull request. When that pull request was
 * level with main, the commit that lands holds the same tree, byte for byte,
 * as the pull request's head, and CI already passed on that head. Running the
 * whole suite again on main then proves nothing new, so this sets the tier to
 * `none` and CI stops after the secret scan and the workflow check.
 *
 * When the pull request was behind main, the two trees differ: main now holds
 * a combination nobody tested. The suite runs, but a `full` tier drops to
 * `fast` when the pull request's head passed CI: lint, the contract checks,
 * the unit tests, the build and the mobile typecheck run on the combination
 * (they catch two merges that no longer fit together, such as a renamed
 * export), while Storybook and Playwright, which already passed on the pull
 * request's own files, do not run a second time. CI on main does not gate the
 * deploy either way; it reports. Every pull request still gets the full tier
 * before it can merge.
 *
 * Any doubt (no pull request, no green run, an API error) leaves the tier
 * alone. This never fails the job.
 *
 * It is not a merge gate. The run it trusts is the newest pull_request run of
 * .github/workflows/ci.yml on the pull request's head commit, from this
 * repository. GitHub no longer lists a merged pull request on its runs, so
 * the stricter "this PR against main" test that scripts/auto-merge.mjs applies
 * before a merge cannot be repeated here; the tree comparison is what makes
 * the skip safe.
 *
 * Env: GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN (actions: read,
 * pull-requests: read), PLOT_CI_TIER (from scripts/ci-tier.mjs). Needs git and the checked-out commit.
 *   node scripts/ci-already-tested.mjs --write-env "$GITHUB_ENV"
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const CI_PATH = '.github/workflows/ci.yml';

/**
 * The pull request whose squash merge is this commit, or null.
 * @param {Array<object>} pulls GET /commits/{sha}/pulls
 */
export function mergedPull(pulls, sha) {
  const mine = (pulls || []).filter((p) => p.merge_commit_sha === sha && p.merged_at && p.base?.ref === 'main');
  return mine.length === 1 ? mine[0] : null;
}

/**
 * True when the newest pull_request run of the CI file on `headSha`, from
 * this repository, succeeded. `runs` are newest first.
 *
 * A run skipped for a draft never outranks one that ran on the same commit.
 * Pushing and marking a pull request ready in the same second starts two
 * runs with one created_at, in either order; the draft's is skipped and the
 * other is the one that tested the files. #2239 merged green on 2027-01-01
 * and was reported as merged before CI passed, because the skipped run came
 * first. scripts/merge-pr.mjs applies the same rule before it merges.
 */
export function headPassedCi(runs, headSha, repo) {
  const counting = (runs || []).filter((w) => w.path === CI_PATH
    && w.event === 'pull_request'
    && w.head_sha === headSha
    && w.head_repository?.full_name === repo);
  const latest = counting.find((w) => !(w.status === 'completed' && w.conclusion === 'skipped')) ?? counting[0];
  return Boolean(latest) && latest.status === 'completed' && latest.conclusion === 'success';
}

/**
 * The tier CI on main should run, given what the pull request already proved.
 * @param {{ tier: string, sameTree: boolean, headPassed: boolean }} a
 */
export function mainTier({ tier, sameTree, headPassed }) {
  if (!headPassed) return tier;
  if (sameTree) return 'none';
  return tier === 'full' ? 'fast' : tier;
}

async function main() {
  const args = process.argv.slice(2);
  const writeEnv = args[args.indexOf('--write-env') + 1];
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GH_TOKEN: token } = process.env;
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const api = async (path) => {
    const res = await fetch(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'plot-ci',
      },
    });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  };

  const pr = mergedPull(await api(`/repos/${repo}/commits/${sha}/pulls`), sha);
  if (!pr) return 'no single merged pull request for this commit';

  // refs/pull/N/head outlives the branch, which is deleted on merge.
  git('fetch', '--no-tags', '--quiet', 'origin', `refs/pull/${pr.number}/head`);
  if (git('rev-parse', 'FETCH_HEAD') !== pr.head.sha) return `#${pr.number}'s head moved`;
  const sameTree = git('rev-parse', 'FETCH_HEAD^{tree}') === git('rev-parse', `${sha}^{tree}`);

  const runs = await api(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${pr.head.sha}&event=pull_request&per_page=50`);
  const headPassed = headPassedCi(runs.workflow_runs, pr.head.sha, repo);
  if (!headPassed) return `no green CI run on #${pr.number}'s head`;

  const tier = process.env.PLOT_CI_TIER || 'full';
  const next = mainTier({ tier, sameTree, headPassed });
  if (next === tier) {
    return `#${pr.number} was behind main when it merged, so main holds files CI has not seen together`;
  }
  if (writeEnv) appendFileSync(writeEnv, `PLOT_CI_TIER=${next}\n`);
  console.log(sameTree
    ? `Same files as #${pr.number}'s head (${pr.head.sha.slice(0, 7)}), which CI passed. Skipping the suite.`
    : `#${pr.number} was behind main, so the combination is checked, but its head (${pr.head.sha.slice(0, 7)}) passed the full suite: running ${next}, not ${tier}.`);
  return null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then((why) => { if (why) console.log(`Running the suite: ${why}.`); })
    .catch((err) => console.log(`Running the suite: could not check (${err.message}).`));
}
