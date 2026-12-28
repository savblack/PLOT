# Handoff: social features back on

**In plain words.** Public profiles and following accounts (with Your people) are
switched back on in the code, on a branch. Top 5 stays hidden while the concept is rethought
(Savannah, 28 Dec 2026). Savannah also said yes, on 28 Dec 2026, to two database changes, and
both are now written on this branch: one lets visitors see a public profile's watch history
again, the other restarts the daily job that keeps Your people current. Nothing is live yet.
Everything, including both database changes on the live database, takes effect the moment
this branch is merged (iPhone needs the next App Store build). Still open before a merge:
Apple's review notes and the community guidelines still say every profile is private.

Status: **paused**. Checkpoint commits are pushed to GitHub on
`agent/2026-12-28-social-back-on`. No pull request is open.

## Favorites (branch `agent/2026-12-28-favorites-back`, stacked on the social branch)

Savannah, 28 Dec 2026: "leave top 3/top 5 for now and just bring back favourites". Top 5
stays off. Favorites was deleted on 21 Dec 2026 (#2066, `fc3223917`); this branch reverts
that commit, reconciled with what changed since, and sets `FAVOURITES_ENABLED = true`.

- Back: the heart on a title (title page menu, list cards, search), the Favorites shelf on
  the iPhone Library, on your own profile and on a public profile, the public Favorites page,
  the `favourite_added` / `favourite_removed` events and the `favourite_add` / `_remove`
  failure kinds.
- New: the web Library has a Favorites shelf (it was rebuilt on 22 Dec, after the deletion).
  The rule is shared: `libraryFavorites` in `packages/core/libraryStageB.js`, tested in
  `libraryStageB.test.js`; the iPhone Library uses it too.
- Not restored, because the screens are gone: hearts on the old web Home, Tonight, Discover,
  My Lists and old title panel, and the old iPhone My Lists and search screens.
- No migration: `user_favourites`, its policies and its saved rows were never removed.
- Checks: core 2381 and web 837 unit tests pass; `pnpm run check` passes (0 lint errors);
  mobile typecheck passes; `copy:check`, `core:check` pass. `edge:check`: every function
  type-checks and 433 shared tests pass; its lint step could not write `/tmp/edge-lint.out`
  inside the sandbox, so that step is unconfirmed. Smoke tests and Storybook not run. Nothing
  opened in a browser or simulator.
- Next: look at a title page, the Library and a profile in the Cloudflare preview and the
  simulator; PostHog action 333110 and `docs/analytics/tiers.md` call `favourite_added`
  retired and need rewording.

## Goal

Turn `PUBLIC_PROFILES_ENABLED` and `FOLLOWS_ENABLED` back on (`TOP_FIVE_ENABLED` stays off)
(`packages/core/features.js`), and bring every test, generated file and doc that pinned them
"off" into agreement. No redesign: a design pass is happening separately in Figma.

- Owner: Savannah asked for this on 28 Dec 2026.
- Branch: `agent/2026-12-28-social-back-on` (from `origin/main` at `f4d422eb7`).
- Worktree: `/Users/savannahblack/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_karxq2dp89-1/PLOT`.
  This is a harness worktree, not `~/Developer/PLOT-worktrees/`. No file under
  `packages/core` was added or moved, and `pnpm run core:check` passes.
- Last updated: 28 Dec 2026.

## Done

- `PUBLIC_PROFILES_ENABLED` and `FOLLOWS_ENABLED` are `true`, each with a "Back on since 28 Dec 2026 (Savannah)" note. `TOP_FIVE_ENABLED` is `false` again (second commit).
- `supabase/functions/_shared/importEngine.generated.js` regenerated with
  `pnpm run import-engine` (it copies `FOLLOWS_ENABLED`).
- Tests rewritten to state the new truth, with the "off" rule still covered by passing the
  switch in: `packages/core/tests/unit/pivotCutFlags.test.js`, `homeLayout.test.js`,
  `onboardingRedesign.test.js`, `premiumFirstWeek.test.js`, `shareCards.test.js`;
  `apps/web/tests/unit/pivotCutServerJobs.test.js`, `search.test.js`; comments only in
  `profileVisibility.test.js`, `publicProfileSsrCache.test.js` and the two smoke specs.
- `homeSectionAvailable` (`packages/core/homeLayout.js`) takes the switch as an optional
  fourth argument so a test can check the hidden rule. One piece of "off" coverage was lost:
  that a hidden shelf keeps its saved place when another shelf is moved
  (`moveHomeSection`). That would need the switch threaded through three more functions.
- No copy module needed rewording: `copy/searchPalette.js`, `copy/notifications.js` and
  `copy/people.js` already choose their wording from the switches.
- Docs: `docs/ops/pivot-cut-flags.md` (rows marked back on, and a new section "Back on
  28 Dec 2026: what is still outstanding"), `docs/premium/features-to-build.md`,
  `docs/launch/app-review-notes.md` (new section "Before the first build with profiles and
  follows"; the text to paste is unchanged because the build with Apple has these off).

## Checks

- `pnpm run test:unit`: web 836 of 836, core 2372 of 2372, scripts 158 of 159. The one
  failure, `titlePageIndexWrite`, fails the same way on `origin/main` before any change.
- `pnpm run check`: pass (0 lint errors, 125 warnings, none new; build and bundle size pass).
- `pnpm --filter @plot/mobile run typecheck`: pass.
- `pnpm run edge:check`: pass (36 functions, 423 shared tests, lint clean).
- `pnpm run copy:check`, `pnpm run core:check`: pass.
- `pnpm run test:smoke`: **not run.** Playwright wants Chromium build 1260 and this Mac has
  1259, so all 141 tests failed to launch a browser. Run `npx playwright install chromium`
  and then `pnpm run test:smoke`.
- Nothing was opened in a browser or a simulator.

## Database changes (third commit)

- `supabase/migrations/20261228120000_reopen_profile_history_reads.sql`: puts the `history`
  and `feed_posts` select policies back to "visible by profile visibility", undoing
  `20261222230000`. A public profile's review text and ratings are readable through the API
  again, on purpose. Private profiles: accepted followers only. Nobody across a block.
- `supabase/migrations/20261228120100_resume_people_feed_job.sql`: sets pg_cron job
  `premium-alerts-people` active. `premium-alerts-seasons` stays paused.
- `scripts/staging-review-access-test.sql` rewritten for the new rule (32 checks, four
  viewpoints, public, private and blocked); one line flipped in
  `scripts/staging-visibility-test.sql`.
- Neither migration has been applied anywhere. They apply to production and Staging on merge.

Checks for these (after merging `origin/main` at `b9c80006a` into the branch):
`migrations:check`, `migrations:contract`, `db:block-clause` pass.
`pnpm run staging:test -- review-access`: 32 of 32 on Staging (rolled back), including a
pending follow request and a block in each direction. `staging:test -- all` before the merge
of main: 44 of 46; the two failures (`import-worker-saves`, `tracking-jobs`) were the branch
being behind main's watchlist rename and both pass after the merge. `all` was not rerun in
full after the merge. Core 2375 and web 837 unit tests pass.
`pnpm run db:migration-test`: **not run.** It needs `PLOT_PRODUCTION_DB_PASSWORD` or
`SUPABASE_DB_URL` in the main checkout's `.env`, and neither is there. The migration test in
CI covers it once the pull request is marked ready.
A second agent read both migrations and found nothing wrong; its test gaps (pending follower,
reverse block) are now covered.

## Approvals

- Given by Savannah on 28 Dec 2026: both migrations above; Profile A (Shelves) is the layout
  to build.
- Still needed: **merge** (it makes the features and both database changes live at once),
  and the Apple review notes and community guidelines wording
  (`docs/launch/app-review-notes.md`).

## Exact next action

Install Chromium and run the smoke tests. Open the
pull request as a draft, delete this file in the last push, and merge only when Savannah asks,
with `pnpm run pr:merge -- <number> --wait`. After merge, confirm both versions are in
production's `supabase_migrations.schema_migrations` and that `cron.job` shows
`premium-alerts-people` active.

## Not done, noticed

- Top 5 is hidden. If it returns it needs a new editor: `TopFiveSection`
  (`apps/web/src/components/ListSections.jsx`) is not drawn anywhere. iPhone's
  `TopTenSection.tsx` is not drawn either; iPhone can still add from "Add to list".
- No report control on account rows in search or on follow requests on web
  (`REPORT_SURFACES` names `search_result` and `suggested_user`; nothing uses them).
- Nothing screens a username, display name, bio or photo for objectionable content.
- The server-rendered profile's description has an em dash and a lowercase "plot" in prose
  ("See what @sam is watching — their film & TV taste on plot.", `functions/u/[username].js`).
- `docs/ops/app-store-listing.md` line 202 still says public profiles are hidden.
