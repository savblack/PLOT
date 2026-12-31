# Switching on "14 days of everything, then keep one for free"

> **Changed on 26 Dec 2026 (migration `20261230090000`, Savannah's decision).** The window moved:
> `free_type_rule.starts_at` is now **1 Jan 2027 00:00 UTC** (it was 18 Dec 2026 08:27 UTC). Every
> account that exists by then gets 1 to 15 Jan; a sign-up after 1 Jan gets 14 days from signing up.
> The first limit (pick one, or keep Movies and TV) and the day-15 question move to 15 Jan. During
> the window every Premium feature is on too (`premium_extras_on()`, core `premiumExtrasOn`), but
> only once it has started: before 1 Jan media access is as before and Premium's extras stay locked
> for free accounts. `my_free_plan()` gains `trial_starts_at` and `trial_started` for that.

> **Changed on 21 Dec 2026 (migration `20261221110000`).** An account that has not picked now keeps
> Movies and TV once its 14 days are over, whenever it was created (before, only an account from
> before the rule did). The day-15 question stays: an account that has not answered is asked once
> (`shouldAskFreeType`), and can put it away on a device (Not now); putting it away changes
> nothing. `my_free_plan()` has a new `picked` key to tell an answer from the default. Where this
> page says an account created after the row "meets the question", it still does, and the same
> goes for an older one: both are asked, neither is stopped.

**In plain words:** the free-plan rule is built and switched off. Switching it on is one
row in the production database. It starts a 14-day clock for every account, so it must
happen on the day books, games and anime go live, not before. This page is the checklist for
that day. Nothing here should be done without Savannah's explicit yes for production.

## What the rule does once it is on

- Every account gets 14 days of everything. An account that already exists gets a fresh
  14 days from the moment of switch-on (Savannah, 13 Dec 2026).
- After that, both apps ask the question: go Premium, or pick one thing to keep tracking
  for free (Movies and TV, Books and audiobooks, Games, or Anime and manga). The rest becomes read-only.
  Nothing is ever removed.
- The pick can be changed once every 30 days, from Settings.
- **Accounts that exist when the row is written keep Movies and TV** (Savannah, 18 Dec 2026).
  They get the same 14 days of everything, then Screen stays free and they are never asked
  the question. Nothing is written to their accounts: the database treats an account created
  before `free_type_rule.starts_at` as having picked Screen
  (`free_type_default()`, `supabase/migrations/20261218100000_existing_accounts_keep_screen.sql`),
  and `my_free_plan()` reports it so the apps agree. They can subscribe, or pick something
  else once with no 30-day wait. Only accounts created after the row meet the question, and
  they have 14 days before they do, so an iPhone build that cannot ask it is not a blocker
  for existing people.
- There is no 7-day card trial at checkout any more. The 14 days are the trial.

## Why it cannot be switched on early

The clock starts at switch-on. If the row is written while books, games and anime are still
hidden (`MEDIA_CATALOG_ENABLED` is `false` on `main` in `packages/core/features.js`), nobody sees
anything, the 14 days run out unseen, and on the day books, games and anime appear every
account created after that start is asked the question at once. The apps also only read the rule while
`MEDIA_CATALOG_ENABLED` is on.

Checkout is different: it stops giving the 7-day card trial the moment the row exists,
whether or not books, games and anime are visible.

## Before the day

- [x] The IGDB commercial agreement is in hand (in writing; Savannah, 13 Dec 2026).
- [x] AniList (anime and manga) needs no key and no permission: it is free while Plot's
      revenue is under $150 a month (Savannah, 16 Dec 2026). Its Terms forbid using AniList
      as a backup or data store, and mass collection, which is why `catalog-search` stores
      only the items a person searched for or opened, never a bulk copy. Keep it that way.
- [ ] `catalog-search` is deployed by hand with the AniList code (`supabase functions deploy
      catalog-search --project-ref mkegtssedjyqldysvzga --use-api`, from an up-to-date `main`;
      Supabase is not deploying on merge, see AGENTS.md). Needs Savannah's yes. Without it a
      search for anime or manga finds nothing, and so does the new migration
      (`20261216110000_anime_group.sql`) until it is confirmed applied on production.
- [x] Hardcover (audiobooks) is settled on its published API rules (Savannah, 30 Dec 2026;
      `AGENTS.md`, "Settled external approvals"). A product that charges may use facts about
      books and editions, may not use other people's reviews, ratings or lists, and must copy
      covers and serve its own, which `catalog-search` does (`_shared/catalogHardcover.ts`).
- [ ] `HARDCOVER_API_TOKEN` is set as a function secret in production (a Hardcover account's
      API key; it expires on the date chosen when it was made, so note that date). Without
      it audiobooks are simply left out of search and nothing else changes. One key allows 60
      requests a minute and 5,000 a day for everyone together (50,000 on Hardcover's
      Supporter plan); a search is one request and so is opening an audiobook the first time.
- [x] The Privacy and Terms pages name Hardcover as the audiobook source, and Terms
      section 5 has a "Copyright" paragraph: a rights holder emails support@theplot.tv and
      the image comes down while it is looked into (Savannah's yes, 30 Dec 2026). Hardcover's
      docs ask for a takedown route when its images are shown publicly, because its members
      upload them. A cover is removed by deleting `hardcover/<id>.<ext>` from the
      `catalog-covers` bucket and setting that item's `media_items.cover_url` to null; a
      later search would copy it again, so also tell Hardcover.
- [ ] A Twitch developer app exists and its `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` are
      set as function secrets in production. IGDB is reached through them; without both, a
      game search finds nothing.
- [ ] `MEDIA_CATALOG_ENABLED` is `true` on `main` and deployed on web, and the edge
      secret `CATALOG_SEARCH_ENABLED` is set in production.
- [ ] An iPhone build with books, games and the question is live in the App Store. An
      older build cannot ask the question. Once an account's 14 days are over the database
      refuses its saves until it picks or subscribes (20261216100000), so on an older build
      that person is stuck read-only. Ship the build first.
- [ ] The question, the Settings row and a read-only page have been opened on the
      simulator against Staging (see the two free-plan rows in
      `docs/agents/web-mobile-parity.md`).
- [ ] The copy below is rewritten and ready to merge. It is true today and wrong the
      moment the rule is on.

### To switch on books, games and anime (the code is already on `main`, switched off)

Everything for books, games and anime is merged and idle. Each step needs Savannah's yes.

1. Set three function secrets in production: `CATALOG_SEARCH_ENABLED`,
   `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`. Until they exist, `catalog-search`
   refuses every search, whatever the apps ask.
2. Merge the on-switch pull request. It is three things and nothing else:
   `MEDIA_CATALOG_ENABLED = true` in `packages/core/features.js`,
   `pnpm run import-engine` (regenerates
   `supabase/functions/_shared/importEngine.generated.js`, which is what lets the
   import worker accept Goodreads and StoryGraph files), and the first test in
   `packages/core/tests/unit/catalogSwitchedOff.test.js`, which pins the switch as off.
   Web shows books, games and anime as soon as this deploys. iPhone shows them with the next
   App Store build cut after it.
3. Merge the plan wording (pull request #1941). It has no switch of its own: the
   pricing page, About and Terms change for everyone when it merges.
4. Write the `free_type_rule` row ("On the day", below).

### Copy that mentions the 7-day trial, or describes the old free plan

Some of it switches by itself, for a signed-in person, because the apps read
`cardTrial` from the billing status:

- The buttons (`startTrialAction`, `goPremium.trial`) and the upgrade sheet's trial
  title, through `trialEligible()` in `packages/core/billing.js`.
- The fixed trial sentences beside a price: `premium.trialNote` on the web plans page,
  in web Settings › Billing, in iPhone Settings and on the iPhone Tonight lock screen;
  `billing.exploreHint` (`packages/core/copy/settingsView.js`) in web Settings; and the
  three trial lines of `assurances` on the web plans page.

Since 31 Dec 2026 the 14 days also decide when a first subscription is charged
(Savannah). Checkout takes the card and sends Stripe the days still left of the
account's own 14 days as the trial, rounded up to a whole day, so the first charge
lands when they end (`premiumTrialDays` in `supabase/functions/_shared/billingPolicy.ts`).
With none left the charge is immediate, and someone who has subscribed before gets no
free days at all. On screen, an account both reads say is owed the wait
(`firstChargeWaitsUntil` in `packages/core/billing.js`) sees `premium.freeDaysNote`,
`ASSURANCES_FREE_DAYS` and the upgrade sheet's `afterFreeDays` line with the date; a
signed-in account that is charged at once sees `premium.chargedNowNote`. The apps send
`expectTrial` with that promise, and the server refuses the checkout instead of
charging when it disagrees. The Terms still describe the 14 days as needing no payment
method, which stays true for an account that does not subscribe.

A signed-out visitor to the web plans page still sees the trial sentences, because
there is no account to read. That is why the copy still has to be rewritten:

- `packages/core/copy/plansPage.js`: `premium.trialNote`, `assurances`, the
  upgrade-sheet bodies, `checkoutClosed*`, the FAQ answers about upgrading and refunds,
  and `fineprint`. `packages/core/copy/settingsView.js`: `billing.exploreHint`.
  `packages/core/tests/unit/premiumCopy.test.js` asserts the trial wording and changes
  with it.
- Copy in the iPhone app ships inside the build. Rewritten wording reaches people only
  with the next App Store release, so it goes in the build named in the checklist above.
- `apps/web/src/pages/TermsPage.jsx` and `apps/website/terms.html`: the Refunds
  paragraph. Legal pages keep their wording unless the terms themselves change, so
  decide this with care.
- `apps/website/pricing.html`, `apps/website/copy/plans.js`, `apps/website/about.html`,
  `apps/website/copy/about.js`, `apps/website/llms.txt`.
- Wherever the Free plan is described as it is today. It needs the new description:
  14 days of everything, then one thing free.

The one-time "Try Premium free for 7 days" prompt (`premiumTrialPrompt.js`) stops
showing by itself, because it only shows to someone who can still have the trial.

## On the day

1. Merge the copy.
2. Staging first (ordinary work, no approval needed beyond the usual consent for a
   Staging write):
   ```sql
   insert into public.free_type_rule (starts_at) values (now());
   ```
   Sign in to Staging on web. `select public.my_free_plan();` as that user should show a
   `trial_ends_at` 14 days out, and Settings › Billing should no longer say "Start free
   trial".
3. Production, only with Savannah's yes in that conversation:
   ```sql
   insert into public.free_type_rule (starts_at) values (now());
   ```
   The table holds one row at most. A second insert fails, which is the intended guard.
   For up to a day either side, someone who opened checkout before the switch and comes
   back to it finishes on the terms they were shown (Stripe keeps an open checkout page
   for 24 hours). So a few people may still get the 7-day card trial that day. This is
   left alone on purpose: changing a checkout someone already has open is riskier than
   honouring it.
4. Check `pnpm run staging:test -- free-type` still passes (it sets and removes its own
   row inside a rolled-back transaction, so it works with the rule on or off).
5. In PostHog, watch `free_type_chosen` from day 14, and `action_failed` with
   `action: free_type_choose`.

## Switching it off again

```sql
delete from public.free_type_rule;
```

Nobody is asked from then on, and checkout gives the 7-day card trial again. An account
that already picked stays limited to its pick, because the limit follows the pick, not
the rule. Such an account also cannot change its pick while the rule is off. To release
those accounts as well, their rows in `account_free_type` have to be removed, which is a
write to live user data and needs its own yes.

Writing the row again later starts a fresh 14 days for everyone who has not picked, and
only accounts created before the new start count as existing, so a later row would make
accounts created in between meet the question.

## Where it lives

- Rule and clock: `supabase/migrations/20261213100000_free_plan_trial.sql`
  (`free_type_rule`, `my_free_plan()`, `choose_free_type()`).
- No card trial under the rule: `supabase/migrations/20261213120000_no_card_trial_under_free_plan.sql`
  and `supabase/functions/_shared/checkout.ts`.
- What is read-only: `20261206150000_account_free_type.sql` (books and games),
  `20261207100000_screen_read_only.sql` and `20261207110000_screen_read_only_owner.sql`
  (movies and TV).
- The apps: `packages/core/freeType.js`, `packages/core/useFreePlan.js`,
  `packages/core/copy/freePlan.js`.
