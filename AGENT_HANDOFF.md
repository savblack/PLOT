# Go Premium: no charge until the 14 days end

**In plain words:** when someone presses Go Premium, Plot now takes their card and
waits to charge it until their 14 free days are over. A brand new account waits the
full 14 days. An account part-way through waits only the days it has left. An account
with no days left, or anyone who has paid for Premium before, is charged straight away.
It works the same on the web and on iPhone, because iPhone's Upgrade opens the same web
checkout. Nothing is live until this is merged. Savannah needs to read the new wording
(listed in the pull request) and say whether to merge.

- **Status:** active (work finished, waiting on Savannah's read and a merge decision)
- **Owner:** Claude (bb thread thr_q4i6fyj7ax)
- **Branch:** `agent/2026-12-31-premium-trial-checkout`
- **Worktree:** the bb worktree for that thread (not under `../PLOT-worktrees/`; bb made it)
- **Last updated:** 2026-12-31

## Goal (Savannah, 31 Dec 2026)

"It should follow the start tracking path if they don't have an account, take their
credit card and sign them up but say you have 14 days free and will only be charged
after 14 days. If they have an account already ... if they are within the free 14 days
just apply whatever is remaining in those days so they're only charged at the end and
if no days are remaining charge them straight away." Also: "existing accounts
resubscribing shouldn't get the 14 days", web and iPhone both, its own pull request.

## What was built

- Server (`supabase/functions/_shared/billingPolicy.ts` `premiumTrialDays`,
  `checkout.ts`, `stripe-billing/index.ts`): with the 14 days rule on, the days left
  of the account's own 14 days go to Stripe as the trial, rounded up to a whole day.
  None left, or an earlier subscription: charged at once. Rule off: the old 7-day
  trial, unchanged. No migration.
- The "less than 2 days left" case: Stripe refuses an exact end date under 48 hours
  away, so whole days are sent and part of a day rounds up. Nobody is charged before
  their 14 days end; the cost is at most one extra day of Premium.
- Days are counted from when the checkout attempt began, so a retry of the same
  Stripe request sends the same number.
- Apps (`packages/core/billing.js` `firstChargeWaitsUntil`,
  `packages/core/useFirstChargeDate.js`, web `usePremium.js`, iPhone
  `usePremiumCheckout.ts`): the dated promise is shown only to an account owed it, and
  checkout is refused rather than charged if the server disagrees.
- Wording: `packages/core/copy/plansPage.js`, `apps/website/pricing.html`,
  `apps/website/copy/plans.js`, `docs/ops/free-plan-switch-on.md`.

## Checks

- `pnpm run check`: pass
- `pnpm run test:unit`: 866 + 2449 pass; 158 of 159 script tests (the one failure,
  `titlePageIndexWrite.test.mjs`, needs a local Postgres the sandbox blocks; unrelated)
- `pnpm run edge:check`: pass (39 functions, 493 tests)
- A second agent read the diff before the pull request (billing change rule).
- Not done: a real checkout against Stripe. Nothing here was run against Staging or
  production.

## Next action

Savannah reads the wording and decides on merging. Merging redeploys the
`stripe-billing` edge function to production through `supabase-deploy.yml`; watch that
run. Remove this file in the last push before merge.

## Approvals

- Given: build it, own pull request, web and iPhone, pick the edge-case answer.
- Still needed: merge. The Terms page (`apps/website/terms.html`, "The first 14 days
  free. No credit card required.") was left as it is; it stays true for an account
  that does not subscribe, but Savannah may want a sentence added about going Premium
  during the 14 days.
