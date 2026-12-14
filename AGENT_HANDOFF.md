# Handoff: count the iPhone app's Premium checkout handoff to Stripe (#1459)

**In plain words:** When someone taps Upgrade in the iPhone app, Plot now records two things it already records on the website: that it was about to open Stripe's payment page, and whether asking for that page or opening the browser failed. Nothing looks different to the person. It matters because iPhone upgrades were invisible between the tap and Stripe, so a broken handoff on the phone could not be told apart from someone changing their mind. Savannah does not need to do anything now. iPhone users only send these numbers once the next App Store build is out.

- **Status:** finished, pull request open, waiting for review. Not merged.
- **Goal:** GitHub issue #1459, "Track the native Premium checkout handoff to Stripe"
- **Owner:** Claude Code (subagent of bb thread thr_m4r9vfnsrw)
- **Branch:** `agent/2026-12-14-iphone-checkout-handoff`
- **Worktree:** `~/Developer/PLOT-worktrees/2026-12-14-iphone-checkout-handoff`
- **Last updated:** 2026-12-14

## State found

Web already sent both events through `redirectToCheckout` in `packages/core/premiumCheckout.js`. The phone did not use that helper: `apps/mobile/lib/usePremiumCheckout.ts` called `requestBillingUrl` and `Linking.openURL` itself and sent nothing.

## Done

- `apps/mobile/lib/usePremiumCheckout.ts`: `start()` goes through `redirectToCheckout`, passing `Linking.openURL` as the browser open and the phone's own `track()`. Gating is untouched (`allowed`, `closed`, the waitlist, the trial refusal).
- `apps/mobile/lib/analytics.ts`: `flushAnalytics()`, so the event is sent before the app goes to the background. Same gate as `track()`.
- `packages/core/premiumCheckout.js`: JSDoc only. The `track` props type is now `Record<string, string | number>`, which is what the helper sends and what the phone's transport accepts.
- `packages/core/tests/unit/premiumCheckout.test.js`: two tests for the phone's shape (a rejected browser open, a failed request).
- Docs: `docs/analytics/checkout-outcomes.md` (Browser handoff), the Upgrade row in `docs/agents/web-mobile-parity.md`, and the comment at the top of `apps/web/src/hooks/usePremium.js`.

No event names were added. No `action_failed` is sent, matching web's checkout.

## Checks

- Passed: `pnpm --filter @plot/mobile run typecheck`; `pnpm run check` (lint 0 errors, 166 warnings, none in the changed files; build and bundle size passed); `pnpm run test:unit` (796 web, 1802 of 1803 core with 1 skipped, 142 agent tests, 0 failures).
- A second agent read the diff before the pull request opened and found no problems.
- **Not done:** not run on an iPhone or simulator, and no phone event has been seen in PostHog. A development build sends no analytics, and tapping Upgrade creates a real Stripe session.

## Approvals

- Given: build #1459 and open a pull request.
- Still needed: Savannah's yes to merge. A new App Store build for iPhone users to get it.

## Next action

Wait for review. Before merge, delete this file in the last commit (`pnpm run worktrees -- done`). After the next iPhone release, look for `premium_checkout_redirect_attempted` with `platform = ios` in PostHog.

## Blockers

None.
