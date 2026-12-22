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

## Done so far

- Merged: #2078, #2077, #2075, #2067, #2076, #2079.
- Closed #1983 (React bump; the iPhone app's React is pinned by Expo). Told Dependabot to ignore the majors on #2035, #2036, #2037.
- Removed 19 finished work folders and 30 merged local branches. Main checkout fast-forwarded.

## In flight (each has its own sibling worktree and pull request; none merge themselves)

- #2074 Insights on: `PLOT-worktrees/2026-12-21-insights-share-cards`.
- Web one-page Library (#2020): `PLOT-worktrees/2026-12-22-web-one-page-library`.
- Fewer Actions: `PLOT-worktrees/2026-12-22-fewer-actions`.
- #2070 counted typed search plus pricing copy: `PLOT-worktrees/2026-12-21-search-requests`. Adds a table to production on merge; read the migration before merging.

## Not started

- #1862 (release mobile 1.10.0): merge last, after all iPhone changes, because it starts a TestFlight build.
- #1837 (sitemap lastmod, conflicts, from 30 Nov): decide in step 8.
- Branch `bb/security-analysis-of-cinehall-lol-thr_6bbkctaaz2` (poster preconnect, empty-search wording): pushed, no pull request.
- Steps 3 to 8.
- Local branches left on purpose: eight `backup/*`, five closed `jacob/seo-*`, two closed agent branches. Ask before deleting; they hold unmerged work.

## Approvals

- Given for this thread today: merge without asking each time once checks pass and the change was tested; delete merged work folders and branches; replace the four Brevo lifecycle emails; all marketing live without review; Linear as the tracker (she will sign in when the login starts); one real $3 purchase by her when asked.
- Still needed: her word to restart everyone's 14 days ("turn"); taking Back soon down (end of plan); her click to submit the iPhone build in App Store Connect.

## Decisions made by the agent, to show her

- Typed searches are kept 90 days, included in the data export, deleted with the account, and named in the privacy policy.

Screenshots: `~/.bb/thread-storage/thr_5sp6hf7a2j/screenshots/`.
