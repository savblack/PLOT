# The free plan on screen: the 14 days, the question, and read-only pages

**In plain words:** this builds the part people will actually see of "14 days of
everything, then go Premium or keep one thing for free". When the 14 days are over,
both apps ask the question. A book or game page hides the buttons a read-only account
cannot use and says why. Any save that is refused for that reason, anywhere in either
app, now shows a short message instead of failing silently. All of it is switched off:
nobody is asked anything until one row is written to the database by hand, and that
only makes sense once books and games are live. Savannah needs to confirm one decision
(below) and say yes before this merges, because it adds a database rule.

**Decided 13 Dec 2026:** a person can change what they keep once every 30 days, from
Settings. Nothing is removed by a change. (It was permanent before.)

**Decision to confirm:** accounts that already exist when the rule is switched on get
a fresh 14 days from that day, then the question. Built that way because it is the
gentlest option; it is one line in the migration if she wants something else.

- **Status:** active
- **Owner:** Claude Code (bb thread thr_bcnve4rmvf)
- **Branch:** `agent/2026-12-13-free-plan-screens`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_bcnve4rmvf-1/PLOT`
- **Last updated:** 2026-12-13
- **Note for the owner:** main was merged into this branch on 2026-12-13 by bb thread thr_z4wjqcw27w, at Savannah's request, after #1921 put it in conflict (one row of `docs/agents/web-mobile-parity.md`; both rows kept). Run `git pull` in this worktree before the next commit.

## Done

- `supabase/migrations/20261213100000_free_plan_trial.sql`: table `free_type_rule`
  (no row = off), `my_free_plan()` (choice, Premium, trial end), and
  `choose_free_type()` refuses before the 14 days are over (`free_type_too_early`).
- `packages/core/freeType.js`: `loadFreePlan`, `freePlanAccess`.
  `packages/core/useFreePlan.js`: the hook both apps use.
- `packages/core/actionFailures.js`: a save refused as read-only shows the shared
  notice, from the one place every failed save is reported.
- `packages/core/copy/freePlan.js`: every sentence, shared by both apps.
- Web: `apps/web/src/components/FreePlanChoice.jsx` (mounted in `App.jsx`),
  read-only `MediaItemPage.jsx`, no save button in `CatalogResults.jsx`.
- iPhone: `apps/mobile/components/FreePlanChoice.tsx` (mounted in `app/_layout.tsx`),
  read-only `MediaItemView.tsx`.
- Changing the choice: `choose_free_type()` accepts a change once the current choice is
  30 days old; `my_free_plan()` answers `can_change` and `can_change_at`. Web:
  `FreePlanSetting.jsx` in Settings, Billing. iPhone: `FreePlanSettings` in
  `app/(app)/settings.tsx`.
- Tests: `packages/core/tests/unit/freeType.test.js`,
  `apps/web/tests/smoke/media-item.spec.js`, `scripts/staging-free-type-test.sql`.

## Checks

Passed: `pnpm run check`; core unit tests (1764); web unit tests (one known
sandbox-only failure, `record_title_page_index`); mobile typecheck;
`migrations:check`, `migrations:contract`, `copy:check`, `core:check`,
`db:block-clause`; `deno lint`; Playwright `media-item` and `library` specs (12);
`pnpm run staging:test -- all` (371 PASS, 0 FAIL, rolled back).

A second agent read the diff: no way to make the permanent choice wrongly; six
smaller findings, all fixed (the database now judges when the 14 days are over, an app
left open asks without a restart, the question cannot stick on Saving, no misleading
notice for books and games, the question waits for onboarding and stays off every
Settings page).

Not verified: anything on a real iPhone or simulator (the feature is off in every
build); `db:migration-test` and `db:function-diff`.

## Next action

Wait for CI, then ask Savannah to confirm the decision above and say yes to merge.
Delete this file in the last commit before merge.

## Approvals

Given: "action" for both follow-ups (covers building, not merging, and not switching
the rule on). Needed: a yes to merge; later, a separate yes to switch the rule on in
production (`insert into public.free_type_rule (starts_at) values (now());`).

## Left for later

- Movie and TV buttons are not hidden for an account that keeps Books or Games. The
  save is refused and now explains itself. Hiding each one is a pass over the older
  screens.
- The existing 7-day card trial at checkout is unchanged. After the 14 days a new
  subscriber would still get those 7 days.
- The database does not limit an account that has not answered, so an old iPhone
  build (which cannot ask) keeps working until it updates.
