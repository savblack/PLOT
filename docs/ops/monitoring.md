# How Plot looks after itself

This is the one page that lists every automatic job Plot runs: what it does, when it
runs, and what happens if it fails. It was rewritten on 22 Dec 2026, when every alert
was folded into two channels, plus one email per piece of feedback. If you add, remove or reschedule a job, change this page
in the same pull request.

## The two channels

Plot tells Savannah about problems in exactly two ways. Feedback is a third, separate
kind of email, described under them.

1. **One urgent email, straight away.** Only for the short list below. The subject
   always starts with `Plot Update:`, and the body always has the same four lines: what
   happened, whether people using Plot are affected, what was done automatically, and
   what she needs to do. A last small line carries the technical detail for whoever
   does the fix.
2. **One weekly report email.** Everything else. Nothing on this page emails or files
   anything for a non-urgent failure. The failure leaves a record (a red run in GitHub
   Actions, a merged pull request, a row in the database), and the
   weekly report reads those records.

**One email per piece of feedback.** When someone sends feedback from the app, she gets
one email straight away. The subject starts with `Plot Feedback:` followed by the start
of what they wrote. Its first line says where it was sent from, such as
"Website on desktop, Chrome on macOS, /search" or "iPhone app 1.10.0, iOS 18.2,
Settings screen". Nobody is asked for that: the apps record it when the feedback is
sent (`packages/core/clientContext.js`), and feedback from an iPhone build older than
that says "Not recorded". The body then says what they wrote and who sent it (username
and email address when they were signed in), and has an "Open in Linear" link.

**Feedback is added to Linear.** Each piece of feedback also becomes one issue in the
Linear project Plot (team Susumu House), in Triage, labelled "User feedback" plus Bug,
Feature or Improvement for the kind the person chose. The issue carries what they
wrote and the same "Sent from" line, but not their email address or username. An abuse
report becomes an issue the same way, labelled "User feedback". If Linear cannot be
reached, the email still goes and says so, the row keeps `linear_sync_error`, and a
retry (`{"backfill":true}` to the function, from a service-role caller) adds the issue
later without a second email. Only the live project does this: test feedback on Staging
is emailed and not added to Linear. Both functions need the `LINEAR_API_KEY` edge
secret; the ids are in `supabase/functions/_shared/linearConfig.js`. Notion is no
longer used. `notify-feedback` sends the email and
`supabase/functions/_shared/feedbackEmail.js` writes it. It is not an urgent email and
does not use the `Plot Update:` subject. Abuse reports do.

**Profile photo check.** `screen-avatar` runs on every upload to the `avatars`
bucket (trigger `trg_screen_avatar`, `20261229110000`) and asks OpenAI's
moderation endpoint about the image. It needs the `OPENAI_API_KEY` edge function
secret on each project. Without the key, or when OpenAI is down, it removes
nothing and logs an error to PostHog under the service name `screen-avatar`:
that error is the only sign the check is not running. A photo it takes down
leaves one row in `public.avatar_removals` (who, when, which categories; never
the image). The person can read their own rows, and they are in their data
export (`20261229120000`); only the service role can write them. It sends no
email.

Nothing opens, comments on or closes a GitHub issue any more. The tracker is Linear
(see `docs/agents/issue-tracker.md`).

## What is urgent

| What went wrong | Who notices | How often it emails |
|---|---|---|
| The web app, the database, Plot's server functions or movie and TV information stopped working for people | `uptime-watch` Worker, every 5 minutes | Once when it starts, once when it is working again |
| Payments: the server function that tells the app whether people can pay is down | `uptime-watch` (same check as above) | Same |
| Payments: Stripe's payment updates are not reaching Plot | `uptime-watch`, every 5 minutes | Once when it starts, once when they arrive again |
| The database stopped answering and was restarted automatically, or the restart failed | `uptime-watch` | Once per restart (at most 3 a day), once per failed attempt every 2 hours |
| A new version broke the web app and the previous one was put back, or that failed | `uptime-watch` | Once per rollback (at most 3 a day) |
| Signing in or saving fails for a signed-in person on the live app | `uptime-watch`, hourly signed-in check (paused, see below) | Once when it starts, once when it clears |
| The What's On page on theplot.tv stopped showing articles | `whats-on-watch` Worker, every 30 minutes | Once when it starts, once when it is back |
| Last night's database backup, or the weekly backup of uploaded files, is missing | `backup-heartbeat` Worker, daily | Each morning while it is still missing |
| The monthly test of restoring a backup failed | `db-backup-restore-check.yml` | Once per failed run (monthly) |
| A merged database change or server update did not reach the live site | `supabase-deploy.yml` | Once per failed deploy |
| An adult-flagged title can be found through search engines | `adult-title-health.yml`, daily | Each day titles are still listed |
| Someone filed an abuse report (App Store rule: act within 24 hours) | `notify-report` edge function | Once per report |
| The weekly report could not be built or sent | `weekly-report.yml` | Once per failed run (weekly) |

Do not add to this list without Savannah's yes. A new check that is not on it must be
silent.

### How the urgent email is built

One module writes every urgent email, so they all read the same:
`supabase/functions/_shared/urgentEmail.js`. Three kinds of sender use it.

- **Workers** import it directly and send through Resend with their own
  `RESEND_API_KEY`, `ALERT_FROM` and `ALERT_EMAIL` (in each `wrangler.toml`).
- **Workflows** call `.github/scripts/urgent-email.sh`, which runs the same module
  through Node. It uses the repository secrets `RESEND_API_KEY` and
  `MARKETING_ADMIN_EMAIL`.
- **Edge functions** import it from `../_shared/urgentEmail.js` (`notify-report`).

Workers remember the last state, so a problem that lasts sends one email when it starts
and one when it clears. Reminders while it lasts are no longer sent. A workflow run has
no memory (the old memory was a GitHub issue), so the four workflows above email each
time they run and find the problem. They run at most once a day.

To see an email without sending it:

```bash
URGENT_DRY_RUN=1 URGENT_HEADLINE='the web app is down' \
  URGENT_HAPPENED='The web app is not loading.' URGENT_USERS='Yes.' \
  bash .github/scripts/urgent-email.sh
```

To send a real test email from a Worker, use `?test-email=1` on `uptime-watch`,
`whats-on-watch` or `backup-heartbeat` (each `wrangler.toml` header has the command).

### What a watcher no longer tells her

These were emails before 22 Dec 2026 and are now only a line in the Worker's log
(`npx wrangler tail`). They are not in the weekly report, because the report cannot
read Worker logs.

- Reminders every 6 hours while an outage lasts.
- "The watcher can't see the page": Cloudflare has turned the watcher away for 12
  hours. Until it clears, a real outage would go unnoticed.
- Anything about Staging. Staging has no users.
- "The weekly marketing batch did not start". The report shows that nothing was
  published.
- "The lifecycle emails did not finish sending".

## Workers (Cloudflare)

Cloudflare's timer fires on time, which GitHub's does not. Code is in
`apps/web/workers/<name>`. A merge to `main` deploys any Worker it changed.

| Worker | What it does | When | If it fails |
|---|---|---|---|
| `uptime-watch` | Checks the web app loads, movie and TV information arrives, the server functions answer, the database answers, and Stripe is delivering payment updates. Restarts the database after 15 minutes down. Puts the previous web app version back if a version under 30 minutes old broke it. | Every 5 minutes | Urgent email |
| `uptime-watch`, weekly start | Starts the weekly marketing batch at 5:30am Monday, Sydney time. | Sunday 18:30 and 19:30 UTC (one of the two acts) | Nothing. The report shows nothing published. |
| `uptime-watch`, signed-in check | A test account signs in, saves a watched title and removes it, on Staging and on the live app. | Hourly. **Paused** since 15 Dec 2026: kept off to protect the free database. | Urgent email for the live app. Nothing for Staging. |
| `uptime-watch`, database checks | Starts `cron-health.yml` on time and records whether it has run. | Hourly. **Paused** with the signed-in check: kept off to protect the free database. | Nothing |
| `whats-on-watch` | Loads theplot.tv/whats-on the way a visitor does and checks it shows articles. | Every 30 minutes | Urgent email |
| `backup-heartbeat` | Checks that last night's database backup, and the weekly copy of uploaded files, are in storage. | Daily, 05:00 UTC | Urgent email |
| `lifecycle-mail` | Sends each new account the welcome and follow-up emails for its first 14 days, through Brevo (#2083). | Daily, 16:10 UTC. **Switched off** (`LIFECYCLE_SEND_ENABLED = "false"`): going live is a separate step. | Nothing. The next day's run picks up anyone missed. |
| `tmdb-proxy` | Fetches movie and TV information for the apps and holds the TMDB key. | On every request | `uptime-watch` notices: urgent email |
| `title-guard` | Limits how fast one visitor can load public title pages. | On every request | Nothing |
| `newsletter-limit` | Limits how fast one visitor can submit the newsletter form. | On every request | Nothing |
| `maintenance` | Shows a "back soon" page across both sites. Off unless someone turns it on. | Only when switched on | Nothing |

What `uptime-watch` checks, and its automatic restart and rollback, did not change on
22 Dec 2026. Only where its messages go and how they read.

## Workflows (GitHub Actions)

Files are in `.github/workflows`. A failed run sends nothing unless the last column
says "Urgent email". Every failed run is a red run in the Actions tab, and the weekly
report lists the failed runs of the last 7 days. What these cost in minutes is in
`docs/ops/actions-minutes.md`.

| Workflow | What it does | When | If it fails |
|---|---|---|---|
| `ci.yml` | Runs the checks and tests on every change. On a merge it also checks the change came through a pull request that had passed CI (`scripts/ci-merge-audit.mjs`), which branch protection stops going wrong only while the repository is public. | Every pull request and every merge | Shows on the pull request and in the weekly report. A merge that skipped CI, or a push straight to `main`, is a red run on `main`. |
| `auto-merge.yml` | Merges an agent's small fix once every check is green (#2081: started by CI finishing, not by a timer). If the fix needs her, it leaves a `needs-savannah` comment on the pull request. | When CI finishes green on a pull request labelled `agent-fix` | Weekly report. The comment is on the pull request only. |
| `dependabot-automerge.yml` | Merges safe dependency updates once CI is green. | When CI finishes on a Dependabot pull request | Weekly report |
| `release-please.yml` | Keeps the release pull request and the changelog up to date. | Sunday 22:17 UTC, and when a release is merged | Weekly report |
| `supabase-deploy.yml` | Applies merged database changes to the live database and sends out changed server functions. | On a merge that changes `supabase/` | **Urgent email** |
| `workers-deploy.yml` | Sends out changed Workers. | On a merge that changes a Worker | Weekly report. Cloudflare keeps running the previous version. |
| `staging-migrate.yml` | Applies merged database changes to Staging. | On a merge that changes migrations | Weekly report |
| `staging-tests.yml` | Runs the security and database tests on Staging. | Mondays 07:10 UTC, and on pull requests that change them | Weekly report |
| `staging-import-e2e.yml` | Uploads test import files to Staging and checks they were saved. | Mondays 07:40 UTC | Weekly report |
| `migration-test.yml` | Tries a pull request's database change on a scrubbed copy. | On pull requests that change migrations | Shows on the pull request |
| `db-backup.yml` | Saves an encrypted copy of the database. | Nightly 03:17 UTC | Weekly report. `backup-heartbeat` sends the urgent email the next morning if no fresh copy is there. |
| `storage-backup.yml` | Saves an encrypted copy of uploaded files. | Sunday 03:47 UTC | Weekly report. `backup-heartbeat` covers it the same way. |
| `db-backup-restore-check.yml` | Rebuilds a database from the newest backup and compares it with the live one. | 1st of each month, 05:17 UTC | **Urgent email** |
| `adult-title-health.yml` | Checks no adult-flagged title is in the list of pages offered to search engines. | Daily 05:23 UTC | **Urgent email** when it finds one. Weekly report when it could not read the list. |
| `netflix-top10.yml` | Refreshes the Netflix Top 10 chart. | Wednesday 12:00 UTC | Weekly report. The chart stays a week old. |
| `streaming-top10.yml` | Refreshes the Prime, Max, Apple and Disney charts. | Wednesday 12:30 UTC | Weekly report |
| `marketing-weekly-batch.yml` | Writes and schedules the week's posts and articles. | Sunday 18:30 UTC, started on time by `uptime-watch` | Weekly report ("nothing published this week") |
| `weekly-report.yml` | Builds and sends the weekly report (`marketing/report/weekly-report.mjs`), subject `Plot Weekly Report:`. | Sunday 20:00 UTC (Monday morning in Sydney) | **Urgent email** when it could not be built or sent |
| `marketing-trending-snapshot.yml` | Saves the week's trending titles for the batch. | Sunday 22:30 UTC | Weekly report |
| `marketing-backfill.yml` | Fills a gap in past posts. | By hand only | Weekly report |
| `brevo-sync.yml` | Copies newsletter subscribers into Brevo. | By hand only | Weekly report |
| `mobile-build.yml` | Builds the iPhone app for the App Store. | By hand, or called by a release | Weekly report |
| `kill-switch.yml` | Hides one broken feature of the web app. See `docs/ops/kill-switches.md`. | By hand only (an agent or a person starts it) | Weekly report. Nothing was hidden. |
| `marketing-publish.yml` | Tops up the Buffer queue and renders missing cards. | Daily 02:00 UTC. **Paused** (switched off in GitHub): kept off to protect the free database. | Weekly report |
| `cron-health.yml` | Checks the database's own scheduled jobs ran and that the functions they call answered. | Hourly. **Paused** (switched off in GitHub since 15 Dec 2026): kept off to protect the free database. | Weekly report |
| `db-write-paths.yml` | Checks nothing in the database points at a table or rule that no longer exists, which is what makes saves fail. | Daily 06:25 UTC. **Paused**: kept off to protect the free database. | Weekly report |
| `migration-drift.yml` | Checks the live database and Staging still match the code. | Nightly 06:40 UTC. **Paused**: kept off to protect the free database. | Weekly report |
| `db-scrubbed-snapshot.yml` | Makes a copy of the database with personal data removed, for testing migrations. | Sunday 04:47 UTC. **Paused**: kept off to protect the free database. | Weekly report |

Removed on 22 Dec 2026: `self-fix-digest.yml`, the daily email listing automatic
merges. The weekly report lists merged pull requests instead. Removed earlier the same
day (#2081): `supabase-deploy-guard.yml` and `pr-title.yml`.

"Paused" above means switched off in GitHub's Actions settings, not deleted. Do not
switch one back on without Savannah's yes: each of them reads the live database.

## Scheduled jobs inside the database

These run inside the live database (pg_cron). The list is read from
`supabase/migrations`, not from the live database, so a job someone paused by hand
would not show here. None of them emails Savannah. A failed run leaves a row in the
database's own job history and, for jobs that call a server function, in that
function's log. Nothing watches those rows while `cron-health.yml` is paused, so a
failure here shows nowhere until that check is back.

| Job | What it does | When (UTC) | If it fails |
|---|---|---|---|
| `new-episode-notifications` | Creates "new episode" alerts for shows people follow. | Daily 10:00 | Nothing |
| `new-episode-evening` | Creates the same alerts that night for HBO shows on HBO Max and Disney+ originals (US and Australia). | Daily 04:30 | Nothing. The 10:00 run announces them instead. |
| `movie-release-notifications` | Creates movie release alerts. | Daily 21:45 | Nothing |
| `streaming-arrival-alerts` | Creates "now streaming" alerts. | Daily 22:15 | Nothing |
| `news-refresh` | Collects headlines for the Home news shelf. | Daily at 21:50 UTC | Nothing |
| `send-push` | Sends waiting alerts to phones. Skips the run when nothing is waiting. | Hourly at :25 (#2085) | Nothing |
| `push-receipts` | Asks whether sent alerts arrived and switches off dead devices. | Every 6 hours at :55 (#2085) | Nothing |
| `plot-import-worker` | A safety net that restarts a stuck or waiting import. Imports normally start themselves. | Every 30 minutes, at :11 and :41 (#2085) | Nothing. An open app nudges its own import. |
| `plot-import-review-sweep` | Clears import reviews nobody finished. | Daily 04:40 | Nothing |
| `brevo-lifecycle-sync` | Copies account details Brevo's emails need. | Every 4 hours at :27 | Nothing |
| `title-sitemap-refresh` | Rebuilds the list of title pages offered to search engines. | Daily 02:20 | Nothing. `adult-title-health.yml` reads the result. |
| `refresh-premium-badges` | Keeps Premium badges in step with subscriptions. | Hourly at :17 | Nothing |
| `smart-list-digest` | Builds the weekly smart list digest. | Sunday 21:00 | Nothing |
| `cron-history-purge` | Deletes old job history. | Daily 03:53 | Nothing |
| `pg-net-calls-purge` | Deletes old records of calls to server functions. | Daily 03:58 | Nothing |
| `pg-stat-statements-reset` | Resets the database's query statistics. | Sunday 00:05 | Nothing |
| `premium-alerts-people` | Keeps the Your people feed current. | Running again from 28 Dec 2026 (`20261228130100`), once that migration has merged. Paused 4 Dec to then. | The same as any other daily job |
| `premium-alerts-seasons` | Alerts for finished seasons. | **Paused** since 4 Dec 2026: the feature is hidden, and it is kept off to protect the free database. | Nothing |

Removed: `alert-email-delivery` (22 Dec 2026, #2085), `episode-drop-alerts` and
`episode-air-times` (18 Dec 2026), `marketing-linear-mirror` (17 Oct 2026).

## Server functions that run when something happens

These are edge functions (`supabase/functions`) started by an event, not a timer.

| Function | Started by | What it does | If it fails |
|---|---|---|---|
| `stripe-webhook` | Stripe, on every payment, renewal or cancellation | Switches Premium on or off and sends the Premium welcome email. | Stripe marks the update as not delivered. `uptime-watch` sees that after 15 minutes: urgent email. |
| `notify-report` | A new abuse report | Sends the urgent email and adds the report to Linear as an issue. | The report stays in the database. An email that could not be sent is logged to PostHog. |
| `notify-feedback` | New in-app feedback | Sends one `Plot Feedback:` email and adds it to Linear as an issue. | The email still goes and says the issue could not be made. The feedback row keeps the error and can be filed again. An email that could not be sent is logged to PostHog. |
| `notify-signup` | A new account | Adds the person to Brevo and sends the welcome email. Production only: a Staging account never reaches Brevo. It no longer emails Savannah about each signup. | Logged to PostHog. The weekly report counts signups. |
| `profiles-changed` | A new profile, or a change to one of the four profile details Brevo uses | Keeps the Brevo contact up to date. | Logged to PostHog |
| `import-worker` | A queued import | Saves the imported titles in the background. | The import shows as failed to the person. The 30 minute job retries. |

## Things outside this repository

These also email Savannah. They cannot be changed from the code. To have only the two
channels, switch each one off where it lives.

| What | Where to switch it off |
|---|---|
| PostHog alert **App errors affect 3+ people in a day** | PostHog, project Plot, insight **App errors: people affected daily** (https://us.posthog.com/project/471234/insights/x5mggkz6), **Alerts** button, open the alert, disable or delete it. The insight itself stays, so the weekly report can read the same number. |
| Stripe's own emails (successful and failed payments, "your webhook endpoint is failing", payout notices) | Stripe dashboard, the gear (top right), **Settings**, **Personal details**, **Communication preferences** (https://dashboard.stripe.com/settings/communication-preferences). Untick each email there. Keep disputes on: they have a deadline. |
| GitHub's own emails (a failed workflow run, a comment on a pull request such as `needs-savannah`, Dependabot alerts) | GitHub, **Settings**, **Notifications** (https://github.com/settings/notifications). Under **Actions**, untick Email. Under **Subscriptions**, untick Email for **Watching** and **Participating**, or unwatch `savblack/PLOT` from the repository's **Watch** button. |
| Cloudflare's own emails (a failed Pages build, usage notices), if any are set up | Cloudflare dashboard, account home, **Notifications** in the left menu. Disable each notification listed there. |
| Supabase's own emails (usage warnings on the free plan, project paused) | Supabase dashboard, account menu (top right), **Account preferences**. Worth keeping while the database is on the free plan: they are the only warning that it is about to be limited. |

Three stored secrets are no longer read and can be deleted when convenient:
`SIGNUP_NOTIFY_TO_EMAIL` on the Supabase project, `RESEND_API_KEY` on the
`lifecycle-mail` Worker, and `GITHUB_TOKEN` on the `uptime-watch` Worker (it opened
issues). Delete that last one only after checking `GITHUB_DISPATCH_TOKEN` is set on the
same Worker: starting the weekly batch falls back to `GITHUB_TOKEN` without it.

## Not watched

- Whether a database scheduled job ran and its server function worked, while
  `cron-health.yml` is paused.
- Whether saving works for a signed-in person, while the signed-in check is paused. The
  database check only proves the database answers.
- A watcher that Cloudflare is turning away (see "What a watcher no longer tells her").
- A payment Stripe delivered but Plot could not match to a member. `stripe-webhook`
  answers Stripe with success so it does not retry forever, and logs it to PostHog.
- Whether a server function that answered "fine" did all its work.

## Changing a watcher

Deploy steps are in each Worker's `wrangler.toml` header. Run the Worker tests with
`pnpm run test:workers` and the email's own test with `pnpm run test:unit`.
