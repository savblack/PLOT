# Handoff: social features back on

**In plain words.** Public profiles and following accounts (with Your people) are
switched back on in the code, on a branch. Top 5 was switched on too and then dropped
again the same day (Savannah, 28 Dec 2026): it stays hidden while the concept is rethought. Nothing is live yet: it goes live on the website
the moment this branch is merged, and on iPhone with the next App Store build. Three things
do not come back just by flipping the switches, and each needs Savannah's answer before a
merge: (1) other people's watch history will not show on their profile until a database
change reopens it, (2) the Your people feed will go out of date unless a paused daily job is
restarted, and (3) Apple's review notes and the community guidelines still say every profile
is private.

Status: **paused**. Checkpoint commits are pushed to GitHub on
`agent/2026-12-28-social-back-on`. No pull request is open.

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

## Approvals needed from Savannah

1. **Merge.** Merging puts all three features live on the website at once.
2. **History on other people's profiles.** `20261222230000_close_cross_user_review_reads.sql`
   made `history` readable by its owner only. A visitor to a profile sees 0 watched, no
   recent titles and no average rating. Reopening it is a new migration (the SQL is in that
   file's "TO RESTORE" comment) and it makes review text readable through the API again for
   public profiles and accepted followers. Not written. Needs a yes, and a different agent
   to read it first (it is a permission change).
3. **The Your people daily job.** `premium-alerts-people` is paused. Without it the feed is
   filled only at the moment of a follow. Restarting it is one line in a migration:
   `select cron.alter_job(job_id := jobid, active := true) from cron.job where jobname = 'premium-alerts-people';`
   Not written. It calls TMDB for every followed person every day.
4. **Apple.** The review notes and the community guidelines must change before the next
   iPhone build. See `docs/launch/app-review-notes.md`.

## Exact next action

Get answers to 2 and 3. Then either write the migration(s) on this branch or merge without
them knowing what is missing. Install Chromium and run the smoke tests. Open the pull request
as a draft, and delete this file in the last push before merge.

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
