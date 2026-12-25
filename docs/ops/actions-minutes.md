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

### Measured again, 2026-12-25

From the GitHub API (2,690 runs, 18 to 25 December 2026), counted the same way:
each job's own start and finish, rounded up to a minute, macOS counted ten times,
skipped jobs counted as nothing. "Private, a month" leaves out what GitHub does
not bill (CodeQL stops on a private repository; Dependabot's own update jobs are
free) and scales to 30 days.

| Workflow | 7 days (18 to 24 Dec) | Private, a month at that pace | 2 days (23 to 24 Dec) | Private, a month at that pace |
| --- | ---: | ---: | ---: | ---: |
| CI on pull requests | 1,763 (348 runs) | 7,560 | 573 (112 runs) | 8,600 |
| CI on `main` | 516 (133 runs) | 2,210 | 140 (40 runs) | 2,100 |
| Supabase deploy guard (removed 22 Dec) | 487 | 2,090 | 0 | 0 |
| Staging SQL tests | 344 | 1,470 | 45 | 680 |
| Weekly marketing batch (macOS until 24 Dec) | 252 | 1,080 | 2 | about 100 on Linux |
| PR title check (removed 22 Dec) | 233 | 1,000 | 0 | 0 |
| Supabase deploy | 175 | 750 | 37 | 560 |
| Dependabot auto-merge | 121 | 520 | 0 | 0 |
| Auto-merge agent fixes | 116 | 500 | 0 | 0 |
| Release please | 74 | 320 | 3 | 45 |
| Migration test | 41 | 180 | 4 | 60 |
| Adult title health | 28 | 120 | 8 | 120 |
| Staging import, Staging migrate, backups, Workers deploy, charts, iPhone build, removed digests | 121 | 520 | 15 | 230 |
| **Billed total** | **4,271** | **18,300** | **827** | **12,400** |
| CodeQL (not billed once private) | 1,610 | 0 | 492 | 0 |
| Dependabot's own update jobs (not billed) | 76 | 0 | 6 | 0 |

Every workflow is on `ubuntu-latest`. Nothing uses a GitHub macOS runner any more:
the weekly batch moved to Linux on 2026-12-24, and the iPhone build
(`mobile-build.yml`) runs on Expo's EAS servers and only waits on a Linux runner,
about 6 minutes a release.

**Not under 2,000 yet.** The two days after the 22 December cuts still project to
about 12,400 a month. Nearly all of it is pull-request work: 47 pull requests in
those two days, each with about 2.4 CI runs of about 5 minutes, one CI run on `main`,
and a deploy when it touches `supabase/`. That is about 20 minutes a merged pull
request, all in. Scheduled jobs on their own are about 400 a month. So 2,000 holds
about 80 merged pull requests a month (under 3 a day), and fewer on a private
repository's smaller runners (see below). These two days had about 23 a day.

What closes the gap, largest first. Each is Savannah's choice, not a tidy-up:

1. **Push once per pull request.** 27 of the 47 pull requests had one CI run; a
   few had 6 to 9, one per fix pushed. Running `pnpm run check` before pushing,
   and pushing work in progress with `[skip ci]`, would bring the average from
   2.4 runs to about 1.3 and save about 3,800 a month at this pace.
2. **Fewer, larger pull requests.** Five small fixes in one pull request cost one
   set of runs instead of five.
3. **A self-hosted runner** (a Mac that is switched on) costs no minutes. Only once
   the repository is private: on a public repository anyone's pull request could
   run code on that machine. `scripts/lib/autoMergePolicy.mjs` already refuses
   agent fixes that change `runs-on`.
4. **Pay the difference.** At 12,400 a month, about 10,400 over the allowance is
   about $62 a month on GitHub Free with a payment method and a budget. GitHub Pro
   ($4 a month) includes 3,000 minutes, so about $56 over, and it brings branch
   protection back on a private repository (see below).

Cut on 2026-12-25: `migration-test.yml` now stops an older run when a newer push
arrives on the same pull request, as CI already did. It runs on a throwaway copy
inside the runner, so nothing is left half done. Small (about 1 minute a run), and
nothing else could be cut without removing a check: CI on pull requests is one job
whose biggest steps are the Playwright smoke tests (about 2 minutes) and lint
(about 1).

### Cut on 2026-12-26

Measured from 60 green CI runs (23 to 25 December, each step's own start and
finish) and the 120 most recently merged pull requests. A full CI run on a pull
request bills about 5.5 minutes: the Playwright smoke tests 2.0, lint 0.75,
Storybook 0.6, unit tests 0.3, everything else about 1.8. A fast run bills about
2.5. On `main`, 16 of 22 runs were already skipped by the "same files" check
(1 minute each); the other 6 ran the suite (5 of them full, 5.8 minutes).

| Change | What it saves | Minutes a month at the 23 to 24 Dec pace |
| --- | --- | ---: |
| Full tier only for the web app. The iPhone app, the marketing site and the Workers have no Storybook or browser test since 18 Dec, but still ran both. Now `fast`. `pnpm-lock.yaml` moved the other way, to `full`: a dependency bump is what a browser test catches. | 16 of the last 120 merged pull requests drop from full to fast; 1 rises. About 2.7 minutes a downgraded run. | about 640 |
| ESLint cache (`pnpm run lint` now passes `--cache --cache-strategy content`; CI keeps `node_modules/.cache/eslint`). No rule reads another file, so a cached result for an unchanged file stays true. | Lint about 45 seconds to about 10 (locally 66 to 7). About 0.35 minutes a full run, 0.5 to 0.7 a fast one, after rounding. | about 650 |
| CI on `main`, pull request behind `main`: runs `fast` instead of `full` when the pull request's head already passed CI. Lint, contract checks, unit tests, the build and the mobile typecheck still run on the new combination; Storybook and Playwright already passed on the pull request. | About 3.6 minutes a run, on about a quarter of merges. | about 500 |
| Staging SQL tests skip a pull request push that changed none of the SQL they read (and nothing new landed on `main`), when that exact set already passed on the pull request. Keyed on the files in GitHub's merge of the branch into `main`, so a new migration on either side runs them again. Never on the Monday run. | 9 of 44 runs on pull requests with migrations, 23 to 25 Dec. About 7 minutes each. | about 150 to 300 |
| Drafts: CI, the Staging SQL tests, the migration test and the Staging import check skip a draft pull request and run when it is marked ready. AGENTS.md now tells agents to open drafts, check locally, and mark ready once. | Depends on agents following it. At 2.4 runs per merged pull request, bringing it to 1.3 saves about 3,800 (see "What closes the gap"). | not counted |
| A timeout on every job (15 had none, so a hang could run for 6 hours, 360 minutes). CI's own went from 45 to 25 minutes. | Nothing in a normal month; caps a hang. | 0 |
| **Total counted** | | **about 2,000** |

**New projection: about 10,500 a month at the 23 to 24 December pace** (was
12,400), before drafts. If agents follow the draft rule and the average falls to
about 1.3 CI runs per merged pull request, about 7,000. **Still not under
2,000.** At 23 merges a day, even one CI run per pull request (about 5 minutes)
plus one on `main` is about 4,500 a month. What remains is the number of
pull requests, not waste: under 2,000 needs fewer merges (about 8 a day with
one run each), a self-hosted runner, or paying for the difference.

Looked at and left alone:

- **Splitting the fast tier further** (mobile-only skips the web build,
  Supabase-only runs only `edge:check`). Measured: the web build is 3 seconds,
  `edge:check` 6, the website, Workers and marketing tests a few each. A fast run
  is about 2 minutes, mostly setup, lint and unit tests, so skipping those would
  not change the billed minute.
- **More Playwright workers.** The smoke tests are 141 tests in 1.9 minutes on
  2 workers. A private repository's runner has 2 cores, so more workers would
  not help there.
- **Skipping CI on a pull request push that changed only docs** after a green
  run (the handoff removal, mostly). 6 of 146 follow-up pushes, 23 to 25 Dec,
  about 170 a month. Not worth new logic in the merge gate; AGENTS.md now says
  to remove the handoff in the same push as the last change instead.
- **The pnpm store and Playwright browser** are already cached (`setup-node`'s
  `cache: pnpm`, and the browser cache since 24 Dec). Install takes 4 seconds.
- **Scheduled jobs.** About 450 a month in total, and only two are daily:
  adult title health (about 130, the check that no adult title is in the
  sitemap, a never-do rule) and the nightly backup (about 90). The rest are
  weekly or monthly: weekly marketing batch about 100, storage backup about 45,
  Staging SQL tests about 35, weekly report, Netflix and streaming top 10,
  Staging import and trending snapshot about 10 each, release please and the
  restore check about 5 each. Five are switched off in GitHub (`cron-health`,
  `db-write-paths`, `migration-drift`, `marketing-publish`,
  `db-scrubbed-snapshot`). `cron-health` is hourly with two jobs: switched back
  on it would cost about 1,440 a month by itself.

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

## Going private

Savannah's plan (2026-12-25): stay public until the minutes fit in 2,000 a
month, then make the repository private on GitHub Free.

### What stops working on a private repository (GitHub Free)

Checked on 2026-12-22 and again on 2026-12-25 against the repository's settings
and GitHub's plan pages
(https://docs.github.com/en/get-started/learning-about-github/githubs-plans,
https://docs.github.com/en/code-security/getting-started/github-security-features).
On 2026-12-25 the repository had one branch protection rule on `main` (requires
`check` from GitHub Actions, app 15368; admins may bypass; no force-push, no
deletion), no rulesets, CodeQL default setup, and secret scanning with push
protection on.

| What depends on it | What happens once private | Replacement on GitHub Free | Minutes |
| --- | --- | --- | ---: |
| **Branch protection: `main` requires CI's `check` job.** Every merge by an agent (`gh pr merge` as savblack) relied on it. | Not enforced. `gh pr merge` merges a red or unfinished pull request at once, and `gh pr merge --auto` merges at once too, because nothing is "required". | `pnpm run pr:merge -- <n> --wait` (`scripts/merge-pr.mjs`, since 2026-12-25): merges only when the latest run of `ci.yml` on the exact head, for that pull request against `main`, passed and no other check failed; merges with that SHA so a later push makes GitHub refuse. It also refuses a PR that changes `.github/workflows/`, `scripts/merge-pr.mjs`, `scripts/ci-*.mjs`, the tier rules or the secret scan unless run with `--allow-ci-changes` after a person read the change, because CI judges such a PR by its own edited copy. AGENTS.md tells agents to use it. Afterwards, CI on `main` goes red for a change that went round it (`scripts/ci-merge-audit.mjs`). | 0 |
| **Branch protection: no force-push to `main`, no deleting `main`.** | Not enforced. | Nothing on Free can stop it. Agents are told to branch off `main` and never push to it. A direct push still turns CI on `main` red (the audit above). GitHub Pro brings the rule back. | 0 |
| **`scripts/auto-merge.mjs`** (agent fixes labelled `agent-fix`) | Already checks CI itself and merges by API with the head SHA, so it does not need branch protection. But it requires a CodeQL result for the exact commit, and CodeQL will not run, so **no `agent-fix` pull request merges by itself** until this changes. Two pull requests have ever carried the label. | Savannah's choice: (a) drop the CodeQL requirement and rely on CI, the policy and gitleaks (0 minutes); (b) replace it with Semgrep's free rules, run only for `agent-fix` pull requests (about 2 minutes each, a few a month); (c) leave it, so agent fixes wait for a manual merge. CodeQL's own command-line tool may not be used on a private repository without a paid licence. | 0 to 10 |
| **`dependabot-automerge.yml`** | Unchanged. It re-reads CI's result for the exact commit from the API and merges with `--match-head-commit`. | None needed. | 0 |
| **Release pull requests** (release-please) | Unchanged. They get CI because release-please pushes with `AUTO_MERGE_TOKEN`; they merge through `pr:merge` like any other. | None needed. | 0 |
| **`supabase-deploy.yml`, `workers-deploy.yml`, Cloudflare Pages** deploy whatever lands on `main` | Same as now; without branch protection, more depends on merges going through `pr:merge`. | The two rows above. | 0 |
| **CodeQL code scanning** (default setup, about 6,900 minutes a month while public, not billed) | Stops. Code-scanning alerts and the "CodeQL" check disappear. | Nothing runs in its place by default. Semgrep on every pull request would cost about 1 minute a run, about 1,700 a month at today's pace, which does not fit. | 0 |
| **Secret scanning and push protection** | Stops. A pushed key is no longer blocked or reported by GitHub. | CI now runs gitleaks (pinned, checksummed) over every commit on the branch, as well as `scripts/scan-secrets.sh` over the final diff. Catches a key after the push rather than before it, on a repository nobody else can read. The local pre-commit hook (`git config core.hooksPath .githooks`) runs the same pattern scan before a commit. | about 0 (5 seconds a run) |
| **Dependabot** alerts, security updates and version updates | Keep working. | None needed. | as now |
| **GitHub Pages** | Not used. The sites are on Cloudflare Pages, which does not care. | None needed. | 0 |

There is no `.claude/approvals.yml` and no CODEOWNERS file, so nothing else
reads branch protection or a review requirement.

### The `[skip ci]` hole (public or private)

The repository's squash message is the pull request's body
(`squash_merge_commit_message: PR_BODY`). If that body contains `[skip ci]`,
`[ci skip]`, `[no ci]`, `[skip actions]`, `[actions skip]` or
`skip-checks: true`, GitHub starts **no** push workflow for the merge commit:
no CI on `main`, no merge audit, and no `supabase-deploy.yml`, so a migration or
an edge function change sits unapplied. It happened on #1883, #1877 and #1673,
and branch protection never stopped it. `pnpm run pr:merge`,
`scripts/auto-merge.mjs` and `dependabot-automerge.yml` now send their own squash
title and message with those tokens removed. A bare `gh pr merge`, or the
**Squash and merge** button with the body left in, still has the hole: take the
token out of the description first, or merge with `pr:merge`. The tokens are fine
in a commit pushed to a branch (that is what checkpoints use); they only matter
in what lands on `main`.

### On the day: the checklist

Before the day:

1. Check the minutes are under 2,000. Re-measure the last 7 days the way the
   table above was made, or open https://github.com/settings/billing/usage and
   filter to Actions. The pull-request pace has to fall first (see "What closes
   the gap"); at 23 merges a day it does not fit.
2. Decide what `auto-merge.mjs` does without CodeQL (the table above, options
   a to c). Until then agent fixes wait for a manual merge, which is safe.
3. Make sure every agent merges with `pnpm run pr:merge -- <n> --wait`. Once
   the repository is private, a bare `gh pr merge` is the one way left to merge
   something red.

On the day, in this order:

1. **Make it private.** github.com/savblack/PLOT, **Settings**, **General**,
   scroll to **Danger Zone**, **Change repository visibility**, **Change to
   private**, and confirm with the repository name. Stars and watchers from
   other people are removed, and forks by other people stay public as they are.
2. **Leave the branch rule where it is.** **Settings**, **Branches** still lists
   the rule for `main`, with a note that it is not enforced on this plan.
   Deleting it changes nothing now and loses it if she ever moves to Pro.
3. **CodeQL.** **Settings**, **Code security**. If **Code scanning**, **CodeQL
   analysis** still says "Default setup", choose **Disable CodeQL**.
4. **Dependabot.** Same page. Check **Dependabot alerts** and **Dependabot
   security updates** are still on.
5. **Spending.** https://github.com/settings/billing, **Budgets and alerts**.
   Keep the Actions budget at $0 (with no payment method, workflows stop when
   the 2,000 minutes run out rather than charging), and add an alert at 75% and
   90% of the included minutes so the stop is not a surprise.
6. **Apps that read the repository.** https://github.com/settings/installations.
   Open Cloudflare (Pages) and any other app listed (Claude, Cursor, Expo) and
   check each has access to `PLOT` ("All repositories", or PLOT selected).
7. **Tokens.** The fine-grained tokens `AUTO_MERGE_TOKEN` (repository secret)
   and `GITHUB_DISPATCH_TOKEN` (on the `uptime-watch` Worker) must list PLOT
   under repository access, not "Public repositories". Check at
   https://github.com/settings/personal-access-tokens.
8. **Prove it.** Merge the next pull request with `pnpm run pr:merge`, then
   check: CI on `main` is green (including the last step, "Check this commit
   reached main through a pull request that passed CI"), Cloudflare deployed it,
   and, if it touched `supabase/`, `supabase-deploy.yml` ran. On Monday, check
   the weekly batch and the weekly report ran.
9. **Measure the first private week.** Runners are smaller (see "What it costs"), so CI will
   take longer. Update this page with the real numbers.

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
- 2026-12-25: measured again (about 12,400 a month, not under 2,000 yet). The
  merge rule moved into `pnpm run pr:merge` and a check on `main`, and gitleaks
  joined CI, so neither depends on branch protection or GitHub's secret
  scanning. "Going private" added.
- 2026-12-26: drafts skip CI, the full tier is for the web app only, ESLint
  keeps a cache, CI on `main` runs `fast` for a pull request that was behind,
  the Staging SQL tests skip a repeat of SQL that already passed, and every job
  has a timeout. About 10,500 a month projected, before drafts. See "Cut on
  2026-12-26".

GitHub billing reference:
https://docs.github.com/en/billing/reference/actions-runner-pricing

## How much of the suite runs

`scripts/ci-tier.mjs` prints `none`, `fast`, or `full` from the diff against `origin/main`. On `none`, CI skips every step after the secret scan. `fast` runs lint, unit tests, the contract checks, the production build, and the mobile typecheck. `full` adds the web Storybook build, Storybook interaction tests, and Playwright.

| Tier | When | What runs |
| --- | --- | --- |
| `none` | `docs/**`, root `*.md`, and `marketing/**/*.md` only | Secret scan, then stop |
| `fast` | Everything else, including `packages/core`, Supabase, scripts, the iPhone app, the marketing site and the Workers | Lint, tests, contract checks, build, mobile typecheck |
| `full` | `apps/web` (not `apps/web/workers`), `packages/ui`, token files, `pnpm-lock.yaml`, `*.stories.*`, a `full-ci` label, or `[full-ci]` in the commit message | Fast, plus web Storybook, interaction tests, and Playwright |

The iPhone app's Storybook and the marketing site's Storybook were both removed on 2026-12-18, so since 2026-12-26 changes there run `fast`: Storybook and Playwright only test the web app. Chromatic was removed on 2026-11-12. The `full-ci` label is read from the pull request when the run starts; add it, then push again.

A commit message containing `[skip ci]` skips CI entirely. Use that for a work-in-progress push that exists only so a cloud agent can resume. Do not open a pull request for that push.

A draft pull request gets no CI run (the job is skipped, which is not a pass: every merge flow requires a successful run on the head commit, and GitHub will not merge a draft). Marking it ready (`gh pr ready`) starts the run. Until that run exists, `pnpm run pr:merge` and `auto-merge.mjs` wait rather than pass: they treat any queued or running Actions run on the head as pending (a run queued behind a concurrency group has no check yet), and a draft-skipped check as waiting for its ready-for-review run (`scripts/lib/headRuns.mjs`). The Staging SQL tests, the migration test and the Staging import check skip drafts the same way.

A newer push to the same pull request cancels the older CI run. Each push to `main` has its own concurrency group (`github.sha`), so none is dropped. Until 2026-12-25 they shared one group, and GitHub keeps only one waiting run per group: when merges landed close together, the middle one was cancelled before it started (21 of 200 runs on `main` in December 2026) and got no CI at all.

On `main`, CI first asks whether the commit is the squash of a pull request whose head had exactly the same files and had already passed CI (`scripts/ci-already-tested.mjs`). That is the case whenever the pull request was level with `main` when it merged, about a third of merges in the measured week. The suite is then skipped: running it again on identical files proves nothing. When the pull request was behind `main`, the merge produced a combination of files nobody tested, and the suite runs at the tier above, except that `full` drops to `fast` when the pull request's head passed CI (since 2026-12-26): lint, the contract checks, the unit tests, the build and the mobile typecheck catch two merges that no longer fit together, and Storybook and Playwright already passed on the pull request's own files. Branch protection does not require branches to be up to date, so that second case is the common one, and it is the only reason to run CI on `main` at all. CI on `main` does not gate the deploy; Cloudflare deploys the push either way.

CI also checks that the pull request title is a conventional commit, because the title (or a single commit's subject) is what a squash lands and release-please reads it. This was a separate workflow, `pr-title.yml`, that started a runner on every open, edit and push. Editing a title no longer starts anything. If the check fails, fix the title and re-run the failed job: the step reads the title as it is now. `scripts/auto-merge.mjs` checks it again before a merge. Rules: `scripts/lib/prTitle.mjs`.

A Cursor Automation that only comments does not change the tier. One that pushes a commit starts a new CI run, classified from that new diff. A trigger on "CI completed" still fires when a docs-only run stopped after the secret scan.

The weekly marketing batch stays a GitHub Actions job (on Linux since 2026-12-24, macOS before) until a Saturday of copy from the coding Grok agent has been compared with it. That agent's assignment is `marketing/copy/GROK-HANDOFF.md`. It downloads the run's artifact and runs `node marketing/copy/check.mjs` once. It does not run the weekly command. Alix does not write this comparison. This schedule stays on.

## Guardrails

- PRs and `main` pushes run CI at the tier above. A docs-only push does not install or build. On `main`, a squash with the same files as a pull request head that passed skips the suite; one that was behind runs `fast` (see above).
- Nothing here is polled. `auto-merge.yml` was started every 15 minutes, twice over (its own schedule and the uptime-watch Worker), for a label two pull requests have ever carried. It now starts when CI finishes green on a labelled pull request, when the label is added, or by hand. CI marks its run title with `[agent-fix]` for a labelled pull request, and that mark is the only thing `auto-merge.yml` reads from the event, to decide whether to start a runner. It decides nothing about merging.
- Three flows merge on CI's result, and all identify it by its file,
  `.github/workflows/ci.yml`, never by the name "CI" or "check", which any
  workflow can borrow:
  - `scripts/merge-pr.mjs` (`pnpm run pr:merge`, what agents use) requires the
    latest `pull_request` run of that file on the exact head commit, for that
    PR against `main`, to have succeeded, and every other check on that commit
    to be green.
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
  GitHub Actions (app id 15368). Admins may bypass it. Force-pushes and deleting
  `main` are off. It holds only while the repository is public (see "Going
  private"), so the merge rule also lives in `scripts/merge-pr.mjs`
  (`pnpm run pr:merge`), and CI on `main` reports a change that reached `main`
  without a pull request that had passed CI (`scripts/ci-merge-audit.mjs`).
- CI runs gitleaks over the branch's commits as well as `scripts/scan-secrets.sh`
  over the final diff, so secret scanning does not depend on GitHub's, which
  stops on a private repository.
- Dependabot opens one grouped pull request a week per ecosystem for minor and
  patch updates. It opens none for major versions or for React (pinned by the
  iPhone app's Expo SDK), which could never merge by themselves and cost a CI
  run on every rebase. See the comments in `.github/dependabot.yml`.
- Do not add a schedule to save a few minutes of waiting. GitHub starts
  schedules hours late here anyway, and a `*/15` schedule is 2,880 minutes a
  month by itself. Start from the event.
