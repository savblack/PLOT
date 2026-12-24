# CI minutes

All CI runs on GitHub Actions. Pull-request and `main` validation is
`.github/workflows/ci.yml` (workflow `CI`, job `check`). Scheduled jobs
(backups, publishing, data refreshes, the write-path check) are the other files
in `.github/workflows`. What each one does when it fails is in
`docs/ops/monitoring.md`.

Runners cost nothing only while the repository is public. An earlier version
of this page said Actions were simply free, and the workflows were written as
if that would always hold. On a private repository GitHub Free includes $12 of
runner time a month, which is 2,000 minutes on the standard Linux runner
($0.006 a minute). The macOS runner costs $0.062 a minute, about ten times as
much. Every job is rounded up to a whole minute, so a job that runs for four
seconds costs a minute. With no payment method on the account, workflows stop
when the allowance runs out.
https://docs.github.com/en/billing/concepts/product-billing/github-actions

## What it costs

Measured from the GitHub API for 15 to 21 December 2026 (1,764 runs): each
job's duration rounded up to a minute, macOS jobs counted ten times, skipped
jobs counted as nothing, then scaled from 7 days to 30.

| Workflow | Minutes a week | Minutes a month | After 2026-12-22 |
| --- | ---: | ---: | --- |
| CI on pull requests (227 runs) | 1,097 | 4,700 | About 3,900. Release PRs no longer rebuild on every merge. |
| CodeQL (GitHub's own scan) | 1,088 | 4,660 | Not billed. It stops on a private repository; see below. |
| Supabase deploy guard | 677 | 2,900 | 0. Removed. |
| CI on `main` (91 runs) | 408 | 1,750 | About 1,300. Skipped when the merge landed files CI had already passed. |
| PR title check | 289 | 1,240 | 0. Now a step inside CI. |
| Weekly marketing batch (macOS) | 250 | 1,070 | About 100. On Linux since 2026-12-24, so one 22 minute run a week counts about 23, not 230. |
| Staging SQL tests | 245 | 1,050 | Unchanged. |
| Dependabot auto-merge | 151 | 650 | About 40. Starts a runner for Dependabot's branches only. |
| Supabase deploy | 113 | 480 | Unchanged. |
| Auto-merge agent fixes | 106 | 450 | Under 30. The week caught only the first two days of the Worker's 15 minute starts; a full month of those is 2,880. |
| Release please | 91 | 390 | About 10. |
| Dependabot's own update jobs | 79 | 340 | Not billed. |
| `cron-health` (switched off in GitHub since) | 53 | 230 | 0 |
| Everything else (backups, daily checks, deploys, a mobile build) | 210 | 900 | About 760 |
| **Total** | **4,857** | **20,800** | **About 8,600** |

The "after" column assumes the same week again: about 32 CI runs on pull
requests a day and 13 merges a day.

**That does not fit in 2,000 minutes.** Pull-request CI alone is about twice
the allowance. Removing the waste was necessary and is not sufficient. What
would close the gap, largest first:

- Fewer CI runs on pull requests, or a runner that is not GitHub's. One run
  costs about five minutes, and 68 of that week's 227 runs failed. A
  self-hosted runner costs no minutes.
- Move the weekly batch to Linux (saves about 970 a month). Done on
  2026-12-24: `marketing/lib/cli-runner.mjs` now sandboxes the copy worker with
  bubblewrap on Linux and `sandbox-exec` on a Mac. Expect the run to take
  somewhat longer on a private repository's smaller Linux runner (see below).
- Run the Staging SQL tests on pull requests less often. They run on every
  push to a pull request that touches a migration, five and a half minutes
  each. Their path filter is already as narrow as what they read.
- Pay for the difference. 6,600 Linux minutes over the allowance is about $40
  a month. GitHub Pro ($4 a month) raises the allowance to $18, which is 3,000
  minutes.

### Measured again, 2026-12-24

From the GitHub API, 24 November to 24 December 2026 (5,008 runs), counted the
same way: each job rounded up to a minute, macOS counted ten times.

- **30 days: about 13,300 minutes.** The last 7 days alone were 5,250 (112
  merged pull requests, about 30 CI runs a day).
- **Since the 2026-12-22 cuts (46 hours): 1,256 minutes**, about 19,500 a month
  at that pace. CI was 672 of it (133 runs, about 5 minutes each), CodeQL 383
  (not billed once private), Staging SQL tests 103, Supabase deploy 45, and
  everything else under 60 together. Dependabot auto-merge and Auto-merge agent
  fixes started 286 times and cost nothing: every run skipped at the job level.
- **Scheduled jobs on their own** (no merges at all): about 1,350 a month, of
  which the weekly marketing batch on macOS is about 860 (one 20 to 45 minute
  run a week, times ten). The rest: Staging SQL tests 155, adult title health
  120, nightly backup 75, Staging import 63, weekly storage backup 35, and the
  weekly data syncs and reports about 25.
- **Each merged pull request** costs about 15 to 20 minutes: 2 to 3 CI runs on
  the pull request, one on `main` (skipped when it was level with `main`), the
  Supabase deploy when it touches `supabase/`.

So a quiet month fits only with the batch off GitHub's Mac (it moved to Linux
on 2026-12-24). With the batch at
860, about 650 minutes are left for pull requests, roughly 35 merges a month.
With the batch on a self-hosted runner (free) or on Linux, about 1,400 are
left, roughly 75 merges. A sprint like the week of 17 December (112 merges)
does not fit either way.

Private repositories also get smaller runners: a standard Linux runner is
2 cores and 7 GB on a private repository, 4 cores and 16 GB on a public one
(https://docs.github.com/en/actions/reference/runners/github-hosted-runners).
CI uses two Playwright workers and the build in parallel, so expect each CI
run to take longer, and cost more minutes, after the switch. Measure the first
private week before trusting the numbers above.

Cut on 2026-12-24:

- CI keeps Deno's download and type-check cache and Playwright's browser
  between runs (`actions/cache`). The edge function typecheck took about 53
  seconds of every run, re-downloading and re-checking all 35 functions, and
  the browser download about 18.
- The Staging SQL tests and the Staging import check run weekly (Monday) instead
  of daily. Both still run on every pull request that changes what they test,
  and Staging only changes through those pull requests. Saves about 190 a
  month.

### What stops working on a private repository (GitHub Free)

Checked on 2026-12-22 against the repository's settings and GitHub's plan
pages (https://docs.github.com/en/get-started/learning-about-github/githubs-plans,
https://docs.github.com/en/code-security/getting-started/github-security-features):

- **Branch protection.** Protected branches are a paid feature on private
  repositories. The rule that `main` needs the `check` job, and the ban on
  force-pushes and on deleting `main`, stop being enforced. GitHub Pro restores
  them.
- **CodeQL code scanning.** Public repositories only, unless GitHub Code
  Security is bought. `scripts/auto-merge.mjs` requires a CodeQL result for the
  exact commit, so **no `agent-fix` pull request will merge by itself once the
  repository is private** until that requirement is changed. That is a
  decision for Savannah, not a tidy-up.
- **Secret scanning and push protection.** Public repositories only, unless
  GitHub Secret Protection is bought. `scripts/scan-secrets.sh` in CI still
  runs.
- **Dependabot** alerts, security updates and version updates keep working.
- **GitHub Pages** is not used (the sites are on Cloudflare Pages, which does
  not care whether the repository is private).

## History

- 2026-09-19: PR and `main` validation moved from GitHub Actions to CircleCI,
  to save Actions minutes while the repository was private.
- 2026-11-12: scheduled jobs confirmed to live only on GitHub (the CircleCI
  schedule triggers had never been created; the GitHub workflows were the only
  copies that ever ran).
- 2026-11-12: CircleCI removed. The repository is public, so validation moved
  back to `.github/workflows/ci.yml`. Disconnect the project in CircleCI's
  dashboard if it is still listed there; nothing in this repository reads it.
- 2026-12-22: measured ahead of making the repository private again, and the
  polled and duplicate runs removed (the table above).

GitHub billing reference:
https://docs.github.com/en/billing/reference/actions-runner-pricing

## How much of the suite runs

`scripts/ci-tier.mjs` prints `none`, `fast`, or `full` from the diff against `origin/main`. On `none`, CI skips every step after the secret scan. `fast` runs lint, unit tests, the contract checks, the production build, and the mobile typecheck. `full` adds the web Storybook build, Storybook interaction tests, and Playwright.

| Tier | When | What runs |
| --- | --- | --- |
| `none` | `docs/**`, root `*.md`, and `marketing/**/*.md` only | Secret scan, then stop |
| `fast` | Everything else that is not visual, including `packages/core`, Supabase, and scripts | Lint, tests, contract checks, build, mobile typecheck |
| `full` | `apps/web`, `apps/website`, `apps/mobile`, `packages/ui`, token files, `*.stories.*`, a `full-ci` label, or `[full-ci]` in the commit message | Fast, plus web Storybook, interaction tests, and Playwright |

The iPhone app's Storybook and the marketing site's Storybook were both removed on 2026-12-18. Chromatic was removed on 2026-11-12. The `full-ci` label is read from the pull request when the run starts; add it, then push again.

A commit message containing `[skip ci]` skips CI entirely. Use that for a work-in-progress push that exists only so a cloud agent can resume. Do not open a pull request for that push.

A newer push to the same pull request cancels the older CI run. Pushes to `main` are never cancelled, because each one deploys.

On `main`, CI first asks whether the commit is the squash of a pull request whose head had exactly the same files and had already passed CI (`scripts/ci-already-tested.mjs`). That is the case whenever the pull request was level with `main` when it merged, about a third of merges in the measured week. The suite is then skipped: running it again on identical files proves nothing. When the pull request was behind `main`, the merge produced a combination of files nobody tested, and the suite runs at the tier above. Branch protection does not require branches to be up to date, so that second case is the common one, and it is the only reason to run CI on `main` at all. CI on `main` does not gate the deploy; Cloudflare deploys the push either way.

CI also checks that the pull request title is a conventional commit, because the title (or a single commit's subject) is what a squash lands and release-please reads it. This was a separate workflow, `pr-title.yml`, that started a runner on every open, edit and push. Editing a title no longer starts anything. If the check fails, fix the title and re-run the failed job: the step reads the title as it is now. `scripts/auto-merge.mjs` checks it again before a merge. Rules: `scripts/lib/prTitle.mjs`.

A Cursor Automation that only comments does not change the tier. One that pushes a commit starts a new CI run, classified from that new diff. A trigger on "CI completed" still fires when a docs-only run stopped after the secret scan.

The weekly marketing batch stays a GitHub Actions job (on Linux since 2026-12-24, macOS before) until a Saturday of copy from the coding Grok agent has been compared with it. That agent's assignment is `marketing/copy/GROK-HANDOFF.md`. It downloads the run's artifact and runs `node marketing/copy/check.mjs` once. It does not run the weekly command. Alix does not write this comparison. This schedule stays on.

## Guardrails

- PRs and `main` pushes run CI at the tier above. A docs-only push does not install or build. An app change on `main` still runs the full tier unless the same files already passed on its pull request (see above).
- Nothing here is polled. `auto-merge.yml` was started every 15 minutes, twice over (its own schedule and the uptime-watch Worker), for a label two pull requests have ever carried. It now starts when CI finishes green on a labelled pull request, when the label is added, or by hand. CI marks its run title with `[agent-fix]` for a labelled pull request, and that mark is the only thing `auto-merge.yml` reads from the event, to decide whether to start a runner. It decides nothing about merging.
- Two flows merge on CI's result, and both identify it by its file,
  `.github/workflows/ci.yml`, never by the name "CI" or "check", which any
  workflow can borrow:
  - `scripts/auto-merge.mjs` requires the latest run of that file on the exact
    head commit, for that PR against `main` (or a push to `main`), to have
    succeeded.
  - `dependabot-automerge.yml` wakes on `workflow_run` of `CI` for a
    `dependabot/` branch, then re-reads
    the latest `pull_request` run of that file against `main` for the commit
    from the API, and merges only a PR that run belongs to.
  - Why "against `main`": a `pull_request` run uses its base branch's copy of
    `ci.yml`. A second PR with the same head and a decoy base could otherwise
    report a green run for the same commit.
- `scripts/lib/autoMergePolicy.mjs` keeps any change to `ci.yml`,
  `dependabot-automerge.yml` or the tier rules (`scripts/ci-tier.mjs`,
  `scripts/agent/ciTier.mjs`) waiting for Savannah, so an agent fix cannot
  loosen the checks it is judged by.
- `auto-merge.yml` runs from `main` on both of its triggers (`workflow_run`
  and `pull_request_target`), and checks out `main`. A pull request cannot
  change the workflow or the script that judges it.
- Branch protection on `main` (since 2026-11-12) requires the `check` job from
  GitHub Actions (app id 15368). Admins may bypass it; release-please PRs need
  that, since they do not start CI. Force-pushes and deleting `main` are off.
- Dependabot opens one grouped pull request a week per ecosystem for minor and
  patch updates. It opens none for major versions or for React (pinned by the
  iPhone app's Expo SDK), which could never merge by themselves and cost a CI
  run on every rebase. See the comments in `.github/dependabot.yml`.
- Do not add a schedule to save a few minutes of waiting. GitHub starts
  schedules hours late here anyway, and a `*/15` schedule is 2,880 minutes a
  month by itself. Start from the event.
