# Final-state day: one thread takes over everything

Status: active
Last updated: 2026-12-22
Owner: bb thread thr_5sp6hf7a2j (the only live Plot thread; the other ten were archived today)

## In plain words

Savannah wants Plot finished and quiet: Stage B done, the shop proven and open, far fewer alerts and automated jobs, marketing running without review, new lifecycle emails, and a tidy repo. This thread runs the whole plan. Both sites still show the "Back soon" page; it comes down only when the plan is finished.

## The plan (approved by Savannah, 22 Dec 2026)

1. Clear the decks: merge or close every open pull request, delete finished work folders and branches.
2. Finish Stage B: web one-page Library, Insights on, counted typed search, pricing copy.
3. Prove the money path (sign up, upgrade, cancel, update card) with screenshots; then Back soon comes down and the iPhone build goes to Apple.
4. Two alert channels only: one urgent email, one weekly report.
5. Cut GitHub Actions and Supabase load; measure a real day before the repo goes private.
6. Marketing with no review, plus the weekly report with suggested replies.
7. Brevo lifecycle emails rewritten for the 14-day free plan.
8. Security, speed, tidy-up; one page explaining every automation; a "what was fixed and why" log with before and after screenshots.
9. Legal, privacy and accessibility review (added by Savannah, 22 Dec): privacy policy, terms, cookie policy and consent, refund policy, form consent, data minimisation, analytics, third-party embeds, accessibility, alt text, contrast, keyboard forms, button labels, fake reviews, unsupported claims, business details, image copyright, local laws, other legal risks.

## Done so far

- Merged today: #2070 (counted typed search; table on production), #2078, #2077, #2075, #2067, #2076, #2079, #2074 (Insights on), #2080 (web one-page Library), #2081 (Actions cut), #2085 (fewer database wake-ups; three migrations applied to production and confirmed in `cron.job`), #2083 (lifecycle emails; Worker `lifecycle-mail` deployed, switched off, Brevo drafts 15 to 21 inactive).
- Closed #1983; Dependabot ignores majors and React.
- Removed 25 finished work folders and 30 merged local branches; ten other threads archived.
- Linear: project "Plot" (team Susumu House, key SUH), labels Bug, Improvement, Review and a Source group (User data, User feedback, Competitor, Automation, Savannah). Ideas document "Opportunities" on the project. One ticket: SUH-659. GitHub issues closed except #1847 (security review, closes in step 8).

## In flight (each has its own sibling worktree and pull request; none merge themselves)

- Web test pass, including the Stripe sandbox money path on Staging: `PLOT-worktrees/2026-12-22-web-test-pass`.
- iPhone simulator test pass and App Review check: `PLOT-worktrees/2026-12-22-iphone-test-pass`.
- Step 9 legal, privacy and accessibility review: `PLOT-worktrees/2026-12-22-legal-and-accessibility`.
- Two alert channels (urgent email, weekly report), GitHub issues no longer opened by automations, `docs/ops/monitoring.md` rewritten: `PLOT-worktrees/2026-12-22-two-alert-channels`.
- Marketing with no review plus the weekly report: `PLOT-worktrees/2026-12-22-marketing-autopilot`.

## Not started

- Step 3: test sign up, upgrade, cancel, update card on Staging with Stripe's sandbox, with screenshots; then her one real $3 purchase.
- Lifecycle go-live (runbook `docs/ops/gtm-automations.md` section 11): she reads the seven emails, the old Brevo automation is paused in Brevo's editor, secrets set, switch on.
- After #2085: run `supabase functions delete` for `alert-email-delivery` and `alert-email-unsubscribe` on production (needs her yes; production write).
- #1862 (release mobile 1.10.0): merge last, after all iPhone changes, because it starts a TestFlight build.
- #1837 (sitemap lastmod, conflicts, from 30 Nov): decide in step 8.
- Branch `bb/security-analysis-of-cinehall-lol-thr_6bbkctaaz2` (poster preconnect, empty-search wording): pushed, no pull request.
- Step 8, including: make the merge safety checks independent of branch protection, CodeQL and GitHub secret scanning, because she will take the repo private on GitHub's free plan once Actions minutes fit in 2,000 a month (about 8,600 projected at build pace after #2081; measure a quiet week).
- The new auto-merge wake-up (#2081) has never fired on GitHub; watch the first `agent-fix` pull request.
- Local branches left on purpose: eight `backup/*`, five closed `jacob/seo-*`, two closed agent branches. Ask before deleting; they hold unmerged work.

## Approvals

- Given for this thread today: merge without asking each time once checks pass and the change was tested; delete merged work folders and branches; replace the four Brevo lifecycle emails; all marketing live without review; Linear as the tracker (she will sign in when the login starts); one real $3 purchase by her when asked.
- Still needed: her word to restart everyone's 14 days ("turn"); taking Back soon down (end of plan); her click to submit the iPhone build in App Store Connect.

## Decisions made by the agent, to show her

- Typed searches are kept 90 days, included in the data export, deleted with the account, and named in the privacy policy.

Screenshots: `~/.bb/thread-storage/thr_5sp6hf7a2j/screenshots/`.

## Update, 22 Dec 2026 (after the to-do list)

- Savannah's to-do list is in Linear, project Plot, label Review: SUH-660 to SUH-671 (emails to read, "turn", Buffer switch, 10 articles, outside notifications, $3 purchase, Brevo pause, iPhone submit, Stripe read-only key, Buffer comments, repo private, delete four dead edge functions). Still to add when the agents report: policy questions from step 9 and design "owner picks".
- Email subjects she chose: "Plot Update:" (urgent), "Plot Feedback:" (someone wrote in, stays on), "Plot Weekly Report:" (Mondays). There is one report only; marketing is a section inside it.
- Open, in fix rounds: #2087 (alerts) then #2088 (marketing and weekly report). Merge #2087 first; #2088 merges main after.
- Still running: web tester, iPhone tester, legal and accessibility, accessibility fixes, design review (report only).

## Update, 22 Dec 2026 (late)

Merged since the last note: #2087 alerts ("Plot Update:", "Plot Feedback:"), #2088 marketing with no review plus "Plot Weekly Report:" (one report only), #2090 design quick fixes, #2089 docs "share behavior, not screens" (ADR 0002, plan in docs/ops/iphone-system-ui-plan.md).

Savannah's decisions today (also in memory):
- iPhone: keep Expo; system iOS UI for navigation and controls; submit 1.10.0 to Apple first, migrate after; plan order agreed; before and after screenshots for all of it; sign-up rebuilt once in system style.
- Notion out of every workflow. Feedback files to Linear (anonymised ticket, labels, device line detected by us).
- iPhone title page gets back trailers, parental guide, episode ratings, and writing a review or private note (any title, both apps).
- All four old Home cards come back, improved (import progress, first week of Premium, finishing touches, rate Plot).
- Person alerts come back. Follows, public profiles, Top 5: undecided, lean delete iPhone screens and keep data. Browse: explain difference first. New Releases: fold into For You later.

In flight (sibling worktrees under PLOT-worktrees/2026-12-22-*): feedback-to-linear (migration; needs LINEAR_API_KEY set on production after review), iphone-title-page-restore, iphone-home-cards, web-test-pass, iphone-test-pass, legal-and-accessibility.

Small batch owed: day-15 email says "typed searches"; About page says Premium adds "Decide"; Settings price line "US$3/month or US$24/year"; iPhone Library must call libraryPageUnderPickUp; plan doc still calls "submit first" unconfirmed; feedback email device line (in the Linear change).

Open questions to Savannah: name Anime and manga as fourth free choice on pricing, About and Terms? Linear SUH-660 to SUH-674 hold the rest.

## Update, 22 Dec 2026 ~22:00 (picked up the Codex thread thr_hght5ikihz)

Three of my agents stopped at a usage limit (~20:00). A Codex thread continued the search work.
Merged since: #2095 anime wording, #2098 legal/privacy/accessibility, #2099 books and games in web Library + import count, #2101 web search is one uncapped unnamed search, recent searches and save-as-smart-list free, five free lists including smart lists (migration 20261222202500 confirmed on production), pricing visual "All your media together", headline "Everything you track. One place.".
Brevo templates 15 to 21 pushed, all match the repo, all inactive.
Share picture options A and B: ~/.bb/thread-storage/thr_hght5ikihz/proof/share-A.png, share-B.png (owner to pick; live og-image.png unchanged).
Running: web free-plan fixes (worktree 2026-12-22-free-plan-and-premium-gaps, resumed from WIP cf0953a72); one serialized iPhone simulator pass over #2097, #2094, #2096 and #2101's iPhone parts (+ #2100 iPhone Library books).
Owner questions open: ABN for Susumu House; reviews before watched; close anon read of reviews; "How was [title]" card back; iPhone Premium features that do nothing (Customize Home, pinned shelves, custom artwork); share picture A or B.

## Update, 25 Dec 2026 (~21:00 AEDT)

In plain words: almost everything in the plan is merged and live behind "Back soon". iPhone 1.10.0 (build 20) is in TestFlight waiting for Savannah's Submit for Review. The new lifecycle emails are set up but not sending: Savannah must pause the old Brevo automation first. Her projects folder now lives on the LaCie drive (~/Developer/* are symlinks to /Volumes/LaCie/Developer/*); keep it plugged in.

Merged 24-25 Dec (deploys verified where they touch supabase/): #2119, #2120, #2124-#2138, #2141-#2153, #1862 (mobile 1.10.0 released, tag mobile-v1.10.0, TestFlight build 20). Highlights: one button system + `buttons:check` (#2149, #2150); email opt-out + `profiles.lifecycle_emails` (#2151, migration 20261224150000 confirmed on production); affiliate leave pop-up (#2142); Cloudflare Web Analytics off (#2143, and RUM disabled for theplot.tv via API); 30-day refunds (#2139); title page provider dedupe + hidden providers, Simkl Sync now, read-only notice once (#2152); iPhone largest-text fixes (#2153); person_alerts policy recursion fix (#2147, production migration 20261224120000).

Done outside git: 5 dead edge functions deleted and 6 secrets unset (24 Dec); Cloudflare browser cache TTL respects headers; TMDB key rotated everywhere except Staging Supabase; Brevo attribute LIFECYCLE_EMAILS created; EMAIL_PREFS_SECRET set on production Supabase and the lifecycle-mail Worker (same value), Worker also has BREVO_API_KEY and LIFECYCLE_TOKEN (token value not kept; regenerate if a manual check is needed); templates 15-21 pushed, still inactive.

In flight (25 Dec): final sweep agent (worktree PLOT-worktrees/2026-12-25-final-sweep: re-check #2092 "still open" list and #1847, fold Prime names in core); going-private agent (PLOT-worktrees/2026-12-25-private-ready: measure Actions minutes, make merge safety independent of branch protection; needs a second reviewer). chuzi-main and dayzie-main are copied to the LaCie; a watcher swaps them when their builds stop.

Waiting on Savannah: pause old Brevo lifecycle automation (then: --activate, dry-run PR, send switch, BREVO_WELCOME_TEMPLATE_ID=15, BREVO_PREMIUM_WELCOME_TEMPLATE_ID=20); Submit 1.10.0 build 20 for review; add TMDB_API_KEY to Staging Supabase (our token only sees Production's org); decide whether button labels may wrap at accessibility text sizes; take "Back soon" down at the end; make the repo private once minutes fit.

## Update, 25 Dec 2026 (late)

Merged: #2154 final sweep (Prime once in apps, web typed search fixes, upload Content-Length check; marketing-card-upload deployed), #2155 going-private readiness (pnpm run pr:merge, CI merge audit, gitleaks, per-commit CI on main; second review approved), #2156 nested skip-token loop (merged with pr:merge; CI on main green). Closed #1847.
Lesson: #2155 was merged with a bare `gh pr merge` and its body quoted "[skip ci]", so main got no CI for 0aab57554 (no server code in it). Always merge with `pnpm run pr:merge -- <n> --wait` (add --allow-ci-changes for CI files).
Minutes: ~12,400/month private at this week's pace vs 2,000 free (docs/ops/actions-minutes.md). Going private waits for Savannah.
Open owner questions: trial unlocks (artwork, smart lists, pins, calendar feed); live Stripe key can cancel subscriptions; two typed moods = both; going private now (Pro $4) or later; domutils alerts (needs iPhone build test).
Disk: Mac at ~14 GB free; growth is other sessions' iPhone builds (DerivedData 4.3 GB, CoreSimulator 8.4 GB). chuzi-main and dayzie-main still on the Mac (busy); watcher swaps them when idle.

## Update, 26 Dec 2026

- Merged #2158 (fewer Actions minutes: drafts skip CI, web-only full tier, ESLint cache, 25 min timeout, merge script waits for queued Staging runs). Merge 5c123298c; CI on main green.
- Staging: SUPABASE_STAGING_ACCESS_TOKEN saved to the main .env via the secure form; TMDB_API_KEY set on Staging (uzrhfivnhdcfieuaxzip). The Staging import check had been importing 0 rows because of the old key; the rerun passed.
- #2159 (trial unlocks every Premium extra): built, reviewed twice by a second agent, approved. Waiting on Savannah: everyone until 1 Jan vs new sign-ups only (agent recommends new sign-ups only), then her yes to merge (production migration 20261226100000). After merge, check schema_migrations and the four redeployed functions.
- Brevo pause still waits on her signing in (open a fresh desktop browser session when she's ready).
- 26 Dec later: Savannah chose the trial timing: existing accounts get 1 to 15 Jan with everything; free-plan limit moves to 15 Jan; nothing changes before 1 Jan; sign-ups after 1 Jan get 14 days from sign-up. #2159 reworked to match (head 0946c4ef8), approved by the second reviewer, all checks green, handoff file removed. Agent recommends merging on 30 Dec (Sydney) to keep the old-iPhone "Premium is on" note window short; must land before 2027-01-01 00:00 UTC. Waiting on her yes. After merge: check schema_migrations and free_type_rule.starts_at on production.
- Production read-only: 141 accounts, 0 free-type picks. Brevo: free plan (300/day), 149 contacts; old templates 1-14 active, new 15-21 inactive. Pausing the old automation still needs her sign-in.
- 26 Dec evening: merged #2160 (welcome email search example), #2161/#2162 (launch email images on app.theplot.tv/email/launch-2027-01/), #2164 (ZIP import bug behind the flaky smoke tests + tidy-ups), #2165 (launch runbook docs/ops/launch-2027-01.md), #2166 (search: matches first, "By name" behind a link), #2167 (rehearsal fixes), #2171 (Plans "local currency" line), #2172 (stuck-checkout fix; stripe-billing redeployed to production, run 51930689411). Closed #2168: Managed Payments forces adaptive pricing, so US$-only checkout is impossible; Savannah chose to keep local currency.
- Brevo: old "Plot lifecycle" automation paused (screenshot in thread storage). Launch email = campaign 22, draft, not scheduled; source in thread-storage/launch-work (mix3.mjs, launch-final-v3.html). Template 15 updated with the 80s horror example.
- Staging: all 36 functions redeployed from main; TMDB key set.
- Scheduled: bb automation auto_hclvtcblewe merges #2159 on 30 Dec 10:00 AEDT, then adds the 1,001st-list message.
- Waiting on Savannah: launch email review, iPhone review + submit, real $3 purchase (also the first live test of #2172), Stripe key cancel permission (SUH-678), Linear items SUH-662/663/672-674/677 possibly already settled, Terms wording unchanged (local currency is correct).
