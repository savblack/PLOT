# Web app test pass, 22 December 2026

An agent used the web app in a real browser as a brand-new person, from sign-up to paying, cancelling and deleting the account. This is the record of what it saw.

**In one paragraph:** the everyday parts work (sign-up, saving, rating, episodes, undo, the 14-day rule, the limit on described searches, paying with a test card, the billing portal, cancelling). Paying switched Premium on about 7 seconds after pressing Pay. Twenty problems were found. Five small ones are fixed in the same pull request as this note, and a sixth was fixed on `main` by #2090 while the pass was running. The most serious one fixed: **downloading your data failed for every account.** The most serious ones still open: For You sells four Premium controls that do not exist for members, saved books and games do not show in the web Library, and the read-only plan still shows save buttons on Home, For You and Search that fail when pressed.

## How it was tested

- The web app from `main` (commit `be4c86ed0`), run on this Mac with `pnpm run dev`, talking to the **PLOT Staging** database. Nothing touched production or live Stripe.
- A browser driven by Playwright (headless Chromium), at desktop width 1280 and phone width 390, in Light and Dark.
- Payments went to the Stripe **sandbox** ("PLOT sandbox") with Stripe's test cards.
- Four test accounts named `plot-test+…1222@theplot.tv`, all removed afterwards.
- 370-odd screenshots are in `~/.bb/thread-storage/thr_5sp6hf7a2j/screenshots/web-test/`. The names start with the section letter used below (A to H). Fix pictures start with `FIX` and end in `-before.png` or `-after.png`.

### What Staging could not show

Read these before trusting a "pass" below.

1. **Staging's server functions are five weeks old.** Most were last put on Staging on 16 November (billing, the Stripe webhook, export, the calendar feed, the public title page). The agent could not update them: both Supabase logins on this Mac can only see production, so `pnpm run supabase:staging -- secrets list` and `functions deploy` answer 403. So the checkout on Staging still offered "7 days free", which `main` no longer does once the free plan is on. **"No free trial at checkout" is not proven by this pass.**
2. **Email confirmation is off on Staging**, so sign-up goes straight in. The confirm-your-email step was not seen.
3. **Localhost skips the onboarding gate and the captcha** on purpose, so neither was seen.
4. **The free plan rule was off on Staging.** The agent switched it on (one row in `free_type_rule`, started 30 days back) so Staging behaves like production. It is still on. To undo: `delete from public.free_type_rule;` on Staging.
5. **"After the paid period ends" was imitated**, by editing the Staging billing row. Stripe's own end-of-period event was not seen.
6. **No emails were seen.** The Stripe sandbox sends none and the agent cannot read the sandbox settings (the Stripe connector only shows the live account).
7. **The public title page** could not be opened: the local marketing site answers 403 without a shared secret and theplot.tv shows "Back soon". Only Staging's old copy of the page was rendered.

## Results by section

| | Area | Result |
|---|---|---|
| A | Sign up, onboarding, first Home | Pass, with two layout bugs fixed. Email confirmation not testable |
| B | Search, title pages, saving, rating, episodes, undo, every main screen, Light and Dark | Pass for movies, TV and anime. **Fail for books and games in the Library** |
| C | Described search and its daily limit | Pass on the limit. Results are often poor |
| D | 14-day free plan and the day-15 question | Pass on the question and Settings. **Fail on read-only**: three screens still show save buttons |
| E | Paying, Premium, portal, cancel | Pass in the sandbox, with the caveats above. Two Premium problems open |
| F | Export, delete account, sign-in afterwards | **Export failed** (fixed here, needs deploying). Delete passed for an account with no subscription and failed on Staging for a subscribed one |
| G | A small Letterboxd import | Pass. It started by itself and finished in about 3 seconds |
| H | Privacy, terms, 404, signed-out | Pass. Public title page not testable |

### A. Sign up and onboarding

Seen working: the password rule message, sign-up, "Pick 5", "Skip for now", the Get set up card on Home, choosing services (Netflix and Apple TV were saved). No console errors.

Problems: 12 (fixed), 13 (fixed), 17, 18 in the list below.

### B. Everyday use

Seen working: Inception from search to Want, watched, a 4-star rating, a review, then "Clear status" with an Undo toast. Severance as watching, episodes marked from the page and from the "All episodes" list, with undo. Project Hail Mary (book) and Elden Ring (game): status, rating and remove all save. Frieren (anime) saved. Home, Library (sort, filter, see all, search, new list), For You, Calendar, Insights, History, Notifications and Settings all open in Light and Dark.

Problems: 3, 14 (fixed), 15, 19.

### C. Described search

Seen working: a brand-new account ran four described searches with no limit. An account past day 14 saw "2 of 3 described searches left today", then 1, then 0, then the card "That's your 3 described searches for today" with Go Premium.

Problem: 10.

### D. The 14-day free plan

An account was aged to day 20. Seen working: the day-15 question with its four choices, "Keep everything", "Stay free" and "Not now". "Not now" closes it and it does not come back on reload; Movies and TV stay free and books and games become read-only with a note. Choosing Books in Settings works, and Settings then shows the free plan row and "You can change this from January 21". Title pages and the episode list hide their save buttons. The Library shows a read-only card with "See Premium".

Problems: 4, 5, 9, 16.

### E. Money

All in the Stripe sandbox.

- **Ways in:** the search limit card and Settings "Explore Premium" go to the pricing page; the Library card and the day-15 "Keep everything" open the upgrade sheet. All four reach Stripe's checkout.
- **Monthly, card 4242:** Pay pressed at 05:42:35 UTC, Premium recorded at 05:42:43, **about 7 seconds**. The app said "Plot Premium is active. Thank you".
- **What unlocked:** everything writable again, the Sage theme, unlimited described search with history and "Save as smart list", smart lists, a calendar link.
- **Portal:** opened; a second card was added and became the default; the plan was switched to yearly (the app showed the new renewal date about 6 seconds later); the subscription was cancelled (the app showed "You keep Premium until then" about 3 seconds later).
- **After the period ended (imitated):** back to the Free plan, movies read-only, theme back to default, smart lists locked.
- **Declined card (4000 0000 0000 0002):** "Your card was declined. Try another card." The account stayed free.
- **3-D Secure card (4000 0027 6000 3184):** the bank check appeared, was completed, and Premium came on about 5 seconds later.
- **Emails, read from the code and not seen:** a Premium welcome through Brevo, only if `BREVO_PREMIUM_WELCOME_TEMPLATE_ID` is set; a trial-ending reminder through Resend. Plot sends nothing itself for a failed payment, a cancellation or a renewal. Those depend on Stripe's own email settings in the live account, which should be checked.

Problems: 2, 5, 6, 7, 8 (fixed), 9, 20.

### F. Export and delete

- **Export:** pressing Download failed with a raw database message as the toast. Staging's export function is the old one, so the agent ran `main`'s export code directly against Staging as the test user. That showed a real bug in `main` (problem 1). With the fix the export returned the profile, lists, history, the free-plan pick and five typed searches including the sentences. The fixed version was not seen in the browser, because it cannot be put on Staging.
- **Delete, account with no subscription:** worked, landed on the sign-in page, and signing in again said "Oops! Incorrect email or password."
- **Delete, subscribed account:** failed with "Could not stop account billing. Please try again." (problem 6).

### G. Import

A two-film Letterboxd ratings file from the onboarding "Express lane" finished in about 3 seconds with nobody pressing anything else, so the start-by-itself fix from #2085 works on Staging. Both films are in Library, Finished. Problem: 11.

### H. Signed out

Privacy and terms open and read cleanly. Terms says "Premium has no separate free trial". An unknown address shows "Looks like we've hit a plot hole." with two ways out. Opening `/home` signed out goes to sign-in.

## Problems, most serious first

Severity: **Blocks** (a paying person cannot do something promised), **Embarrassing**, **Cosmetic**.

| # | Severity | Problem | Status |
|---|---|---|---|
| 1 | Blocks | Download my data fails for every account | **Fixed here** |
| 2 | Blocks | For You sells four Premium controls that members never get | Open |
| 3 | Blocks | Saved books and games do not appear in the web Library | Open |
| 4 | Embarrassing | Read-only plan: Home, For You and Search still show save buttons that fail | Open |
| 5 | Embarrassing | "Premium is on for 14 days" but themes and For You controls are locked in those 14 days | Open, needs a decision |
| 6 | Blocks if true live | Deleting a subscribed account fails on Staging | Open, check the live key |
| 7 | Embarrassing | Staging cannot be updated, so several things are unproven | Open |
| 8 | Embarrassing | Premium's calendar link opened the Imports page | **Fixed here** |
| 9 | Embarrassing | A lapsed member has no way to resubscribe from Settings; "Go Premium" notes are not links | Open |
| 10 | Embarrassing | Described search often returns nothing or the wrong thing | Open |
| 11 | Embarrassing | Imported films are missing from History; "4 titles added" for 2 films | Open |
| 12 | Cosmetic | Onboarding: "Want to watch" ran under "Seen it" | **Fixed on main by #2090** |
| 13 | Cosmetic | "Pick your services" had no side padding | **Fixed here** |
| 14 | Cosmetic | "All episodes" list had no side padding; TV cards in Search trending had no title | **Fixed here** |
| 15 | Cosmetic | Books and games feel unfinished next to movies | Open |
| 16 | Cosmetic | Free-plan wording leaves out anime and manga | Open |
| 17 | Cosmetic | The services list leads with obscure services | Open |
| 18 | Cosmetic | Onboarding picks are lost on reload; "Turn on alerts" gives no feedback | Open |
| 19 | Cosmetic | Three console errors | Open |
| 20 | Cosmetic | Checkout email not filled in; browser tab always says "Movie & TV Tracker" | Open |

### Details

**1. Download my data fails for every account.** Settings, Privacy, "Download my data". The export sorts each table by a column called `id`, and the table that holds the free-plan pick (`account_free_type`) has no such column, so the whole export stops with "column account_free_type.id does not exist". Production's export function was deployed today from `main`, so it very likely fails there now. Fix: `supabase/functions/export-user-data/collect.js` sorts that table by `user_id`, with a test in `apps/web/tests/unit/exportDataCollect.test.js`. The error a person sees is now "We could not put your export together. Please try again in a moment." instead of raw database text (`index.ts`). Before: `FIX6-export-error-before.png`. No after picture, because the function cannot be put on Staging. **It takes effect on production when this merges.**

**2. For You sells Premium controls that do not exist.** As a free account, For You shows "Advanced filters", "Mood", "Media mix" and "the titles behind each pick" with a Premium lock. After paying they are simply gone: `apps/web/src/components/stageB/ForYouView.jsx` draws them only when the person is not Premium. Either build them or stop advertising them. Shots: `D16-for-you-read-only`, `E14-premium-for-you`.

**3. Books and games are missing from the web Library.** Save Project Hail Mary and Elden Ring, open Library: no Books or Games filter, and searching the Library for "Hail" finds nothing. The old media tab was removed in #2073 and #2080 and the new Library never got it. The membership page still links to `/my-lists?tab=media` (`packages/core/membership.js`). A person who picks Books as their free thing has nowhere to see their books. Shots: `B48-library-search-book`.

**4. Read-only plan still shows save buttons.** With Books chosen as the free thing: Home ("Mark … watched", Up next), For You (Want, Seen, Not for me) and Search (the bookmark) still show. Pressing gives a 403 from the server and "Couldn't save that. Try again in a moment." On Search nothing happens at all. Title pages and the Library are right. Shots: `D20`, `D21`, `D22`.

**5. "Premium is on for 14 days."** `packages/core/copy/trialStageB.js` says so, but picking a Premium theme or a For You control in those 14 days opens the upgrade sheet. Either the wording or the unlock is wrong. Savannah's call.

**6. Deleting a subscribed account.** On Staging it stops with "Could not stop account billing." because Staging's Stripe key is not allowed to cancel subscriptions (seen in the function log). Deleting must cancel the subscription first, which is right. **Check that the live Stripe key has permission to write Subscriptions**, or every paying member who deletes their account will hit this. Shot: `F05-delete-failed`.

**7. Staging cannot be updated from this Mac.** See "What Staging could not show". Needs a Supabase access token that can see PLOT Staging, then `pnpm run supabase:staging -- functions deploy` for `stripe-billing`, `stripe-webhook`, `export-user-data`, `calendar-feed`, `title-page`, `delete-account`. Also Staging's `STRIPE_SETTINGS_URL` points at `http://127.0.0.1:5184/settings`, where nothing runs, so the return from Stripe lands on a dead page. The calendar link gave a valid but empty feed, so #2067 is unproven too. AGENTS.md says the dev server runs on 5177; it came up on 5173 until started with `PORT=5177`.

**8. Calendar link opened the wrong page.** Settings, Plot Premium, "Live calendar subscription" went to the Imports page, which has no calendar on it. The same wrong link was in the Premium first-week list and the episode alerts card. Fixed by adding `&all=1` in `packages/core/membership.js`, `packages/core/premiumFirstWeek.js` and `apps/web/src/components/EpisodeAlertsCard.jsx`. `FIX5-premium-calendar-link-before.png` / `-after.png`.

**9. Lapsed member.** After Premium ends, Settings shows only "Manage subscription" and no way to subscribe again. The read-only note on title pages says "Go Premium" as plain text. Shots: `E36`, `D10`.

**10. Described search quality.** "a funny animated movie" returned Love Actually and Parasite. "80s" became "from before 1990" and returned Jaws (1975). "on Netflix" is ignored. Several ordinary sentences returned "Nothing fits that yet". Unrelated book rows appear under the matches, and the count chips are wrong ("All 5, Movies 0"). Shots: `C01`, `C02`.

**11. Import.** The page says "4 titles added" for two films. History then says "No matches", because imported films with no date are not listed. After "Continue" the person is back on Pick 5 at "0 of 5". Shots: `G04`, `G06`.

**12 to 14. Layout fixes.**
- Onboarding answer buttons: `apps/web/src/pages/OnboardingPick5.css`. #2090 fixed the same thing on `main` during the pass, so this pull request keeps that version. `FIX1-onboarding-answer-buttons-before.png` shows the problem; `-after.png` was taken with this pass's own fix, not #2090's.
- Pick your services: `apps/web/src/components/stageB/HomeStageB.css`. `FIX2-services-dialog-padding-before.png` / `-after.png` (and `-phone-`).
- All episodes: `apps/web/src/components/stageB/TitleStageB.jsx` and `.css`. `FIX3-all-episodes-dialog-padding-before.png` / `-after.png` (and `-phone-`).
- Search trending TV cards had no title and were read out as "Open undefined": `apps/web/src/components/stageB/SearchStageBView.jsx`. `FIX4-search-trending-show-title-before.png` / `-after.png`.

**15. Books and games.** Search has no Books or Games filter and their rows have no save button. Their pages use square buttons, always say "Back to Library", and show raw `*asterisks*` in descriptions. The Library calls Frieren "TV" where Home says "ANIME". Some genre tags appear twice.

**16.** The free-plan banner and pricing copy list "movies and TV, books or games" and leave out anime and manga.

**17.** For an Australian account the services list starts Filmtap, Netflix, Apple TV, Sun Nxt, with Stan, Binge and Disney+ far down.

**19. Console errors.** A 409 on `media_library` each time a book or game status changes; one 500 on `record_account_session`; a 403 on sign-out straight after deleting an account. Everything else was quiet.

## Left on Staging

- The free plan rule is on (see above).
- The four test accounts are deleted. `plot-test+iphone1222a@theplot.tv` belongs to the iPhone tester and was left alone.
- Two sandbox subscriptions could only be set to end, not ended at once, because the agent has no access to the Stripe sandbox outside the portal page: one ends 29 December 2026, one 22 December 2027. They are test-mode and charge nothing. Cancel them in the Stripe sandbox dashboard under Customers if you want them gone.
