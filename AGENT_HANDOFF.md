# No 7-day card trial once the 14 days of everything are on

**In plain words:** once the free-plan rule is switched on, the 14 days of everything
are the trial, so checkout no longer adds 7 more free days. Nothing changes today,
because the rule is still off. Savannah has nothing to do until launch day; the
checklist for that day is `docs/ops/free-plan-switch-on.md`.

- Status: finished, pull request open, NOT to be merged without Savannah's yes.
- Owner: Claude Code (bb thread thr_bcnve4rmvf). Last updated 2026-12-13.
- Branch: `agent/2026-12-13-free-plan-checkout-trial`, from `origin/main` f9946c1e0.
- Worktree: bb-managed, `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_bcnve4rmvf-1/PLOT`.

## Done

- Checkout (`supabase/functions/_shared/checkout.ts`) gives no trial when a row exists
  in `free_type_rule`; a client that still promised one gets the existing 409
  `trial_unavailable`.
- Migration `20261213120000_no_card_trial_under_free_plan.sql`: `get_my_billing_status()`
  gains `cardTrial` (whole prior body kept; compared with the live Staging definition).
- `trialEligible()` in `packages/core/billing.js` honours `cardTrial`; fixed trial
  sentences on web and iPhone hide when it is false (`useCardTrialOffered`).
- Runbook `docs/ops/free-plan-switch-on.md`.

## Checks passed

`pnpm run check`; core unit 1784; web unit 754; mobile typecheck; `migrations:check`,
`migrations:contract`, `copy:check`, `core:check`, `db:block-clause`; `deno check`,
`deno lint`, `_shared` deno tests 197; `pnpm run staging:test -- all` 34 tests (rolled back).

## Not checked

- Nothing was opened on an iPhone or simulator.
- An open Stripe checkout page from before switch-on keeps its terms for up to 24 hours
  (left alone on purpose, noted in the runbook).

## Next action

Wait for Savannah's yes to merge. Delete this file in the last commit before merge.
Merging applies the migration to production (additive: one new key in a read).

## Approvals

- Given: none needed to open the pull request.
- Still needed: merge; and, separately, switching the rule on in production on launch day.
