# GTM automations

Living inventory of every go-to-market, content, and social automation in this
repo. Written for the product owner. The operator manual for the weekly flow
is still [`marketing/README.md`](../../marketing/README.md). This file is the
map: what runs, what starts it, where the words and pictures come from, and
where they land.

Last reviewed against the tree on October 17, 2026. Updated on December 22,
2026 for publishing without review and the weekly report (sections 4 and 13).
If a workflow, script, or
edge function named below disappears or changes trigger, update this file in
the same change.

There is no Inngest, Trigger.dev, Temporal, or third-party CMS. Articles are
rows in Supabase (`marketing_posts`), rendered by the `marketing-feed` edge
function, and proxied onto theplot.tv. Social posts are scheduled in Buffer.
Nothing waits for a person to approve it (Savannah, 2026-12-22): see
[`marketing/REVIEW.md`](../../marketing/REVIEW.md) for what publishes by itself
and how to stop something.
Copy is written by the Grok CLI on a GitHub-hosted Linux runner, signed in with a login made for GitHub alone. Claude runs only when `grok` is not on PATH.

**Changelog posts: not found.** Nothing in workflows, scripts, edge functions,
or docs plans a product changelog, release-notes feed, or "what's new" post.
The only "changelog" mentions are Dependabot's instruction to read a dependency
changelog, and a research note about Expo. Confirm whether a changelog lives
outside the repo (a private note or a manual Buffer post).

---

## How a normal week works

1. Monday 5:30am Sydney, GitHub Actions (on a GitHub-hosted Linux runner) plans the coming week, asks Grok to write
   the copy, renders social cards, and pushes as many posts as Buffer will hold.
   Each post is 9:00am America/New_York. 5:30am Monday Sydney is Sunday afternoon
   in the US, so the week runs Monday through Sunday Eastern. Buffer then uses
   that channel's hour on that ET day. A rejected copy file
   does not skip that render. If a card is still missing, the daily job renders
   it again before the top-up, and will not queue the post on a raw TMDB still.
   Sunday evening Eastern, a separate job writes the trending snapshot the
   Monday chart reads.
2. Each article is approved by the pipeline itself as soon as its copy has
   passed the copy checks and its cards have rendered. Nobody reviews it.
3. Buffer sends the social posts on the day the planner chose, at an hour
   Buffer's own schedule picked. A post can still be edited or deleted in
   Buffer before then, but nothing waits for that.
4. On the article's day it appears on
   [theplot.tv/whats-on](https://theplot.tv/whats-on).
5. Once a day, GitHub asks Buffer what actually happened, writes that back to
   the database, and fills any Buffer slots the day's sends freed.
6. Monday morning Sydney time, the weekly report email lists what went out and
   what a check dropped (section 13).

A piece that fails an automatic check is dropped and counted in that report.
It is not sent to a person. The article and its social posts do not gate each
other: taking an article down does not pull its posts out of Buffer. See
[`marketing/README.md`](../../marketing/README.md).

---

## 1. Weekly content batch

**What it is.** The production content factory. Plans posts, writes copy,
renders images, and starts the Buffer queue.

**Trigger.** A dispatch from the uptime-watch Worker at 5:30am Monday Sydney
(`apps/web/workers/uptime-watch/src/weeklyBatch.js`), GitHub's own schedule as
a late backup, and manual "Run workflow". It runs on `ubuntu-latest`, with the copy worker inside bubblewrap
(`.github/scripts/allow-bwrap-userns.sh` sets it up and the job checks it before
any secret is used). From 2026-11-12 to 2026-12-24 it ran on `macos-latest`,
because the copy worker then needed `sandbox-exec`; a Mac minute counts ten
times once the repository is private. Until 2026-11-12 it ran on the self-hosted runner
`plot-mac` (Savannah's Mac) and a LaunchAgent there did the 5:30 dispatch.

**Schedule.** Cron `30 18 * * 0` in [`.github/workflows/marketing-weekly-batch.yml`](../../.github/workflows/marketing-weekly-batch.yml).
That is 5:30am Monday Sydney during daylight time (AEDT, UTC+11) and 4:30am
Monday during standard time (AEST, UTC+10). A step waits until 5:30 when the
clock is still early. GitHub cron is UTC and does not follow Sydney daylight
time, and this repo's scheduler often starts the job hours after the cron line.
The uptime-watch Worker dispatches the same workflow at 5:30am Monday Sydney
(Cloudflare cron fires on time). If that run already succeeded, the later scheduled start exits without planning
the week again.

Posts stay 9:00am America/New_York. 5:30am Monday Sydney is Sunday afternoon in
the US, so the seven-day plan starts the next US Monday and runs through the
following Sunday. A start that slips past Monday 9:00am Eastern skips that
Monday's post.

**Entrypoints.**

- [`.github/workflows/marketing-weekly-batch.yml`](../../.github/workflows/marketing-weekly-batch.yml)
- [`marketing/scripts/automation.mjs`](../../marketing/scripts/automation.mjs) command `weekly`
- Then, in order: [`marketing/planner/plan.mjs`](../../marketing/planner/plan.mjs),
  [`marketing/planner/guides.mjs`](../../marketing/planner/guides.mjs),
  [`marketing/copy/pull.mjs`](../../marketing/copy/pull.mjs),
  the Grok CLI (isolated copy of the briefs),
  [`marketing/copy/save.mjs`](../../marketing/copy/save.mjs),
  [`marketing/generate/generate.mjs`](../../marketing/generate/generate.mjs),
  [`marketing/publish/schedule.mjs`](../../marketing/publish/schedule.mjs)

**Secrets (names only).** `CLAUDE_CODE_OAUTH_TOKEN`, `VITE_SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `TMDB_API_KEY`, `OMDB_API_KEY`, `RESEND_API_KEY`,
`MARKETING_ADMIN_EMAIL`, `BUFFER_API_KEY`, `GROK_AUTH_PASSPHRASE`,
`GROK_AUTH_JSON`. The workflow does not set `XAI_API_KEY`. Grok signs in with
a login made for GitHub alone, restored at the start of each run from the
newest `grok-auth` artifact (encrypted with `GROK_AUTH_PASSPHRASE`) and saved
again at the end, because Grok replaces its refresh token on every refresh.
`GROK_AUTH_JSON` only seeds the first run. Renewing it: `marketing/README.md`.
`CLAUDE_CODE_OAUTH_TOKEN` is for the week where `grok` is missing. The copy
worker itself is given a stripped environment (no database or Buffer key) plus
`HOME`, so it can read that login. See
[`marketing/lib/cli-runner.mjs`](../../marketing/lib/cli-runner.mjs).

**Outputs.**

- Rows in `marketing_posts` (status `approved` when render succeeds, `failed` when it does not; rejected copy leaves the row `planned` with the reason in `error`) and `marketing_post_publications`.
- JPEG cards in the public Supabase Storage bucket `marketing`.
- A private HTML week sheet used to be uploaded to bucket `marketing-review`
  (`week.html`). That upload stopped; build a local sheet with
  `marketing/preview/week.mjs` if you need one.
- A `reply-drafts` artifact, when there were comments to answer: suggested replies for the weekly report (`marketing/replies/drafts.mjs`). Comments are not connected yet, so today there is none.
- A `marketing_batch_runs` row with `run_type = 'generate'`.
- Buffer scheduled posts, as many as each channel's cap allows.

**Dependencies.** The Grok CLI, one pinned build downloaded each run and checked against
a checksum kept in the workflow (how to move to a newer build is in the comment above
that step), and the carried login above. Claude Code CLI `@anthropic-ai/claude-code@2.1.226` only when `grok`
is not on PATH. Playwright Chromium, TMDB, OMDb, Wikipedia (research pack),
Supabase, Buffer, Resend.

**How it works.**

1. The planner looks at the next seven days and inserts post rows that do not already exist. The day decides the type (see Cadence below). Thin days simply get fewer posts.
2. A second planner adds up to four web-only SEO guides ("best of" and "if you liked"). Those never go to social.
3. Each post that still needs words gets a markdown brief under `marketing/copy/jobs/`.
4. Grok reads [`marketing/copy/AGENT.md`](../../marketing/copy/AGENT.md) and each brief, searches the web for the article, and writes one JSON file per post. It runs in a temp folder so it cannot see `.env`. The same checker in `save.mjs` accepts or rejects that JSON.
5. `save.mjs` checks the JSON against the copy contract. Bad copy is rejected and that post stays `planned`. Good copy is stored as both `copy` (what we will use) and `generated_copy` (what the model first wrote), and the row moves to `copy_ready`. A rejection does not stop the rest of the week. The workflow still fails at the end so the rejected files are visible. On 4 October 2026 this exit used to happen *before* rendering, which is why a week reached `copy_ready` with `media` null.
6. Playwright screenshots the HTML card templates into portrait (1080x1350) and landscape JPEGs and uploads them to `marketing/<post id>/card-0-portrait.jpg` and `card-0-landscape.jpg`. The website hero is a plain TMDB still, not the branded card. Trending charts are the exception: the branded chart is the hero. `question` posts stay text-only. `guide` posts get no social card.
7. Each rendered post is set `approved` (`nextStatus` in `marketing/lib/pipelineGate.mjs`), which is what puts its article on /whats-on on its day. No email is sent. A row still at `needs_review` predates 2026-12-22 and is left unapproved.
8. It then pushes social copy into Buffer, as scheduled posts, for posts whose cards exist. It does not attach a TMDB still when the card is missing. Those rows stay `queued` and the daily job renders them again. Nothing is pushed while the repository variable `BUFFER_PUSH_ENABLED` is `0` (it has been since 2 December 2026).

Local equivalent: `pnpm run mkt:plan` through `mkt:generate` and `mkt:schedule`, or from `marketing/`: `pnpm run weekly`. A local weekly run uses Grok when `grok` is on PATH, otherwise Codex. That matches production on this Mac. Pass `--copy-runner=claude` or `--copy-runner=codex` to force a different writer.

---

## 2. Buffer scheduling

**What it is.** The only thing that puts posts on X, Instagram, and Threads.
Nothing in this repo sends social posts itself anymore.

**Trigger.** End of the weekly batch, and again at the end of the daily reconcile (section 3) to top the queue up. Also `workflow_dispatch` input `retry_failed` on the daily workflow, and `pnpm run mkt:schedule`.

**Schedule.** No cron of its own. It rides the weekly and daily workflows.

**Entrypoints.** [`marketing/publish/schedule.mjs`](../../marketing/publish/schedule.mjs), [`marketing/publish/buffer.mjs`](../../marketing/publish/buffer.mjs), [`marketing/publish/payload.mjs`](../../marketing/publish/payload.mjs).

**Secrets.** `BUFFER_API_KEY`. Optional overrides `BUFFER_CHANNEL_TWITTER`, `BUFFER_CHANNEL_INSTAGRAM`, `BUFFER_CHANNEL_THREADS` (the code uppercases the Buffer service name). Also `VITE_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

**Outputs.** Scheduled (or, on retry, re-queued) posts in Buffer. Publication rows updated with Buffer's post id. `marketing_batch_runs` rows from the schedule script.

**Dependencies.** Buffer GraphQL API (`https://api.buffer.com`). Public image URLs from the `marketing` storage bucket. Instagram needs an image; question posts are text-only and skip Instagram.

**How it works.**

1. The script reads posts in `approved` (or a leftover `needs_review`) that are not yet in Buffer, soonest day first. It creates each one **scheduled**, not as a draft: `PUSH_AS_DRAFT` in `schedule.mjs` is on only when `BUFFER_PUSH_AS_DRAFT=1`, and the repository variable is `0`.
2. A post that has a card template and no portrait plus landscape file in `media` is not pushed. The publication stays `queued`, the post's `error` says the cards are missing, and the run fails after the other posts are handled so the miss is mailed. Questions are text-only and are pushed without an image. Guides are not given publication rows by the renderer.
3. If `marketing_settings.publishing_paused` is true, it stops. Posts already in Buffer still go out. Setting that flag does not empty the queue (`marketing/REVIEW.md`, "Pause everything").
4. The day is fixed by the planner, because the caption talks about that day ("aired last night", "14 days until"). The planner stores 9:00am Eastern. The hour Buffer sends comes from that channel's posting schedule, applied as Eastern Time on the post's ET day. Any timezone Buffer reports is ignored. If a channel has no schedule that weekday, the fallback hour is 9:00am ET (`SEND_HOUR_ET` in `payload.mjs`).
5. Buffer's plan holds about 10 scheduled posts per channel. A week is about 16 per channel, so the push fills a rolling window of roughly four days. The rest stay `queued` in the database until a later run.
6. A full queue is normal. The job reports the leftover count instead of failing. Missing cards are not normal. That count fails the run.

Nobody has to look at a post before it sends. One can still be edited, moved, or deleted in Buffer. Those edits are not checked against the copy contract. The daily reconcile records the text that actually went out in `sent_text`.

---

## 3. Daily Buffer reconcile, top-up, and empty-queue watch

**What it is.** Bookkeeping plus the thing that keeps the queue from running dry. Buffer has no webhook, so this job is how the database learns that a post sent, failed, was rewritten, or was deleted.

**Trigger.** [`.github/workflows/marketing-publish.yml`](../../.github/workflows/marketing-publish.yml). The filename still says "publish". The workflow no longer sends. It is also what you rerun with `retry_failed`.

**Schedule.** Cron `0 2 * * *` (02:00 UTC). GitHub's scheduler on this repo starts the job hours later. A 5.5 hour lag is about 3:30am ET, still before the 9:00am ET slot. Buffer itself is punctual and sends at the Eastern hour it was given. What the drift costs is how fast freed slots get refilled.

**Entrypoints.** [`marketing/publish/reconcile.mjs`](../../marketing/publish/reconcile.mjs), then [`marketing/generate/generate.mjs`](../../marketing/generate/generate.mjs) (retry any card that never rendered), then [`marketing/publish/schedule.mjs`](../../marketing/publish/schedule.mjs), then [`marketing/publish/queue-check.mjs`](../../marketing/publish/queue-check.mjs). A failed run sends nothing: it shows in the weekly report (see [How Plot looks after itself](monitoring.md)). `workflow_dispatch` input `render_only` runs just the card retry.

**Secrets.** `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BUFFER_API_KEY`, `TMDB_API_KEY` (the card retry), `RESEND_API_KEY`, `MARKETING_ADMIN_EMAIL`.

**Outputs.** Updated `marketing_post_publications` (status, permalink, `sent_text`). Approved posts whose socials have all gone out move to `published` or `partially_published`. Vetoed articles, and `needs_review` rows left from before 2026-12-22, keep their status even if the tweets sent. IndexNow is told about newly finished article URLs (not trending charts). A `marketing_batch_runs` row with `run_type = 'reconcile'`. Email if the job fails, or if nothing is queued for the next 3 days.

**Dependencies.** Buffer (read), Playwright Chromium (the card retry), IndexNow (`https://api.indexnow.org/IndexNow`), Resend.

**How it works.**

1. Optional: if you checked "retry failed", push publications that never reached Buffer.
2. For every publication still marked scheduled, ask Buffer for its status and write the answer down.
3. Render cards for any post that has copy and still has no media. An approved article stays approved. A question is left text-only.
4. Push the next queued posts into whatever slots that freed. A card post that still has no image is left `queued` and the job fails.
5. Check whether the next three days have anything queued, and say so in the run's log. It no longer emails (22 Dec 2026): an empty week shows in the weekly report as "nothing published this week".
6. The watchdog email says /whats-on will go stale. Social posts already sitting in Buffer can still go out. The two problems are different.

Guides have no Buffer rows, so this job never sees them. IndexNow is not called for a guide that only exists as a website article. The article sitemap (`marketing-feed?sitemap=1`, proxied at `/sitemap-articles.xml`) is the other way search engines find pages.

---

## 4. Notion article review (removed)

Removed on 2026-12-22, when Savannah decided that all marketing publishes
without review. The What's On Articles board in Notion was where an article's
Status was set to Scheduled before it could appear. Nothing reads that board
now.

What was removed: the edge functions `marketing-notion-mirror` and
`marketing-notion-sync`, their shared code (`notionReview.js`,
`notionMirror.js`, `reviewActions.js`, `reviewCommands.js`),
`marketing/setup/notion-review-db.mjs`, and the `pg_cron` job
`marketing-notion-mirror` with its three SQL functions
(`supabase/migrations/20261222110000_remove_notion_review_job.sql`).

What is left, on purpose: the `marketing_posts.notion_*` columns and the
`marketing_notion_mirror_lease` table (dropping them is a separate, confirmed
step), the old audit rows with actor `notion`, and the Notion pages themselves.

Still to do by hand after the merge, with Savannah's OK:

- Delete the two deployed functions:
  `supabase functions delete marketing-notion-mirror --project-ref mkegtssedjyqldysvzga`
  and the same for `marketing-notion-sync`.
- Remove the webhook subscription in the Notion integration (it posts to
  `marketing-notion-sync`, which will answer 404).
- Unset the edge secrets `NOTION_MARKETING_DATABASE_ID` and
  `NOTION_WEBHOOK_SECRET`. `NOTION_TOKEN` can go as well: feedback and problem
  reports stopped opening Notion pages on 2026-12-22 and are added to Linear
  instead (`notify-feedback`, `notify-report`, `docs/ops/monitoring.md`), so
  nothing reads it. The same goes for `NOTION_CONNECTION`, `NOTION_API_KEY`,
  `NOTION_FEEDBACK_DATABASE_ID` and `NOTION_REPORTS_DATABASE_ID`.

The Linear mirror cron and webhook were retired earlier by
`20261017120000_private_notion_intake_and_retire_linear.sql`.

---

## 6. What's On (the article site)

**What it is.** The public blog. Not a separate CMS and not a cron. It reads the database on each request.

**Trigger.** A browser or crawler hitting theplot.tv.

**Entrypoints.**

- [`apps/website/functions/whats-on.js`](../../apps/website/functions/whats-on.js) and [`apps/website/functions/whats-on/[slug].js`](../../apps/website/functions/whats-on/[slug].js) proxy to the edge function.
- [`apps/website/functions/_lib/whats-on.js`](../../apps/website/functions/_lib/whats-on.js)
- [`supabase/functions/marketing-feed/index.ts`](../../supabase/functions/marketing-feed/index.ts)
- Sitemap proxy: [`apps/website/functions/sitemap-articles.xml.js`](../../apps/website/functions/sitemap-articles.xml.js)
- Chart page data: `marketing_trending_snapshots`, written by section 10.

**Secrets.** `TMDB_API_KEY` inside the edge function (provider names on the page). `verify_jwt = false` in `config.toml`. Forgetting that on redeploy takes /whats-on down at the gateway.

**Outputs.** HTML at `https://theplot.tv/whats-on` and `https://theplot.tv/whats-on/<slug>`. Open Graph images prefer the post's hero still, then the static brand image.

**How it works.**

1. A post is visible when its status is `approved`, `published`, or `partially_published`, and `scheduled_for` is not in the future.
2. Question posts have no slug and never appear.
3. The hero image is `copy.hero_image` (a TMDB still). Trending posts have no still, so they use the branded chart render from storage.
4. The date on the row is the gate: a row approved on Monday for Thursday appears on Thursday. To publish one now, set `scheduled_for` to the current time. To take one down, set its status to `vetoed` (`marketing/REVIEW.md`).

---

## 7. Backfill a missed range

**What it is.** Emergency filler for days the weekly batch missed (a failed Sunday, an Actions billing block).

**Trigger.** Manual only. [`.github/workflows/marketing-backfill.yml`](../../.github/workflows/marketing-backfill.yml). Local: `pnpm run mkt:backfill`.

**Entrypoint.** [`scripts/seed-marketing-backfill.mjs`](../../scripts/seed-marketing-backfill.mjs).

**Secrets.** `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TMDB_API_KEY`, `OMDB_API_KEY`.

**Outputs.** `marketing_posts` written straight to status `published`. They show on /whats-on immediately. Copy in this script is hand-written against `VOICE.md`, not generated by Claude.

**How it works.** The workflow defaults to a dry run. You pass a from/to date, read the printed posts, then run again with "Write for real". `--reset` (which deletes every backfill post) is deliberately not exposed on the workflow.

---

## 8. Homepage timeline and trending hero (retired)

Retired on 2026-10-13. The homepage redesign removed the watch-history timeline and the "Everything. In one place." trending panel, so `.github/workflows/timeline-refresh.yml`, `scripts/refresh-timeline.mjs` and `apps/website/data/timeline.json` were deleted. The hero and the "Coming up" card now fill themselves from `/api/discover` in the browser, so nothing needs a weekly PR. No review card is created for this retired flow.

---

## 9. Newsletter digest

**What it is.** A designed HTML email: featured title, the rest of the chart, weekend watch, new on streaming. Each title links to its public page and to a "save in Plot" deep link.

**Trigger.** Manual only. There is no cron. `pnpm run mkt:newsletter` or, from `marketing/`, `pnpm run newsletter`.

**Entrypoint.** [`marketing/newsletter/send-digest.mjs`](../../marketing/newsletter/send-digest.mjs).

**Secrets.** `SUPABASE_URL` or `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SERVICE_KEY`, `TMDB_API_KEY`, `OMDB_API_KEY`, `RESEND_API_KEY`. `DRY_RUN=1` builds the HTML and sends nothing.

**Outputs.** Email via Resend (`FROM_MARKETING` in [`marketing/lib/email.mjs`](../../marketing/lib/email.mjs)). A row in `marketing_newsletter_issues` (service-role only, not a public archive). Recipients come from the `marketing_recipient_list()` RPC, which resolves the current address from `auth.users`.

**Dependencies.** Resend, TMDB, OMDb, the trending snapshot table.

**How it works.** You run it when you want an issue. Because nothing schedules it, no signup form promises a send frequency. The old `/newsletter` and `/newsletter/<date>` URLs redirect to `/whats-on#newsletter`.

Signup itself is section 12.

**The week on What's On.** The Monday letter is a separate thing from the chart
digest above. [`marketing/newsletter/write-issue.mjs`](../../marketing/newsletter/write-issue.mjs)
drafts it and [`marketing/newsletter/publish-issue.mjs`](../../marketing/newsletter/publish-issue.mjs)
adds it to `marketing_posts` already `approved` (a `guide` row marked
`payload.series = 'the_week'`). It is live at theplot.tv/whats-on in the This
week section from 9am Eastern on the issue's Monday; `/whats-on?type=the_week`
lists every issue. There is no review step (Savannah's decision, 18 Dec 2026):
the checks in `render-issue.mjs` are the only gate, nothing mirrors
these rows, and the letter is not posted anywhere else. A live issue is only
rewritten with `--correct`. The email to subscribers is still a Brevo draft
made by hand, and it is not sent without approval. Rules:
[`marketing/newsletter/THE-WEEK.md`](../../marketing/newsletter/THE-WEEK.md).

**Reviews on What's On.** A review is a `guide` row marked
`payload.series = 'review'`
([`_shared/reviews.js`](../../supabase/functions/_shared/reviews.js)). Its body
is the same markdown as the letter and the feed draws it the same way, with a
Review chip. Reviews sit in Latest like any article, and
`/whats-on?type=reviews` lists them all. The first four came from Substack on
18 Dec 2026 and were added by hand. Nothing writes or publishes a review yet.

---

## 10. Trending chart snapshot

**What it is.** Writes this week's TMDB trending top 20 into `marketing_trending_snapshots` so the chart page, the Monday social carousel, and the newsletter can show ranks and week-over-week movement.

**Trigger.** GitHub Actions, every Sunday evening Eastern: [`.github/workflows/marketing-trending-snapshot.yml`](../../.github/workflows/marketing-trending-snapshot.yml), cron `30 22 * * 0` (22:30 UTC Sunday). That is 6:30pm ET during daylight time and 5:30pm ET during standard time, before Monday's 9:00am ET chart post. Manual: `pnpm run mkt:snapshot`. Also, as a fallback inside the Monday planner ([`marketing/planner/triggers/trending-chart.mjs`](../../marketing/planner/triggers/trending-chart.mjs)): if the latest snapshot is missing or older than the Sunday before that Monday, the planner fetches live and writes the same Sunday row so the Monday post is not empty.

**Entrypoint.** [`marketing/snapshot/write-snapshot.mjs`](../../marketing/snapshot/write-snapshot.mjs).

**Secrets.** `SUPABASE_URL` or `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TMDB_API_KEY`.

**Outputs.** One upserted row per week, dated the most recent Sunday in Eastern Time. A run that starts after midnight ET still writes that Sunday, not Monday. The page shows 20. Social and the newsletter use the top 10. Re-running the same Sunday replaces the row.

**How it works.** It fetches TMDB trending, refuses to write a short list, and upserts. It does not create a social post. The Monday post is a separate planner step that reads this table. The topic key is `trending:<Monday>` and the label is `Week of October 19`.

---

## 11. Brevo contact sync

**What it is.** Two layers. A one-shot (and re-runnable) import of existing users, and live edge functions that keep new signups and profile changes in Brevo.

**Triggers.**

- Manual workflow [`.github/workflows/brevo-sync.yml`](../../.github/workflows/brevo-sync.yml), or `node marketing/setup/brevo-sync.mjs`.
- Database webhook on new `auth.users` rows: [`supabase/functions/notify-signup/index.ts`](../../supabase/functions/notify-signup/index.ts). It no longer emails anyone about a signup (22 Dec 2026): the weekly report counts signups.
- Database webhook on `profiles` insert/update: [`supabase/functions/profiles-changed/index.ts`](../../supabase/functions/profiles-changed/index.ts).

**Secrets.** `BREVO_API_KEY`, `SUPABASE_URL` / `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Edge secrets: `BREVO_LIST_ID` (app users), `BREVO_MARKETING_LIST_ID`, `BREVO_WAITLIST_LIST_ID`. GitHub secret `BREVO_API_KEY` is what makes the manual workflow button work.

**Outputs.** Brevo contacts, lists, and attributes (including `WAITLIST_SOURCE`).

**How it works.** Run the script with `DRY_RUN=1` first. It still creates lists and attributes in the live Brevo account even on a dry run. Copy the three list ids it prints into the edge secrets. Brevo silently drops attribute keys it does not know, so the attribute has to exist before waitlist sync can record a source.

A signup sync that logs `Brevo 401` / `Key not found` means the trigger is still firing and `BREVO_API_KEY` is not a key Brevo recognizes. Replace the edge secret. Trimming whitespace does not repair a revoked key.

### Lifecycle emails (from 22 Dec 2026)

**In plain words.** A new account gets a short series of emails: a welcome, a nudge on day 2, list ideas on day 7, a heads-up three days before its 14 days of everything end, a note the day the free plan starts, and a check-in after a month. Someone who subscribes gets a Premium welcome. The welcome goes out the moment the account is created. A small program on Cloudflare sends the rest once a day by reading Brevo. It never touches the database.

It is **switched off** until the go-live steps below are done. Merging the code sends nothing.

| # | Email | When | Brevo template | Skipped for Premium |
|---|---|---|---|---|
| 1 | Welcome | At signup | 15 | no |
| 2 | Where are you up to? | Day 2 | 16 | no |
| 3 | Make a list only you could make | Day 7 | 17 | no |
| 4 | Three days left of everything | 11th day (three whole days left) | 18 | yes |
| 5 | Your free plan starts today | 14 days after signup | 19 | yes |
| 6 | You're Premium. Thank you. | When a subscription starts | 20 | n/a |
| 7 | A month in. How's it going? | Day 30 | 21 | no |

**Where things live.**

- The words: [`apps/web/workers/lifecycle-mail/emails/copy.mjs`](../../apps/web/workers/lifecycle-mail/emails/copy.mjs). The header, footer and styling: `emails/shell.mjs`, copied from the older templates so the set looks the same.
- The days, the grace periods and the template ids: [`src/steps.js`](../../apps/web/workers/lifecycle-mail/src/steps.js). The rules: `src/plan.js`. The daily run: `src/index.js`.
- The welcome is sent by [`supabase/functions/notify-signup`](../../supabase/functions/notify-signup/index.ts) through [`_shared/signupWelcome.ts`](../../supabase/functions/_shared/signupWelcome.ts), straight after it creates the Brevo contact. It then writes `welcome` into the contact's `LIFECYCLE_SENT`, so the daily run never sends a second one. If Brevo is down at signup nothing is recorded, and the daily run sends the welcome instead (its welcome step waits until the account is an hour old, then has two days). It can never fail the signup webhook: one 5 second deadline, and it reports a problem instead of raising it.
- The Premium welcome is sent by [`supabase/functions/stripe-webhook`](../../supabase/functions/stripe-webhook/index.ts) through [`_shared/premiumWelcome.ts`](../../supabase/functions/_shared/premiumWelcome.ts), straight after a first purchase is applied. It also sets the contact's `IS_PREMIUM` to true, which is what makes the daily run skip emails 4 and 5. It can never fail a billing event: its three Brevo requests share a 5 second deadline, the webhook gives it 6 seconds in all, and it reports a problem instead of raising it.

**Changing the wording.** Edit `emails/copy.mjs`, merge, then push it to Brevo. Nothing pushes it for you.

```
cd apps/web/workers/lifecycle-mail
node --env-file=../../../../.env scripts/push-templates.mjs            # compare with Brevo, change nothing
node --env-file=../../../../.env scripts/push-templates.mjs --apply    # update Brevo
node scripts/push-templates.mjs --render /tmp/lifecycle-preview        # HTML files to look at
```

The script only touches templates named `Plot lifecycle 2026-12 - ...`. It never sends an email. The refund and free-plan wording must match the pricing page FAQ; `test/emails.test.mjs` fails if they drift.

**How a daily run decides.** At 16:10 UTC the Worker reads the "PLOT App Users" list (Brevo list 4), and for each contact counts whole days since the contact was created (notify-signup creates it at signup). Then:

- **Unsubscribed** (`emailBlacklisted`) contacts get nothing.
- **Tips and updates off.** Everyone who signs up gets the series (owner decision, 24 Dec 2026; it replaced draft PR #2140, which would have sent day 2 to day 30 only to marketing opt-ins). A contact whose `LIFECYCLE_EMAILS` attribute is `false` gets the welcome and nothing after it. Three things set it: the unticked "Don't email me tips and updates" box at sign-up (it goes in the new account's metadata; notify-signup and a profiles trigger read it), the "Tips and updates" switch in Settings, and the Unsubscribe link or one-click List-Unsubscribe header in every one of these emails. All three end at `profiles.lifecycle_emails`, which profiles-changed copies to Brevo. The email link goes to the `email-preferences` edge function, signed with `EMAIL_PREFS_SECRET` (`supabase/functions/_shared/emailUnsubscribe.js`), and also writes Brevo directly. It turns off tips and updates only: the digest, password resets and receipts are untouched. The Premium welcome keeps Brevo's own unsubscribe tag and is unchanged.
- **Go-live cutoff.** Only contacts created on or after `LIFECYCLE_GO_LIVE` are eligible. Existing accounts never receive any of the timed emails.
- **Exactly once.** After each successful send the Worker adds the step to the contact's `LIFECYCLE_SENT` attribute (for example `welcome,day2`). A step already listed is never sent again, so a rerun or a second firing is harmless. If the record cannot be written after two tries the run stops and the alarm goes out; that one person may get that one email again the next day. Before sending anything the run checks that attribute and `LIFECYCLE_EMAILS` exist, because Brevo silently discards a value for an attribute it does not know. It also stops before the first send if `EMAIL_PREFS_SECRET`, `EMAIL_PREFS_URL` or `APP_URL` is missing, because no email may go out without its Unsubscribe link.
- **Missed days.** A step can be sent up to two days late (five for the day-30 check-in, one for emails 4 and 5, whose wording is about a date). After that it is skipped for good.
- **One email per person per run**, earliest step first.
- **Cap.** The emails closest to expiring go first. At most 20 sends a run (`MAX_SENDS_PER_RUN`), far below Brevo's 300 a day. It is also what Cloudflare's free plan can carry (50 outside requests a run, two per send). Anyone past the cap is sent the next day, and the log line says the cap was hit.

**Settings.** In [`wrangler.toml`](../../apps/web/workers/lifecycle-mail/wrangler.toml), so a change is a reviewed one-line pull request that deploys on merge: `LIFECYCLE_SEND_ENABLED` (the master switch, `"false"`), `LIFECYCLE_DRY_RUN` (`"true"` logs who would get what and sends nothing), `LIFECYCLE_GO_LIVE`, `BREVO_LIST_ID`, `MAX_SENDS_PER_RUN`. `EMAIL_PREFS_URL` and `APP_URL` (where the Unsubscribe link points). Worker secrets, set once with `npx wrangler secret put <NAME> --config wrangler.toml`: `BREVO_API_KEY`, `LIFECYCLE_TOKEN` (gates the manual check), `EMAIL_PREFS_SECRET` (signs the Unsubscribe link; the same value as the Supabase secret of that name). Supabase edge secrets (`BREVO_API_KEY` is already there): `EMAIL_PREFS_SECRET` (a long random string, the same value as the Worker's; without it the Unsubscribe link cannot be checked and notify-signup sends no welcome), `BREVO_WELCOME_TEMPLATE_ID` = `15` for the welcome at signup, `BREVO_PREMIUM_WELCOME_TEMPLATE_ID` = `20` for the Premium welcome. Each is off while its secret is unset.

**When it fails.** Nothing is sent: a failed lifecycle run is not on the urgent list in [How Plot looks after itself](monitoring.md). The Worker logs `LIFECYCLE MAIL run failed` with each problem (`npx wrangler tail --config wrangler.toml`). The usual causes are an expired Brevo key or a template that was switched off. The next day's run picks up anyone missed.

**Go-live steps.** In this order.

1. **Pause the old automation in Brevo by hand.** Automations, then the lifecycle workflow built in Brevo's editor, then Pause. It cannot be paused by API. Until it is paused, switching the new one on could send two welcomes. Templates 1 to 14 can stay; nothing sends them once the automation is paused.
2. **Right after this change merges, not only at go-live:** check the contact attributes exist: `node --env-file=../../../../.env scripts/push-templates.mjs --attributes` (from the Worker folder). `LIFECYCLE_SENT` and `PREMIUM_WELCOME_SENT` were created on 22 Dec 2026; `LIFECYCLE_EMAILS` is new on 24 Dec 2026 and this creates it. Until it exists Brevo drops every opt-out written to it, so `LIFECYCLE_GO_LIVE` must not be earlier than the day it was created (the Worker checks that it exists, not since when). Brevo silently discards a value for an attribute it does not know, and the Premium welcome's "already sent" record depends on the second one.
3. Set `EMAIL_PREFS_SECRET` on Supabase production and the same value on the Worker, then the other Worker secrets above, and deploy once (`npx wrangler deploy --config wrangler.toml`), unless the merge already deployed it.
4. Push the templates (`--push`, after the owner has looked at them): the footer of the welcome and day 2 to day 30 changed on 24 Dec 2026 to the signed Unsubscribe link (`{{ params.UNSUBSCRIBE_URL }}`). Both senders refuse to send without the secret, so do step 3 first. Then switch the seven templates on: `node --env-file=../../../../.env scripts/push-templates.mjs --activate`. Brevo refuses to send a template that is off.
5. Open a pull request that sets `LIFECYCLE_DRY_RUN = "true"` and `LIFECYCLE_GO_LIVE` to that day. After the next run, or straight away with `curl -H "x-lifecycle-token: <token>" https://lifecycle-mail.<subdomain>.workers.dev`, read who would get what. Only accounts created since that date should appear.
6. Send yourself one real email of each kind from Brevo's template page ("Send a test") and check the unsubscribe link and the first name in a real inbox. A "Send a test" from Brevo has no params, so its Unsubscribe link is empty; check the link on the first real welcome instead (it should open app.theplot.tv/email/unsubscribe, and Gmail should show its own Unsubscribe button beside the sender). This has not been tested yet: the build was not allowed to send anything.
7. Open a pull request that sets `LIFECYCLE_DRY_RUN = "false"` and `LIFECYCLE_SEND_ENABLED = "true"`.
8. Set two Supabase secrets on production, in the same sitting as step 7: `BREVO_WELCOME_TEMPLATE_ID` = `15` (the welcome at signup) and `BREVO_PREMIUM_WELCOME_TEMPLATE_ID` = `20` (the Premium welcome). They need no deploy beyond the merge. Do not set the first one before step 1: the old automation also sends a welcome.

To stop everything: set `LIFECYCLE_SEND_ENABLED = "false"` and merge, and unset `BREVO_WELCOME_TEMPLATE_ID` and `BREVO_PREMIUM_WELCOME_TEMPLATE_ID`.

**What it replaced.** Until December 2026 the lifecycle was an automation built in Brevo's editor (welcome, day 1, day 7, day 14; templates 1 to 14), fed by the `onboarding_completed` event and by contact attributes the `brevo-lifecycle-sync` cron kept current (`TRACK_COUNT`, `LAST_SEEN_AT`, `TITLE_1_NAME` and the rest). That cron has been off since mid-December to protect the free-plan database, so those attributes are stale. The new emails do not read them, and the cron stays off. `marketing/setup/brevo-lifecycle-backfill.mjs` and the `brevo-lifecycle` function belong to the old design.

- Header image: `https://app.theplot.tv/logo-email.png` (130×72 transparent PNG of the outlined wordmark).
- Social icons: `https://app.theplot.tv/email/icon-instagram.png`, `icon-threads.png`, and `icon-x.png` (48×48, transparent, `#6B655D`).

---

## 12. Newsletter and waitlist signup

**What it is.** The public form on theplot.tv, plus unsubscribe links, plus the in-app marketing opt-in.

**Trigger.** Someone submits the form, clicks unsubscribe, or toggles marketing email in the app.

**Entrypoints.**

- [`apps/website/functions/api/newsletter.js`](../../apps/website/functions/api/newsletter.js) proxies to the edge function.
- [`supabase/functions/newsletter-subscribe/index.ts`](../../supabase/functions/newsletter-subscribe/index.ts)
- In-app opt-in writes `profiles.marketing_emails`. A database trigger mirrors that onto the sending list (described in `marketing/README.md`).

**Secrets.** Optional `BREVO_API_KEY`, `BREVO_MARKETING_LIST_ID`, `BREVO_WAITLIST_LIST_ID`. `list: 'mobile-app'` routes to the waitlist. Anything else is the newsletter. The function always returns ok, so it does not reveal whether an address exists.

**Outputs.** Rows in `marketing_subscribers` (or the waitlist table for the app list). Best-effort Brevo upsert. Unsubscribe confirmation page.

---

## 13. The weekly report

**What it is.** One email to Savannah every Monday morning Sydney time, and
the only routine email about Plot. It is built to fit in two to three phone
screens: three summary lines (money, people, the health verdict), then what
needs her, then money, people, what went out, replies to make, what changed in
the product, and health. The week is the seven days up to the moment it runs.

**The length budget.** Each section is one headline, at most five items, then
"and N more" linking to the full list (What's On, Buffer, GitHub's merged pull
requests, the Actions page). An empty or unconnected section is one gray line.
What went out shows the top three articles and top three posts, and what a
quality check dropped as a count with the most common reason. Product changes
are a sentence of counts plus up to five `feat`/`fix` changes that touch
`apps/web`, `apps/mobile` or `apps/website`. Health lists only jobs still
failing at the end of the week, or deploy, backup, uptime, payment and
publishing jobs that failed at all; the rest is one "recovered by itself"
count. Staging, cancelled and pull request runs are never listed. Do not add a
list without a cap (`marketing/report/sections.mjs`).

| Section | Where the numbers come from |
| --- | --- |
| Money | Stripe: subscriptions and paid invoices (`STRIPE_REPORT_KEY`) |
| People | PostHog: `user_signed_up`, any in-app action, `onboarding_completed`, and for day 15 `free_type_chosen` and `premium_converted` (`POSTHOG_PERSONAL_API_KEY`) |
| What went out | `marketing_posts` (articles, and what a check dropped), Buffer (sent posts and their numbers), PostHog (article page views) |
| Replies to make | Buffer's comments. Not connected: the key lacks `engagements:read` |
| What changed in the product | GitHub: pull requests merged in the week, counted by title prefix; the changed files of up to 30 `feat`/`fix` ones decide which five are listed |
| Health | GitHub: failed workflow runs, `incident` issues (every urgent alert and database restart opens one), run times for the minutes estimate. Supabase Management API: database size |
| Needs you | Linear: open issues labelled Review in the Plot project, at most five (`LINEAR_API_KEY`) |

**Suggested replies.** They are written by the weekly batch's writer, in the
same run as the week's copy, never by a second model run or a paid API
(`marketing/replies/drafts.mjs`). The batch uploads them as the `reply-drafts`
artifact and this workflow picks them up. Until Buffer can list comments, the
batch drafts nothing and the section says "Not connected yet".

**What it costs.** One production database read (a week of `marketing_posts`),
one Management API call for the size, and no scheduled database job. About two
minutes of Linux runner time a week.

**Trigger.** [`.github/workflows/weekly-report.yml`](../../.github/workflows/weekly-report.yml), cron `0 20 * * 0` (7:00am Monday Sydney in daylight time), on Linux. Manual runs build the HTML and attach it to the run unless "send" is ticked. Local: `pnpm run mkt:report -- --dry-run`.

**Entrypoint.** [`marketing/report/weekly-report.mjs`](../../marketing/report/weekly-report.mjs). Sections are built in `sections.mjs`, sources read in `sources.mjs`, the email drawn in `render.mjs`. It replaced the manual `marketing/metrics/report.mjs`.

**Secrets.** `RESEND_API_KEY`, `MARKETING_ADMIN_EMAIL`, `VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `BUFFER_API_KEY`, and three that are new as GitHub secrets: `STRIPE_REPORT_KEY` (a restricted Stripe key with Read on Subscriptions and Invoices, nothing else; never the secret key), `POSTHOG_PERSONAL_API_KEY` and `LINEAR_API_KEY` (both already in the main `.env`). A missing one costs its section a "Not connected yet" line, never the email.

**Outputs.** One email to the admin address. It writes nothing anywhere.

**Dependencies.** Stripe, PostHog, Buffer (sent posts and their numbers), GitHub, Linear, the Supabase Management API, and one read of `marketing_posts`. Buffer cannot list comments with the current key, so "Replies to make" says it is not connected.

---

## 14. Image helpers that are not on a schedule

These exist, and they are easy to mistake for the homepage automation.

| Script | What it does | When it runs |
| --- | --- | --- |
| [`marketing/lib/render.mjs`](../../marketing/lib/render.mjs) plus [`marketing/templates/`](../../marketing/templates/) | Screenshots social cards (1080×1350 and 1600×900) during the weekly batch | Every weekly batch |
| [`marketing/lib/images.mjs`](../../marketing/lib/images.mjs) | Picks the plain TMDB still used as the article hero | Same batch |
| [`marketing/assets/render-png.mjs`](../../marketing/assets/render-png.mjs) | Rasterises Instagram profile SVGs to PNG | By hand |
| [`marketing/assets/render-cover.mjs`](../../marketing/assets/render-cover.mjs) | Rasterises X header SVGs to PNG | By hand |
| [`scripts/generate-og-image.mjs`](../../scripts/generate-og-image.mjs) | Builds the default 1200×630 share card (wordmark and "Everything you watch, read, play and listen to." over a receding floor of 42 movie, TV, book, game and anime covers) into both `apps/website/og-image.png` and `apps/web/public/og-image.png`. Covers are looked up by title at run time (TMDB, Open Library, IGDB, AniList). Needs `TMDB_API_KEY`, `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` from `.env` | By hand |

The weekly homepage refresh is section 8, not these.

---

## 15. Manual fallbacks and one-off copy repairs

Not production. Useful when the batch is down or a wording rule changes after posts were written.

| Path | Role |
| --- | --- |
| [`marketing/manual/`](../../marketing/manual/) | Build, schedule, and publish one day by hand. See [`marketing/manual/README.md`](../../marketing/manual/README.md). Artifacts land in `marketing/plot-posts/<date>`. |
| [`marketing/preview/`](../../marketing/preview/) | Debug preview of the week sheet. Output in `marketing/preview/out`. |
| [`marketing/copy/rewrite-published.mjs`](../../marketing/copy/rewrite-published.mjs) | One-off. Pulls briefs for already-live articles that still read like a TMDB dump, then applies `<id>.rewrite.json` back onto live rows. |
| [`marketing/REVIEW.md`](../../marketing/REVIEW.md) | What publishes by itself, what checks it, and how to pull one post or pause everything. |

---

## 16. Removed: the Sunday learning loop

The loop is not running. Nothing in CI or the copy worker rewrites the voice from last week's posts.

What was removed:

- `marketing/learning/*`
- GitHub workflow `marketing-learning-prep.yml`
- three `learn:*` commands
- a launchd job that was supposed to apply the result on a Mac
- table `marketing_learning_runs`, dropped in [`supabase/migrations/20260813120000_remove_marketing_learning_loop.sql`](../../supabase/migrations/20260813120000_remove_marketing_learning_loop.sql)
- the admin-desk health chip labelled "Learning prep". It only asked GitHub for
  runs of the missing workflow. The desk itself is retired
  ([`docs/ops/retire-admin-review.md`](retire-admin-review.md)).

Production held seven learning rows, every one status `prepared` with an empty summary. The local apply step never ran. No week was ever folded back into `VOICE.md`.

What still governs tone, and is edited by hand:

- [`marketing/VOICE.md`](../../marketing/VOICE.md), injected into every brief
- [`marketing/copy/WHATSON_GUIDELINES.md`](../../marketing/copy/WHATSON_GUIDELINES.md) and [`marketing/copy/AGENT.md`](../../marketing/copy/AGENT.md)
- [`supabase/functions/_shared/articleRules.js`](../../supabase/functions/_shared/articleRules.js), the regex gate on articles and captions

`generated_copy`, `sent_text`, and `sent_payload` stay as a record of what was written and what Buffer sent. Nothing reads them to update the voice.

A new eval and tone loop is planned and not built. The notes under "Tone and an eval loop" below are a wishlist, not a system you can run.

---

## Cadence (what the planner tries to make)

From [`marketing/planner/cadence.mjs`](../../marketing/planner/cadence.mjs) and [`marketing/planner/plan.mjs`](../../marketing/planner/plan.mjs). Days are named in the planner's timezone logic. A day with nothing that qualifies is left thin rather than filled with a guess.

| Day | Fixed slot | Also considered |
| --- | --- | --- |
| Monday | `trending` | The chart. Snapshot from section 10, dated the Sunday before. |
| Tuesday | `upcoming` (weekly slate) | Then the mid question only. The rest of the mix waits unless the slate is empty. |
| Wednesday | `watch_tonight` | Anniversary, then fill |
| Thursday | Trailer, else a countdown | T-1, then T-7, then T-14, then the mid question. If none of those has a candidate, the fill mix, which still places the mid question. |
| Friday | `now_streaming` | A title new at home that day. If none, the fill mix. |
| Saturday | `hidden_gem` | Vote count has a floor and a ceiling so household names do not slip through. See `marketing/README.md`. |
| Sunday | Lead question, then `on_this_day` | If the anniversary has no candidate, the fill mix. |

Question posts are about a title that is already out. They are text-only, X and Threads, no article, no article page. If nothing released qualifies, the slot stays empty.

Guides (`post_type = guide`) are extra, web-only, and not on this calendar. About four new evergreen topics per weekly run, skipped when that topic already exists.

Post types and their card templates live in [`marketing/lib/post-types.mjs`](../../marketing/lib/post-types.mjs): `upcoming`, `trending`, `countdown`, `now_streaming`, `trailer`, `on_this_day`, `watch_tonight`, `hidden_gem`. `question` and `guide` have no template.

---

## Where tone, prompts, and templates live

There is no eval harness and no prompt registry. The Sunday learning loop that used to rewrite these files is gone (section 16). A replacement eval loop is planned and not built. Tone is a set of files a person edits. The model is told to follow them. A validator then rejects a list of known failure shapes.

| Path | What it governs |
| --- | --- |
| [`marketing/VOICE.md`](../../marketing/VOICE.md) | The voice. Injected into every brief. Warm, specific, sentence case, US audience (US dates, US streaming services, American spelling), where-to-watch rules, per-network limits, question-post rules. Hand-maintained. |
| [`marketing/copy/AGENT.md`](../../marketing/copy/AGENT.md) | The worker contract: which JSON fields to write, what the validator will reject, which runner CI uses. |
| [`marketing/copy/WHATSON_GUIDELINES.md`](../../marketing/copy/WHATSON_GUIDELINES.md) | How the website article should be sourced and structured, by post type. |
| [`marketing/copy/brief.mjs`](../../marketing/copy/brief.mjs) | Turns one database row plus `VOICE.md` into the markdown brief the model sees. |
| [`marketing/copy/enrich.mjs`](../../marketing/copy/enrich.mjs) | Research pack: TMDB, Wikipedia, OMDb ratings, starting URLs. The model may browse further for the article. Social copy is supposed to stay inside the brief's facts. |
| [`marketing/copy/schema.mjs`](../../marketing/copy/schema.mjs) | Re-export of the shared validator. |
| [`supabase/functions/_shared/copySchema.js`](../../supabase/functions/_shared/copySchema.js) | Field types and lengths. Used when saving model output. |
| [`supabase/functions/_shared/articleRules.js`](../../supabase/functions/_shared/articleRules.js) | Regex rejects: em and en dashes, long quotations, "critics say" narration, British spelling in social and article copy (legal docs are exempt), audience scores, calling a rental "streaming", trivia asides, a ratings sentence as the closer, and a missing where-to-watch on streaming-type posts. |
| [`marketing/templates/*.html`](../../marketing/templates/) plus `base.css` and `_helpers.js` | The look of the social cards, not the words. |
| [`marketing/tests/`](../../marketing/tests/) | Unit tests for the validator, planner, Buffer payload, the weekly report, and IndexNow. These are regression checks, not scored tone evals. |

The production prompt the CLI actually receives is short and lives in `codexPrompt` inside [`marketing/scripts/automation.mjs`](../../marketing/scripts/automation.mjs): read `AGENT.md`, write one JSON per brief, touch nothing else. The function name is historical. Grok, Codex, and Claude all use it. The real tone instructions are inside the brief, which embeds `VOICE.md`.

The weekly job installs the Grok CLI on a GitHub-hosted Linux runner, signs in with its own carried login, and passes `--copy-runner=grok`. It does not set an API key. A local `pnpm run weekly` uses Grok when `grok` is on PATH, otherwise Codex. Claude runs only when the weekly job cannot find `grok`.

---

## Observability today

What you can already see:

- **GitHub Actions** run history for the weekly batch, the daily reconcile, the weekly report, backfill, and Brevo sync. A failed marketing run sends no email (22 Dec 2026). The weekly report lists failed runs and says when nothing was published.
- **`marketing_batch_runs`.** `generate`, `schedule`, and `reconcile`. Older `notion_mirror` rows remain as history.
- **`marketing_review_events`.** Edits and take-downs made by an agent, with actor `marketing_week_skill` (older actors, `notion` included, remain in history).
- **`marketing_posts.error`.** Per-post failure text, including why copy was rejected. The weekly report reads it.
- **`sent_text` / `sent_payload` / `generated_copy`.** What the model wrote versus what Buffer sent. Nothing alerts on the diff.
- **The weekly report** (section 13) is where a person sees what was published, what was dropped and why, and each post's numbers.
- **Buffer** is the place to look at, edit, or delete a caption before it sends.
- The old **admin desk** (`admin.theplot.tv`) is retired. See [`docs/ops/retire-admin-review.md`](retire-admin-review.md).

Gaps:

- The weekly report says what went out and what was dropped, once a week. Between reports, success is silence.
- If GitHub Actions itself is down, nothing says so until the weekly report shows nothing published (or the report itself does not arrive). The Worker logs when it cannot start the job, and does not email. The daily queue check is paused. That check is requested at 02:00 UTC and often starts hours later, still before 9:00am ET.
- Cron comments and real start times disagree by several hours. Buffer sends at the Eastern hour it was given. The reconcile catching up is a later clock. A post stored at 9:00am ET can already be in Buffer at a different ET hour from that channel's schedule.
- No alert when a new Grok CLI release changes a flag the weekly job relies on (it installs the latest each run). The preflight in `cli-runner.mjs` helps only once the job is running. The Claude fallback is still pinned to `@anthropic-ai/claude-code@2.1.226`.
- Social numbers come from Buffer once a week (section 13): views, likes, comments, and shares per post, where the network gives them to Buffer. X often reports nothing.
- IndexNow failures are a log line, not an email. Guides never enter that path.

---

## Pain points for tone, correction, and evals

1. **Tone changes only when a person edits a markdown file.** The automated loop that was supposed to learn from shipped copy never applied a single week. `generated_copy` and `sent_text` are write-only history.
2. **Two places can change words, and only one is checked.** The model's copy goes through `articleRules.js`. A Buffer edit does not. Nobody reads either before it publishes, so the checks are the whole gate.
3. **Taking an article down does not stop the post.** Vetoing the row leaves the social caption live unless you also delete it in Buffer.
4. **There is no eval set.** Tests lock regexes (no em dash, no "according to", where-to-watch present). They cannot tell a warm specific note from a flat one that happens to pass. There is no labelled set of good and bad posts, no score, and no "run the new prompt on last month's briefs and diff".
5. **One weekly writer.** Production and a local run both use Grok when `grok` is on PATH. Codex is the local fallback when Grok is not installed. Claude runs only if the weekly job cannot find `grok`. A prompt tried with a different `--copy-runner` is not the prompt Monday will use.
6. **There is no partial rewrite.** There is no "rewrite the closer, keep the rest" in the production path. `rewrite-published.mjs` is a one-off script for that kind of repair.
7. **Guides and questions are the least visible.** Guides have an article and no social post. Questions have social posts and no article. The weekly report lists both.
8. **Nothing closes the loop.** The Learning prep chip is gone, and so is the workflow behind it. Shipped copy still does not teach the next week. That gap is intentional until an eval loop is actually built.

---

## Adjacent automations (not the content machine)

Included so a search for "scheduled marketing" does not stop at the first cron.

| Workflow | Schedule | What it actually feeds |
| --- | --- | --- |
| [`.github/workflows/netflix-top10.yml`](../../.github/workflows/netflix-top10.yml) | Wednesday 12:00 UTC | `platform_charts` for the app's Netflix chart. Netflix Tudum TSV. Not Buffer, not /whats-on. |
| [`.github/workflows/streaming-top10.yml`](../../.github/workflows/streaming-top10.yml) | Wednesday 12:30 UTC | Prime, Max, Apple, Disney charts via Movie of the Night (or RapidAPI). Weekly because the free tier is small. App charts, not social. |

Auth email templates (`scripts/push-auth-emails.mjs`) and the shared footer/token checks are brand consistency for product email, not a content calendar.

---

## Recommended next steps

Documentation only. None of this is built here.

### a. Make the system understandable

1. Treat this file plus `marketing/README.md` as the pair: map here, weekly operating steps there. When a workflow changes, update both.
2. Done on 2026-12-22: there is no review email. `marketing/REVIEW.md` says what publishes and how to stop it.
3. Done: `/marketing-week` is no longer referenced. `marketing/REVIEW.md` is the page.
4. The newsletter stays manual. The trending snapshot runs every Sunday evening Eastern (section 10).

### b. Standing health visibility

1. Done as a weekly note, not a daily one: the weekly report (section 13).
2. Page that note off the daily reconcile, which is the job that still runs when the weekly batch cannot get a runner. State the real clock (requested at 02:00 UTC, often hours later, still before 9:00am ET) so the cron comment is not the only clock.
3. (Removed with the Notion review.)
4. Alert when IndexNow fails, and submit guide URLs when a guide's day arrives. Today they rely on the sitemap alone.

### c. Tone and an eval loop

1. Keep `VOICE.md` as the source of truth. Do not revive an unattended rewriter. The last one prepared seven weeks and applied none.
2. Start a small labelled set: 10 to 20 briefs with a human "ship / rewrite" and a one-line reason, checked into the repo next to the voice file. Run them with `--copy-runner=grok` when the voice or the validator changes, and read the diff. That is the eval. Regex tests stay as the hard gate.
3. Once a week, sample `sent_text` against `generated_copy` for posts you edited in Buffer. Those edits are the preference data the old loop wanted. Fold a rule into `VOICE.md` by hand when the same edit shows up twice.
4. Run that sample on question posts too. They have no article, so they are the captions most likely to drift.
5. Pin the eval to `--copy-runner=grok` so it matches the weekly job.

---

## Needs a decision from Savannah

These are ambiguous from the repo alone.

1. **Changelog.** Not in the repo. Is one planned, and if so where should it live (What's On post type, a page, Buffer only)?
2. **Newsletter cadence.** The code is explicit that there is no schedule and that the product must not promise one. Is "I run it when I want an issue" still the plan?
3. **Social comments.** The weekly report cannot read comments or mentions: Buffer's API needs a key with `engagements:read`, which the current key does not have. Do you want that key made (it may need a paid Buffer plan)?
4. **Old unapproved articles.** Rows left at `needs_review` before 2026-12-22 stay unpublished. Approve the ones still worth showing, or leave them?
6. **Guide indexing.** Guides do not pass through Buffer, so IndexNow does not hear about them. Is the sitemap enough?

---

## Root commands

From the repo root, after `pnpm install`:

| Command | Runs |
| --- | --- |
| `pnpm run mkt:plan` | Planner only |
| `pnpm run mkt:guides` | SEO guides only |
| `pnpm run mkt:copy:pull` / `mkt:copy:save` | Briefs / validate |
| `pnpm run mkt:generate` | Render cards |
| `pnpm run mkt:schedule` | Push to Buffer |
| `pnpm run mkt:reconcile` | Read Buffer back |
| `pnpm run mkt:newsletter` | Digest (sends unless `DRY_RUN=1`) |
| `pnpm run mkt:snapshot` | Trending snapshot |
| `pnpm run mkt:report` | The weekly report (sends unless `--dry-run`) |
| `pnpm run mkt:backfill` | Missed-day seeder |
| `pnpm run mkt:manual` | Hand-built day |
| `pnpm run test:marketing` | Validator and planner tests |
