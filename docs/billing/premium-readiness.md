# Plot Premium readiness

First reviewed 16 September 2026. **Last reviewed: 14 December 2026.** This is a build
assessment, not evidence of a live payment test. The file path next to a claim is
where it was checked on 14 December.

## What changed since September

1. **The free plan is about to change, and the change is built and switched off.**
   The new rule (decided 13 December 2026): 14 days of everything, then go Premium
   or keep one thing free (Movies and TV, Books and audiobooks, Games, or Anime and manga). The rest
   becomes read-only, nothing is removed, and the pick can change once every 30
   days. While it is off, checkout still gives the 7-day card trial. Once a row
   exists in `free_type_rule`, checkout gives no card trial
   (`supabase/functions/_shared/checkout.ts`, `trialEligible()` in
   `packages/core/billing.js`). The checklist for the day is
   [free-plan-switch-on.md](../ops/free-plan-switch-on.md).
2. **Books, audiobooks and games are part of the product, built and switched off**
   (`MEDIA_CATALOG_ENABLED = false` in `packages/core/features.js`). With them,
   Premium also means tracking everything together (`packages/core/freeType.js`).
   Savannah reports that IGDB agreed to commercial use in writing on 13 December
   2026. Hardcover is settled on its published API rules (Savannah, 30 Dec 2026). Both are a checklist item in
   free-plan-switch-on.md.
3. **The 2 December 2026 pivot removed much of the September "wider scope".**
   Watch together and shared-watchlist intersections were deleted. Actor and
   director alerts, season-ready alerts and custom looks are hidden behind
   switches that are off ([pivot-cut-flags.md](../ops/pivot-cut-flags.md),
   `packages/core/features.js`).
4. **Positioning.** Plot is a personal media library, not a journal (`AGENTS.md`; it was a "movie and TV companion" until 30 Dec 2026).
5. **Public checkout is open in production.** Web checkout is wired to Stripe
   (`apps/web/src/hooks/usePremium.js`), and the public production endpoint `billing-availability` answered `{"checkoutAvailable":true}` (HTTP 200) to a request with no account at 23:06 Sydney time on 14 December 2026.
   For a signed-out caller that answer is true only when `STRIPE_CHECKOUT_ENABLED`
   is exactly `true` (`supabase/functions/billing-availability/index.ts`,
   `mayStartCheckout` in `supabase/functions/_shared/billingPolicy.ts`). Whether a
   real purchase has ever completed is not recorded in this repo. The September line "public pricing and
   media-sync flags remain disabled" is no longer true: both flags are on
   (`apps/web/src/launchFeatures.js`).

The current feature-by-feature state is the table in
[features-to-build.md](../premium/features-to-build.md), section 1. It is not
repeated here.

## Product decision

Price is fixed: US$3 monthly or US$24 yearly, taxes included (four months free
against monthly). Do not reopen it.

What Premium is today is whatever `packages/core/copy/plansPage.js` says, and
nothing else: unlimited Decide picks, unlimited custom lists,
smart lists and a live calendar subscription (`premiumFeatures`). Free keeps
tracking, watch history, discovery, viewing stats, one Decide pick a day, five
custom lists, in-app alerts, imports and data exports (`freeFeatures`,
`comparison`). Existing lists must remain accessible after cancellation.

After switch-on, Premium is also tracking movies and TV, books and audiobooks,
games, and anime and manga together, and a free account keeps one of the four
(`packages/core/copy/freePlan.js`). The rewritten plan wording for that day is in
draft PR #1941, deliberately unmerged. It is pending, not current.

Plex and Trakt are a one-off history import that Free accounts can use, not a
Premium benefit (comments in `apps/web/src/launchFeatures.js`). Do not advertise
automatic tracking from any streaming service.

The September "wider scope" (collaborative-list hosting, shared-watchlist
intersections, actor and director alerts, season-ready alerts, widgets) is a
historical record of what was approved then. It is not the current plan. See item
3 above. Import delivery is tracked in [migration-tracking.md](migration-tracking.md).

## Competitor cross-check

This table is a dated record from 16 September 2026 and has not been refreshed.
One correction, 14 December 2026: the Letterboxd row originally concluded that
"journal presentation fits Plot better". Plot dropped the journal positioning in
November 2026, so that conclusion no longer applies. The rest of the row stands.

Official sources accessed 16 September 2026. Prices below are displayed dollar
amounts; regional checkout prices and tax were not independently verified.

| Product | Paid offer | Implication for Plot |
| --- | --- | --- |
| [Letterboxd](https://letterboxd.com/pro/) | Pro $19/year: statistics, streaming filters/alerts, no ads. Patron $49/year adds custom artwork and presentation. Unlimited lists are free. | A list limit alone is not a compelling differentiator. Do not charge for basic tracking. |
| [SIMKL](https://simkl.com/vip/) | Pro $34.99/year. VIP $34.99 every six months adds reviews of viewing periods, calendar sync, backup and exports. Lifetime $249. | Calendar sync is an established paid convenience. Keep Plot data export free as already promised. |
| [Trakt May 2026 product update](https://forums.trakt.tv/t/trakt-product-update-may-2026/111812) | Official direction: useful free tracking and casual Plex sync; VIP for heavier use, multiple servers, near-real-time sync and deeper control. | Basic sync is becoming less distinctive. Current checkout price could not be verified; do not reuse the old US$60 figure as a fresh quote. |

## Existing implementation

The list below describes the September billing branch. It still holds except where
noted.

- Stripe Checkout, customer portal, signed webhook, database entitlements and
  calendar feed exist. The web pricing page and the Plex and Trakt rows are now on
  (`apps/web/src/launchFeatures.js`).
- New subscribers get a 7-day card trial at checkout (`PREMIUM_TRIAL_DAYS` in
  `supabase/functions/_shared/billingPolicy.ts`) until the free-plan rule is
  switched on, and none after.
- Shared, web, and marketing prices are US$3/month and US$24/year. The server accepts 300 and 2400 cents.
- Plans copy lives in core with a web shim. It shows calendar benefits and free
  statistics and export, and does not promise sync.
- Preserve the selected plan through anonymous signup.
- Show payment confirmation pending until the profile confirms entitlement.
- Require STRIPE_CHECKOUT_ENABLED=true on the server, an explicit supported plan,
  and an active USD Stripe price matching the advertised amount and interval.
- Fail closed when the billing-account lookup fails, rather than creating another
  checkout after a database error.

## Required before accepting payments

This heading is the September one. Public checkout has since opened in production
(item 5 of "What changed since September"), so this list is now a record of what
was required and what evidence exists, not a gate still ahead. Whether a real
purchase has ever completed, and whether the Plex + Trakt gate was lifted, are open
questions for Savannah, listed in features-to-build.md, section 10. Items 2 to 5
below are engineering evidence from September and October 2026 and were not re-run
for this review.

1. **Licences:** TMDB is settled. Plot has TMDB's approval to use its API without
   a contract, and it is not a launch blocker (`AGENTS.md`, "Settled external
   approvals"). For books and games, the IGDB and Hardcover agreements gate the
   media catalog and the free-plan rule, not checkout itself
   (free-plan-switch-on.md).
2. **Checkout concurrency:** `claim_billing_checkout` takes a per-user row lock
   and a two-minute lease. Customer creation uses idempotency key
   `plot-customer-<user id>`. Session creation uses `plot-checkout-<operation id>`.
   An open session is reused. Any subscription that is not `canceled` or
   `incomplete_expired` sends the member to the portal instead of a second
   Checkout. Coverage: `supabase/functions/_shared/checkout.test.ts`. Two
   browsers against staging were not re-run for this change.
3. **Webhook durability:** signature verification rejects a missing or invalid
   `Stripe-Signature` before any write. `apply_stripe_subscription_event`
   inserts `stripe_events` in the same transaction as the billing row, so a
   repeated event id does not apply twice. Handled events: `checkout.session.completed`,
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.payment_failed`,
   `invoice.payment_succeeded`, and `invoice.paid`. Invoice events refetch the
   subscription and write that status. They do not invent one from the invoice.
   Staging rollback tests still stand. A signed production delivery of this set
   was not run for this change. See
   [test evidence](stripe-test-verification.md#subscription-and-access-follow-up-2026-09-23).
4. **Entitlement consistency:** web now reads the authoritative entitlement and
   retains billing management after expiry. The new badge write uses the database
   grace policy. Staging backend rollout is complete; actual signed payment activation is pending.
   (Written in September. The iPhone app's checkout wiring has since been built: see item 6.)
5. **Lifecycle proof in Stripe test mode:** purchase both plans; delayed activation;
   decline; renewal; failed renewal and recovery; cancel at period end; resume;
   plan switch; expiry; portal access after loss of entitlement. Prove list data
   survives downgrade and the calendar feed stops granting expired access.
6. **Native payments (PLO-526): decided, there will be none.** Plot has no
   in-app purchase route: no StoreKit, no RevenueCat, and so no App Store Connect
   subscription products to set up. Mobile is iPhone only.
   Premium is bought on the web only. Mobile's Upgrade to Premium (the upgrade
   sheet and Settings > Premium) asks the same `stripe-billing` function web
   does for a Stripe Checkout URL and opens it in the browser, or becomes the
   waitlist while `billing-availability` says checkout is closed
   (`packages/core/premiumCheckout.js`, `apps/mobile/lib/usePremiumCheckout.ts`).
   Entitlement stays in `billing_customers` / `is_premium()`, so no non-Stripe
   subscription store is needed.

   **Storefront gating.** Apple allows a link to external purchase without an
   entitlement only on the United States storefront (App Review Guidelines
   3.1.1(a), 3.1.3), so the control is drawn only when iOS reports the US
   storefront (`packages/core/purchaseLinkOut.js`, read through the local
   `apps/mobile/modules/plot-storefront` module). Any other storefront, or an
   unknown one, shows no control and no instruction to buy; a member
   who bought on the web still has Premium there. Other regions would need the
   StoreKit External Purchase Link Entitlement, which has not been applied for.
   What to say to App Review is in `docs/launch/app-review-notes.md`. Re-read the
   guidelines before each submission.
7. **Operational setup:** live prices, portal, webhook and support details follow
   [stripe-launch.md](stripe-launch.md); the first real purchase follows
   [pilot-purchase-checklist.md](pilot-purchase-checklist.md), whose boxes are
   unticked. The server switch is already set in production (see above); no
   record of the launch approval or of a completed purchase is in this repo.
8. **Free-plan rule (new, 13 December 2026):** before the `free_type_rule` row is
   written in production, the copy that mentions the 7-day trial has to change
   and an iPhone build that can ask the question has to be live. Follow
   free-plan-switch-on.md. It needs Savannah's explicit yes.

Schema work in items 2–4 must follow `docs/ops/migrations.md`: inspect live function bodies,
run migration restore and function-diff checks, then obtain approval before
production application. No production migration, production configuration or live payment was
performed by this branch. Sandbox payments and rollback-only staging proofs are
recorded separately from deployed readiness.

Reference: [Stripe webhook guidance](https://docs.stripe.com/webhooks) covers
retries, duplicates and non-guaranteed event order. Local checks do not substitute
for signed test-mode event delivery and browser checkout verification.
