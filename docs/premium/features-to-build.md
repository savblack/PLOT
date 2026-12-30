# Plot Premium: features to build (agent handoff)

**Audience:** another agent picking up Premium product work.  
**Last reviewed: 14 December 2026.** Every row in "Current state" was checked against the code on `main` that day. The file path next to a claim is where it was checked.  
**Canonical entitlement copy:** `packages/core/copy/plansPage.js` (never invent a second matrix).  
**Price:** US$3 monthly or US$24 yearly, taxes included. Fixed. Do not reopen it.  
**Research (dated records):** `docs/research/premium-positioning-2026-09-16.md`, `docs/research/premium-preview-merge-notes.md`.

---

## What changed since September

This file was last brought up to date on 28 September 2026. Three later decisions changed what Premium is. Read these before anything below.

1. **The 2 December 2026 pivot cut or hid much of the September Premium plan.** Watch together and Compare were deleted (PR #1859). Insights, the New Releases page, Browse, public profiles, follows, Top 5, custom looks (themes, app icons, pinned shelves, custom artwork), person alerts and season-ready alerts, the community page and the Ko-fi link were hidden behind switches (several are back on since: Insights, custom looks, person alerts, and on 28 Dec 2026 public profiles and follows; Top 5 stays hidden) (`packages/core/features.js`, `docs/ops/pivot-cut-flags.md`; PRs #1885, #1886, #1889, #1890). The TV guide (`GUIDE_ENABLED`) and alert emails (`ALERT_EMAIL_ENABLED`) are off too. None of these is sold as Premium today.
2. **Books, audiobooks and games are now part of Plot, built and switched off.** `MEDIA_CATALOG_ENABLED` is `false` in `packages/core/features.js`. With them, Premium also means tracking everything together: "one type is free, combining types is Premium" (`packages/core/freeType.js`). Savannah reports that IGDB agreed to commercial use in writing on 13 December 2026. Hardcover's written OK is still outstanding. Both are a checklist item in `docs/ops/free-plan-switch-on.md`, and the IGDB agreement is not yet recorded anywhere else in this repo.
3. **A new free-plan rule is built and switched off** (decided 13 December 2026): 14 days of everything, then go Premium or keep one thing free (Movies and TV, Books and audiobooks, Games, or Anime and manga). The rest becomes read-only and nothing is removed. The pick can change once every 30 days. While the rule is off, checkout still gives the 7-day card trial. The moment the `free_type_rule` row exists, the 7-day card trial stops. See section 2 and `docs/ops/free-plan-switch-on.md`.

Also since September: Just Decide is now called **Decide** and Free gets one pick a day; smart lists are built; the titles behind each History stat are built and have been free for every account since 18 December 2026; Plex and Trakt are a free one-off import, not a Premium benefit; push alerts are Free and their code exists; web checkout is wired to Stripe, and public checkout is open in production (section 1). Positioning: Plot is a movie and TV companion, not a journal (`AGENTS.md`).

---

## 0. Read this first

1. **Open question for Savannah: the Plex + Trakt ship gate.** The September version of this file said "Do not open Checkout until Plex + Trakt sync works for a real Premium user" and called it Savannah's hard ship gate (Linear PLO-492). Nothing else in this repo mentions that gate, records it being lifted, or records the real-account test it asked for. What the repo does show is that the benefit behind it is no longer sold: Plex and Trakt are a one-off history import that Free accounts can use (comments in `apps/web/src/launchFeatures.js` and `apps/mobile/lib/launchFeatures.ts`), and automatic imports were cut from the upgrade sheet on 2 December 2026 (comment above `upgradeSheet.reasons` in `packages/core/copy/plansPage.js`). Public checkout is open in production today (section 1), so checkout did open without the repo recording that test. Do not treat the gate as satisfied or as lifted until Savannah says which.
2. **Entitlement authority is the database**, not the client. `public.is_premium()` plus edge-function `premium_required` and RLS. Client helpers in `packages/core/premium.js` are UX pre-checks only.
3. **Never claim playback or synced watching in Plot.**
4. **Never promise personally tailored recommendations.** Free has "More like this" on a title page. The Free plan copy says so (`freeFeatures`, id `discovery`, in `packages/core/copy/plansPage.js`).
5. **There is no in-app purchase, and there will not be one** (PLO-526, decided). Premium is bought on the web. The iPhone app's Upgrade opens web checkout in the browser, on the US App Store storefront only (`apps/mobile/lib/launchFeatures.ts`, `packages/core/purchaseLinkOut.js`). See `docs/launch/app-review-notes.md`.
6. **Ko-fi tips are not Premium.** `is_supporter` is recognition only. Do not wire tips into `is_premium()`. The in-app Ko-fi link was deleted on 21 Dec 2026, and `kofi-webhook` still runs (`docs/ops/pivot-cut-flags.md`).
7. **Price is fixed: US$3 monthly or US$24 yearly, taxes included.** The trial depends on the free-plan rule. See section 2.
8. **Mobile is iPhone only.** There is no Android build. Do not list Android as untested or pending.
9. **Do not switch on the free-plan rule or the media catalog without Savannah's yes.** Both follow `docs/ops/free-plan-switch-on.md`.

---

## 1. Current state (checked 14 December 2026)

| Area | State | Checked in |
| --- | --- | --- |
| `/plans` page | Live on web (`PRICING_PAGE_LAUNCHED = true`). The iPhone app has no plans screen (`SHOW_PRICING_PAGE = false`); it shows the upgrade sheet and Settings. | `apps/web/src/launchFeatures.js`, `apps/mobile/lib/launchFeatures.ts` |
| Upgrade journey | Every Premium gate opens the one shared upgrade sheet. A reason with no copy opens no sheet, which is how cut features stay unsold. | `packages/core/upgradeSheet.js`, `upgradeSheet.reasons` in `packages/core/copy/plansPage.js` |
| Stripe plumbing | `stripe-billing`, `stripe-webhook`, `billing-availability`, `billing_customers`, `is_premium()` and the portal path exist. | `supabase/functions/` |
| Checkout, code | Wired on web and iPhone. Web's `startCheckout` asks `stripe-billing` for a Checkout URL when `billing-availability` says checkout is open, and shows a waitlist when it is closed. The iPhone app opens the same checkout in the browser. | `apps/web/src/hooks/usePremium.js`, `packages/core/premiumCheckout.js`, `apps/mobile/lib/usePremiumCheckout.ts` |
| Checkout, server switch | Open only when the `STRIPE_CHECKOUT_ENABLED` secret is exactly `true`, or the caller is on `STRIPE_CHECKOUT_PILOT_USER_IDS`. **Public checkout is open in production.** Evidence: the public production endpoint `billing-availability` answered `{"checkoutAvailable":true}` (HTTP 200) to a request with no account at 23:06 Sydney time on 14 December 2026. For a signed-out caller that answer is true only when `STRIPE_CHECKOUT_ENABLED` is exactly `true`; the pilot list can only make it true for a signed-in account on the list (`mayStartCheckout` and `isCheckoutPilot`). The body of `docs/billing/stripe-launch.md` still says closed and is out of date on that point. Whether a real purchase has ever completed is not recorded (section 10). | `supabase/functions/billing-availability/index.ts`, `supabase/functions/_shared/billingPolicy.ts` |
| Trial at checkout | 7-day card trial for new subscribers today (`PREMIUM_TRIAL_DAYS = 7`). No card trial once a row exists in `free_type_rule`. | `supabase/functions/_shared/billingPolicy.ts`, `supabase/functions/_shared/checkout.ts` |
| Free-plan rule (14 days, then keep one) | **Built, switched off.** No `free_type_rule` row is written by any migration, and the apps only read the rule while `MEDIA_CATALOG_ENABLED` is on. | `packages/core/freeType.js`, `packages/core/useFreePlan.js`, `docs/ops/free-plan-switch-on.md` |
| Books, audiobooks and games | **Built, switched off.** `MEDIA_CATALOG_ENABLED = false`. Search also needs the `CATALOG_SEARCH_ENABLED` function secret. Draft PR #1940 switches them on for a Staging preview and is not merged. | `packages/core/features.js`, `supabase/functions/catalog-search/index.ts` |
| Free list cap | Free: 5 custom lists (`FREE_CUSTOM_LIST_CAP = 5`). Premium: unlimited. Enforced in the database. | `packages/core/premium.js` |
| Decide (was Just Decide, the tonight picker) | Live, web `/tonight` and iPhone. Menu label "Decide". Free gets one pick a day; Premium is unlimited. See 5.2. | `packages/core/navigation.js`, `freePickAvailable` in `packages/core/tonightPicker.js` |
| Smart lists | Built, Premium. Only Premium can write rules. | `packages/core/smartLists.js`, `supabase/migrations/20261001130000_smart_lists.sql` |
| Viewing stats | Built, free for every account since 18 December 2026: a stat tile on History opens the titles behind it. The separate Insights page is hidden (`INSIGHTS_ENABLED = false`) and has no Premium gate either. | `packages/core/historyDrilldown.js`, `packages/core/features.js` |
| Live calendar feed | Built, Premium. Free gets a one-time `.ics`. | `supabase/functions/calendar-feed/`, `upgradeSheet.reasons.calendarFeed` in `plansPage.js` |
| Plex / Trakt | A one-off history import that Free accounts can use, always shown in Settings (the unused `SHOW_MEDIA_SYNC_INTEGRATIONS` switch was removed on 2026-12-23). `media-sync` (Plex) still answers `premium_required` for an ongoing sync action; Trakt's manual sync has been free since 24 December 2026, like Simkl's Sync now. Not sold as a Premium benefit. **Simkl is the exception since 26 December 2026 (Savannah):** its automatic sync is Premium (`auto-sync` in `supabase/functions/simkl-sync`, run when Plot opens by `useSimklAutoSync` in `packages/core/simklSync.js`), sold only in the Simkl source in Settings, and Plot no longer sends history to Simkl. | `apps/web/src/components/SettingsSources.jsx`, `supabase/functions/media-sync/index.ts`, `supabase/functions/trakt-sync/index.ts` |
| Watch together and Compare | **Deleted** (PR #1859). Tables are kept. The design doc is in git history. | `docs/ops/pivot-cut-flags.md` |
| Shared (collaborative) lists | Kept and on by default: members view and edit lists they were invited to. Adding new people is paused. | `apps/web/src/launchFeatures.js`, `docs/ops/pivot-cut-flags.md` |
| Following people, person alerts, season-ready alerts | Following actors and directors and their alerts are **back on** since 23 Dec 2026 (`PERSON_ALERTS_ENABLED = true`), Premium, worked out on the device: `docs/ops/pivot-cut-flags.md`. Following accounts and Your people are **back on** since 28 Dec 2026 (`FOLLOWS_ENABLED = true`, Savannah). Season-ready alerts stay hidden (`SEASON_READY_ALERTS_ENABLED` is `false`). The Your people job (`premium-alerts-people`) is restarted by migration `20261228130100`; the season-ready job stays paused. | `packages/core/features.js`, `packages/core/usePersonAlerts.js`, `supabase/migrations/20261204140000_pause_hidden_feature_jobs.sql` |
| Customize (themes, app icons, pinned shelves, custom artwork) | **Live** (`CUSTOM_LOOKS_ENABLED = true` since 21 Dec 2026; web on deploy, iPhone with the next App Store build). Light, Dark, System and the free Customize Home are free for everyone. | `packages/core/features.js`, `docs/ops/pivot-cut-flags.md` |
| Alert emails (Premium) | **Deleted from the apps on 21 Dec 2026** (the switch and the Settings row are gone). Only the paused server job and its edge functions remain, and they never sent anything. | `docs/ops/pivot-cut-flags.md` |
| Free alerts (new episodes, movie releases, streaming arrivals, episode drops, push) | Left running on purpose. | "Left running on purpose" in `docs/ops/pivot-cut-flags.md` |
| Public profiles, Top 5 | Public profiles are **back on** since 28 Dec 2026 (`PUBLIC_PROFILES_ENABLED`, Savannah). Free. Top 5 stays hidden (`TOP_FIVE_ENABLED = false`) while the concept is rethought. Another person's History does not load on their profile until a migration reopens it: "Back on 28 Dec 2026" in `docs/ops/pivot-cut-flags.md`. | `packages/core/features.js`, `docs/ops/pivot-cut-flags.md` |
| Browse, community page, Ko-fi link | **Hidden.** The New Releases page became the New chip on For You (24 Dec 2026). | `packages/core/features.js` |

---

## 2. Price and trial

**Price (decided, fixed):** US$3 monthly or US$24 yearly, taxes included. USD is primary; Stripe Adaptive Pricing shows local currency at checkout (header comment in `packages/core/copy/plansPage.js`; `docs/billing/stripe-launch.md`). Earlier A$5/A$40 and US$25/year figures are superseded. Nothing in the app fetches prices from Stripe.

**Trial: two states.** Describe both; do not present either as the only truth.

| | Today (rule off) | After switch-on (a row in `free_type_rule`) |
| --- | --- | --- |
| Trial | 7-day card trial at checkout for a new subscriber. First charge 7 days after start; cancel in the trial and pay $0. | No card trial. Every account gets 14 days of everything instead; an existing account gets a fresh 14 days from switch-on. |
| After the trial | Free plan as it is today (section 3). | Go Premium, or pick one thing to keep free: Movies and TV, Books and audiobooks, or Games. The rest is read-only. Nothing is removed. The pick can change once every 30 days. |
| Where it is decided | `PREMIUM_TRIAL_DAYS` in `supabase/functions/_shared/billingPolicy.ts`; `trialEligible()` in `packages/core/billing.js` | `supabase/functions/_shared/checkout.ts` (reads `free_type_rule`); `cardTrial` in migration `20261213120000_no_card_trial_under_free_plan.sql`; `my_free_plan()` and `choose_free_type()` in `20261213100000_free_plan_trial.sql` |
| What is read-only | Nothing | Books and games: `20261206150000_account_free_type.sql`. Movies and TV: `20261207100000_screen_read_only.sql`, `20261207110000_screen_read_only_owner.sql` |

The switch-on day is the day books and games go live, not before, because the 14-day clock starts at switch-on. The checklist, the copy that must change that day and how to switch it off again are all in `docs/ops/free-plan-switch-on.md`. Do not duplicate them here.

**Copy.** `packages/core/copy/plansPage.js` on `main` carries the 7-day trial wording, which is correct while the rule is off. The rewritten plan wording for switch-on day is in draft PR #1941 (branch `agent/2026-12-13-free-plan-copy`), deliberately unmerged. It is pending, not current. The question and read-only wording already on `main` is `packages/core/copy/freePlan.js`.

Never put Stripe secret keys or price IDs in browser vars or tracked files.

---

## 3. Free vs Premium

Source of truth: `packages/core/copy/plansPage.js`. This section summarizes it as of 14 December 2026. If they disagree, the code wins and this file is stale.

### Free today (`freeFeatures`, `comparison`)

- Movie and TV tracking, watch history, episode progress
- Watchlist, ratings, reviews, private watchlist notes
- Up to five custom lists
- Discovery, search, where to watch, More like this (not tailored recommendations)
- Viewing stats, including the titles behind each stat on History
- Decide: one pick a day
- In-app release calendar and a one-time calendar snapshot
- New episode notifications and streaming alerts for the watchlist, in the app
- Manual imports (including Plex and Trakt history) and data exports

### Premium today (`premiumFeatures`, `premiumCard`)

1. **Decide**, unlimited
2. **Unlimited custom lists**
3. **Smart lists**
4. **Live calendar subscription**

### Premium after switch-on (built, off)

All of the above, plus tracking everything together: movies and TV, books and audiobooks, games, and anime and manga, with no read-only part (`packages/core/freeType.js`, `packages/core/copy/freePlan.js`). A free account keeps one of the four.

### Hidden since 2 December 2026, not sold

Watch together and Compare (deleted), person and season-ready alerts, themes and other custom looks, alert emails, automatic Plex or Trakt sync. The comment above `upgradeSheet.reasons` in `plansPage.js` lists what was cut from the upgrade sheet. Do not put any of these back into plan copy unless Savannah turns the feature back on.

### Never claimed

- Playback or synced watching inside Plot
- Personally tailored recommendations
- Leaving-my-service-soon alerts. The September note stands: TMDB watch-provider data carries no usable end dates, so a title leaving a service cannot be detected reliably.

---

## 4. Build order

The September build order (Phase A first paid, Phase B product features, Phase C free alerts) is obsolete. Most of Phase B was built and then cut or hidden on 2 December 2026, and Phase C shipped. What is actually next:

1. **Books and games go live, and the free-plan rule with them.** One checklist: `docs/ops/free-plan-switch-on.md`. Draft PRs #1940 (Staging preview) and #1941 (plan wording) are parked for that day.
2. **Checkout.** Public checkout is open in production (section 1). Whether a real purchase has ever completed, and whether the Plex + Trakt gate was lifted, are open questions for Savannah (section 10). The live-mode checklist is `docs/billing/stripe-launch.md`; the first real purchase is `docs/billing/pilot-purchase-checklist.md`.
3. **Bringing a hidden feature back** is one switch in `packages/core/features.js`, plus the by-hand steps `docs/ops/pivot-cut-flags.md` lists for the paused jobs. That is Savannah's call, feature by feature.

---

## 5. Feature briefs

Briefs for features that are live are kept. Briefs for features that were cut or hidden are reduced to a pointer, because the long September text described them as live.

### 5.1 Plex + Trakt: a free one-off import, not a Premium promise

Settings always shows the Plex and Trakt rows on web and iPhone (`apps/web/src/components/SettingsSources.jsx`, `apps/mobile/components/SettingsSources.tsx`). They are a one-off history import and Free accounts can use them. `supabase/functions/media-sync` still answers `premium_required` for an ongoing Plex sync action. `supabase/functions/trakt-sync` has no Premium check: Savannah made Trakt's manual sync free on 24 December 2026, the same as Simkl's Sync now (automatic daily imports stay Premium). Public copy must not sell automatic or two-way sync. A real Plex PIN approval and a real Trakt OAuth round trip by a human account are not recorded anywhere in this repo. See the open question in section 0, item 1.

### 5.2 Decide (was Just Decide, the tonight picker): live

**Shipped:** PR #1029, merged 2026-09-25; follow-up PR #1045, merged 2026-09-26. Web `/tonight`, iPhone `/(app)/tonight`. Menu label "Decide" (`packages/core/navigation.js`). Internal id and route stay `tonight`.

**Free and Premium (current):** Free gets one pick a day (`freePickKey`, `freePickAvailable` in `packages/core/tonightPicker.js`; the comparison row in `plansPage.js` says "One pick a day" against "Unlimited"). Once the day's pick is used, the upgrade sheet opens with the `justDecide` reason. The September description of a fully locked Pick for Free viewers is superseded.

**How it works** (written September to early December 2026; not rechecked line by line on 14 December):
- Four questions, one at a time: movie or show → length (movie runtime, or TV format + episode length) → what kind (genres with a mood word; 9 tiles on desktop, 10 on phone, alphabetical, "Show all") → how new, how good (era, TMDB score). Choosing never auto-advances; the viewer presses Next.
- A folding **Filters** panel under each question (both layouts): only my services, only my watchlist, hide kids and family (on by default), original language.
- A sentence builds as they answer ("Find me a movie under 2 hours, that's funny or tense, on my services.").
- **Pick** draws up to five (hero Top pick + cards); **Surprise me** draws one. Pool is watchlist + TMDB discover, excluding titles already watched. Copy never promises a count, since tight answers can return fewer.
- **Loading ("Finding…"):** while picks load, the sentence reads "Finding a movie…" in the Top pick's spot, each answered phrase highlighted in turn. When picks land, the sentence dissolves (blur + fade) into the Top pick in place, the heading and Save simply appear, and cards dissolve in 250ms apart. Only straight after Pick / Surprise me / Regenerate; saved searches and restored pages skip it. Mobile fades without blur. Reduced motion shows the final state.
- **Results:** heading follows local time ("Tonight, sorted" 3:30pm to midnight, "Your shortlist" otherwise), sized like Home and Calendar section headings (24px desktop, 20px phone), no subline. Edit / Regenerate. Top pick 280px on desktop (210px phone), image anchored near the top, with the Home hero's bottom-up gradient scrim.
- **Favorite and watchlist on every pick**, the same buttons as Home: the hero's corner buttons on the Top pick, the Top 20 row buttons on the right of each card. Hover reveals them on desktop; touch always shows them. Tiles are not buttons; the title is, stretched over the tile (`.tonight-tile-open`), so the action buttons can sit inside.
- **Keeps your search:** answers, step and picks are stored for 2 hours after the last change (`PICKER_SESSION_TTL_MS`), so leaving and coming back (or reloading) finds the page as it was. Mid-spin or with the pop-up open, it comes back to the questions. Regenerate after returning skips picks already shown.
- **Saved searches:** a Save / Saved toggle (pin icon; the bookmark means watchlist) beside the results heading. Listed under Questions on desktop (two rows, then "Show all") and under the questions on phone and in the app: the sentence without "Find me", pick count and date. Tap to reopen those exact picks, × to remove. Up to 10, newest first, deduped by picks, Premium only.
- Both are **device-only** (web localStorage, mobile AsyncStorage) through the hook's `storage` adapter; keys and formats live in `@plot/core` (`pickerSessionKey`/`serialiseSession`/`parseSession`, `savedSearchesKey`/`addSavedSearch`/`parseSavedSearches`). Syncing saved searches to the account would need a table (confirm with Savannah before any migration).
- Desktop fits a 13" laptop window (about 1440×780) without scrolling: results end about 690px, side column about 755px with two saved searches.
- Desktop: 264px side column (Your request with "Or [Surprise me]", Questions list) beside the question; Pick sits where Next goes on the last question. Phone: sticky bar with the sentence, Surprise me and Pick.
- Page subline "Less deciding. More watching." (desktop only).
- No TMDB calls for picks until Pick is pressed; the genre catalog loads up front (one cached call) because Free viewers answer the questions too.

**Safety already handled (from Greptile review):** results, watched history and the pool are keyed to the viewer; stale overlapping draws are dropped; picks hide the moment Premium ends; a saved watchlist-only request waits for the watchlist to load; failed TMDB requests show an error, not "nothing fits"; watch history is paged.

**Key files:** `packages/core/tonightPicker.js` (all logic, hook `useTonightPicker`), `packages/core/copy/tonightPicker.js` (copy, genre moods), `apps/web/src/components/TonightView.jsx` + `.css`, `apps/mobile/app/(app)/tonight.tsx`, (its page story, `TonightView.stories.jsx`, was removed on 2026-12-04: full screens now live in Figma, not Storybook). Design canvas: https://claude.ai/artifact/EGHxCibeReUW63RoNvesCZ (gate mockups show older copy; the loading-animation rows include the chosen "K · Finding…").

### 5.3 Watch together and Compare: deleted

Removed from Plot on 2 December 2026 (PR #1848 hid them, PR #1859 deleted them, PR #1889 closed sessions left live). Tables are kept. Current state: `docs/ops/pivot-cut-flags.md`.

### 5.4 Shared (collaborative) lists: kept, adding people paused

Members still view and edit lists they were invited to (`SHOW_SHARED_LISTS`, on by default, in `apps/web/src/launchFeatures.js` and `apps/mobile/lib/launchFeatures.ts`). Adding new people is paused with a quiet note in its place. Details: `docs/ops/pivot-cut-flags.md`, `packages/core/sharedLists.js`.

### 5.5 Unlimited custom lists: Premium, built

Free stays at 5 (`FREE_CUSTOM_LIST_CAP` in `packages/core/premium.js`); the database enforces it with `can_create_custom_list()`. Hitting the cap opens the upgrade sheet with the `lists` reason (`plansPage.js`).

### 5.6 Smart lists: Premium, built

Saved filter rules that fill the list each time it opens. Only Premium can write rules, a smart list stays private and never holds items (`packages/core/smartLists.js`, `supabase/migrations/20261001130000_smart_lists.sql`). A Free viewer who builds rules gets the `smartLists` upgrade reason and the rules are kept (`plansPage.js`). The `smart-list-digest` function was left running in the pivot (`docs/ops/pivot-cut-flags.md`).

### 5.7 Viewing stats: Free, built

Savannah decided on 18 December 2026 that viewing stats are free. A stat tile on History opens the list of titles behind the number for every account (`packages/core/historyDrilldown.js`), and the `stats` upgrade reason is gone. The separate Insights page (PR #1810) is hidden (`INSIGHTS_ENABLED = false`); its Premium locks were removed too, so it is free whenever it comes back.

### 5.8 Live calendar subscription: Premium, built

An auto-updating calendar URL; the one-time `.ics` snapshot stays Free (`supabase/functions/calendar-feed/`; `upgradeSheet.reasons.calendarFeed` in `plansPage.js`). As written in September: a non-Premium token gets a valid empty calendar, and `export-user-data` omits `calendar_token`.

### 5.9 Actor and director alerts: Premium, back on

Built on web in September (PLO-521), hidden on 4 December 2026, back on 23 December 2026 behind `PERSON_ALERTS_ENABLED`. The daily `premium-alerts-people` job stays paused: each Premium account now checks its own follows on the device once a day when the app opens (`packages/core/usePersonAlerts.js`, rules in `packages/core/personAlerts.js`; `docs/ops/pivot-cut-flags.md`). The upgrade sheet reason `alerts` has copy again.

### 5.10 Whole-season-ready alerts: hidden

Built in September (PLO-521), hidden with `SEASON_READY_ALERTS_ENABLED` (split from `PERSON_ALERTS_ENABLED` on 23 Dec 2026); the `premium-alerts-seasons` job is paused (`docs/ops/pivot-cut-flags.md`). The verification rule is kept here because it is the part worth not losing. When it ran, the daily job alerted on a show's latest season only when all of these held:

1. TMDB says the season is finished: its last episode is marked `finale`, or the show is Ended/Canceled, or the next episode is in a later season. A mid-season break or an unannounced finale is not finished.
2. Every episode TMDB lists for the season has an air date before today, and the list is complete (episodes 1 to `episode_count`, no gaps). The finale aired within the last 180 days.
3. TMDB's **season-level** watch providers (JustWatch data) list the season under subscription, free or ad-supported for one of the person's selected services, in their region. Rent and buy do not count.

Air dates alone never qualify: rule 3 is required. **Known limit:** TMDB has no per-episode provider data, so rule 3 is season-level availability after the whole season has aired, not an episode-by-episode check. A service that carries only part of a finished season would still pass. Closing that needs JustWatch partner season offers with an episode count, which this repo does not call yet.

### 5.10a Streaming alerts for your watchlist: Free in the app (live); push Free; email Premium, hidden

**Intent:** Everyone with a film on their watchlist is told, in the app, when it gains a **subscription** offer on one of their own services (`profiles.streaming_providers`), or becomes **free or free-with-ads on any service**, in their region (`profiles.region`). The watchlist is the opt-in. A person can mute one film or turn the whole thing off in Settings. The plans page lists it as Free, "In the app" (`comparison` in `plansPage.js`). Leaving-soon stays out of scope.

**Push: Free.** Decided 2026-10-16 (`supabase/migrations/20261016140000_push_alerts_free.sql`). The September line "push is not built" is out of date: the token and preference tables, the sender and the iPhone registration exist (`supabase/migrations/20261012120000_push_alerts.sql`, `supabase/functions/send-push`, `supabase/functions/push-receipts`, `apps/mobile/lib/pushNotifications.ts`, `packages/core/usePushAlerts.js`), and `send-push` was left running in the pivot (`docs/ops/pivot-cut-flags.md`). This review did not confirm a push arriving on a phone.

**Email: Premium, deleted from the apps on 21 Dec 2026.** The "Also email me" row, its upgrade sheet and the unsubscribe page are gone. The `alert-email-delivery` job was paused on 4 December 2026 and never sent anything (`docs/ops/pivot-cut-flags.md`). On 22 December 2026 the job, `run_alert_email_delivery()`, `alert_email_recipients()` and the `alert-email-delivery` and `alert-email-unsubscribe` edge functions were removed (`20261222100200_remove_alert_email_job.sql`); the `notification_deliveries` table and the `streaming_email` column are still in the database. The plans page does not list it. How it worked, for the record (migration `20261006090000_alert_email_delivery.sql`):

- `notification_preferences.streaming_email` (default false). Turning it **on** needs Premium: a trigger raises the same 42501 an RLS denial does, so the client opens the upgrade sheet. Turning it off always works. A lapsed member keeps their choice and gets nothing, because delivery checks Premium on every run.
- `alert-email-delivery` runs daily at 22:45 UTC (after detection at 22:15) and sends **one email per person per run** covering everything new (up to 10 films; the rest wait for the next run). The in-app notification is the source of truth. `notification_deliveries (notification_id, channel, status, attempts, ...)` is the ledger: an alert is claimed by a primary-key insert **before** it is sent, so a re-run, two runs at once or a crash cannot send it twice. A failed send is retried up to 3 times; a claim abandoned for 15 minutes is retaken; a 2xx from the provider is "sent" even if its body is unreadable (a duplicate is worse than a missing reference). Only alerts from the last 7 days are considered. The run is capped, stops sending at about 100s, writes an `alert_job_runs` row, and is reported not ok if most sends fail.
- Who is emailed is decided at send time: preference on, in-app switch still on, Premium current, and a **confirmed address read from `auth.users`** (never a copy).
- Delivery is off unless the `ALERT_EMAIL_DELIVER` function secret is `true`. With it off the job plans and reports what it would send and claims and sends nothing. Needs `RESEND_API_KEY` and `ALERT_EMAIL_UNSUBSCRIBE_SECRET` (16+ characters; rotating it invalidates every unsubscribe link already sent).
- Every email carries a one-click unsubscribe (`List-Unsubscribe` and `List-Unsubscribe-Post`), the registered address (SUSUMU HOUSE, Level 1, 63-73 Ann Street, Surry Hills, NSW 2010), why they got it, a link to Settings, and the TMDB attribution.

Consent model for email, if it is ever switched on: opt-in only, chosen in Settings by a Premium member, default off, separate from the weekly digest (`profiles.marketing_emails`). Withdrawing is one click from any email or in Settings, whatever the plan. Every email names Plot and carries the registered office address.

**Why it needs its own state.** TMDB `watch/providers` (JustWatch data) is a snapshot with no history, lags, and flaps. The daily job (`streaming-arrival-alerts`, 22:15 UTC) keeps a snapshot per film and region (`title_availability`) and only believes a change once it has held:

1. **Baseline never alerts.** The first snapshot of a film and region records what is there and tells nobody, so switching this on for existing watchlists does not flood anyone. A provider already showing when a film was added to the watchlist does not count either (`first_seen_at` before the watchlist row's `created_at`).
2. **Two-snapshot confirmation.** A new provider is *pending* until a later snapshot, at least 20 hours on, still shows it.
3. **Ledger.** A confirmed provider is inserted once into `availability_events` (unique per film, region, provider and bucket) before anything else. A provider that drops out and returns finds its row and tells nobody. A confirmed provider is only dropped after two consecutive absences.
4. **Bad data changes nothing.** A failed or non-providers response leaves the film alone. A film that had providers and now shows none anywhere is "suspect": left as it was, retried first tomorrow.
5. **Circuit breaker.** Over 50% failed TMDB calls, or over 10% of films (25 or more checked) showing new providers or a wipe-out, and the run writes nothing and reports `ok:false`. After a `dry_run` shows the change is real, re-run with `{"force_breaker": true}`. A failure-rate trip is never forced.
6. **Heals itself.** Who is told is derived from the last 7 days of the ledger, not from "what changed this run", so a failed write is retried on the next run. One notification per person, film, region and kind (`streaming_arrival:movie:<id>:<region>:<streaming|free>`).
7. **Bounded.** 6 concurrent calls, retry with backoff on 429/5xx (`tmdbRetry.ts`), stops fetching at about 100s and carries the rest to the next run, stalest films first. Each run is a row in `alert_job_runs`.

Rules are pure and unit-tested: `supabase/functions/_shared/availabilityAlerts.js`, `apps/web/tests/unit/availabilityAlerts.test.js`.

**Scale.** One TMDB call per *distinct* watchlist film across everyone, capped at 3000 a run. Past the cap a film's check slips beyond a day (stalest first), so alerts arrive later, never wrongly. If the distinct-film count nears the cap, shard the run by `tmdb_id` across several cron slots.

**Delivery switch.** The job only writes notifications when the `STREAMING_ARRIVAL_DELIVER` function secret is `true`. With it off (the default) the job still runs for real: snapshots and the ledger fill up, so precision can be judged on real data before anyone is told anything. `dry_run` is different: it writes nothing, state included, so it cannot validate anything over time.

**Known limits.** A film's first snapshot happens on the first run after it is added, so a provider that arrives in that window is absorbed into the baseline and not announced. Provider variants (Amazon Channels, "with Ads" tiers) are not collapsed. The card, the Settings controls and the Manage alerts link are on both web and mobile (`apps/mobile/components/StreamingAlertsCard.tsx`, `StreamingAlertsSettings` in `apps/mobile/app/(app)/settings.tsx`), sharing `useStreamingAlerts.js` and `STREAMING_ALERTS`.

**Live.** Delivery was switched on in production on 2026-10-05 by setting the `STREAMING_ARRIVAL_DELIVER` secret (it was already on in Staging). The first run after that records baselines and tells nobody, so the earliest real alert is the night after, and only for a provider that appeared and then held. It was switched on without the planned two-week observation period, so watch it: read `alert_job_runs` (look for `ok:false` and `breaker`), `availability_events`, and the notifications that land, and check flatrate coverage in AU and US. To pause it without a deploy, unset the secret (`supabase secrets unset STREAMING_ARRIVAL_DELIVER --project-ref mkegtssedjyqldysvzga`): the job keeps collecting data and stops writing notifications. Rows already written stay.

### 5.11 Customize your Plot: hidden

Themes, app icons, pinned shelves and custom artwork are Premium and live since 21 Dec 2026 behind `CUSTOM_LOOKS_ENABLED` (`packages/core/features.js`). Saved choices that were kept while it was off come back with it (`docs/ops/pivot-cut-flags.md`, "Saved choices"). Light, Dark, System and the free Customize Home stay.

### 5.12 Checkout and billing

The September "restore path" is done in code: web `startCheckout` is real (`apps/web/src/hooks/usePremium.js`), the server gate is `publicCheckoutOpen` (`supabase/functions/_shared/billingPolicy.ts`), and closed checkout shows a waitlist (`apps/web/tests/smoke/premium-preview.spec.js`). Public checkout is open in production (section 1). No completed real purchase is recorded: the boxes in `docs/billing/pilot-purchase-checklist.md` are unticked.

**Entitlement notes:**
- `is_premium()` is self-expiring off `billing_customers.subscription_status` and `current_period_end`.
- A trigger forbids writing `profiles.is_premium` directly except by billing.
- Under the free-plan rule, the database is also the authority for what a free account may write: `can_track_type()` for books, audiobooks and games, and a trigger answering `screen_read_only` for movies and TV (`packages/core/freeType.js`).

---

## 6. Platform and ops checklist

- [ ] Books, games and the free-plan rule: `docs/ops/free-plan-switch-on.md`, with Savannah's yes for production.
- [ ] Live Stripe checklist: `docs/billing/stripe-launch.md`.
- [ ] `pnpm run edge:check` for function changes; `pnpm run staging:test -- premium-flag` when touching entitlement SQL; `pnpm run staging:test -- free-type` when touching the free-plan rule.
- [ ] Analytics: do not invent duplicate events. Read `docs/analytics/README.md` and `packages/core/analyticsEvents.js`.
- [ ] A permission change, a billing change or a migration gets a second agent's read before the pull request opens (`AGENTS.md`).

---

## 7. Key files

| Path | Role |
| --- | --- |
| `packages/core/copy/plansPage.js` | Canonical Free/Premium matrix, price and trial copy |
| `packages/core/copy/freePlan.js` | The question and read-only wording under the free-plan rule |
| `packages/core/features.js` | Product switches: the pivot cut list, `MEDIA_CATALOG_ENABLED` |
| `packages/core/freeType.js`, `packages/core/useFreePlan.js` | The free-plan rule in the apps |
| `packages/core/billing.js` | `trialEligible()`, entitlement read |
| `packages/core/premium.js` | `FREE_CUSTOM_LIST_CAP`, list-cap helpers |
| `packages/core/upgradeSheet.js` | Which upgrade reasons can open the sheet |
| `packages/core/premiumCheckout.js` | Shared checkout request, web and iPhone |
| `apps/web/src/hooks/usePremium.js` | Web checkout, portal |
| `apps/web/src/launchFeatures.js`, `apps/mobile/lib/launchFeatures.ts` | Launch flags: pricing page, Plex/Trakt rows, shared lists, browser checkout |
| `apps/web/src/pages/PlansPage.jsx` | Plans UI |
| `supabase/functions/stripe-billing/`, `supabase/functions/_shared/checkout.ts`, `supabase/functions/_shared/billingPolicy.ts` | Checkout, trial, server gate |
| `supabase/functions/stripe-webhook/` | Entitlement mirror |
| `docs/ops/free-plan-switch-on.md` | Switch-on day checklist |
| `docs/ops/pivot-cut-flags.md` | What the pivot hid and how each piece comes back |
| `docs/billing/stripe-launch.md` | Live Stripe checklist |

---

## 8. What not to do

- Do not present the 7-day card trial as the settled future, or the 14 days as live today. Say which state you mean.
- Do not copy the wording from draft PR #1941 into current docs or copy before switch-on day.
- Do not sell a hidden feature. Check `packages/core/features.js` first.
- Do not put release notifications behind Premium.
- Do not market leaving-soon alerts.
- Do not build in-app purchase.
- Do not treat Ko-fi as entitlement.
- Do not hardcode TMDB IDs in fixtures or demos.
- Do not put Premium logic only in `apps/web` if the iPhone app should share it: put it in `@plot/core`.
- Do not invent a second feature matrix outside `plansPage.js`.
- Do not bring back the "journal" framing.

---

## 9. Suggested first steps for a pickup agent

1. Read `docs/ops/free-plan-switch-on.md` and check the state of draft PRs #1940 and #1941.
2. Get answers to the open questions in section 10 before touching checkout.
3. Otherwise, take the task you were given. There is no standing Premium build queue: the September one was overtaken by the pivot.

---

## 10. Open questions for Savannah (do not guess)

1. ~~Is public checkout open in production today?~~ **Answered 14 December 2026: yes.** See the "Checkout, server switch" row in section 1 for the evidence.
2. **Was the Plex + Trakt gate lifted?** See section 0, item 1. Checkout is open. Was "do not open Checkout until Plex + Trakt sync works for a real Premium user" lifted when automatic sync stopped being a Premium benefit, was the real-account test run, or is it still owed?
3. **Has a real purchase ever completed?** The boxes in `docs/billing/pilot-purchase-checklist.md` are unticked and no result is recorded, for the pilot or for any purchase since.
4. **Which hidden features, if any, are meant to come back as Premium** (person alerts, themes, alert emails), and which are gone for good? The answer decides whether their briefs stay in this file.
5. **Hardcover** is settled on its published API rules (Savannah, 30 Dec 2026; `AGENTS.md`, "Settled external approvals"). The IGDB agreement of 13 December 2026 is not yet recorded in the repo outside this file. Where should that record live?
