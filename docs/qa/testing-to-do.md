# Testing to do

An agent ran the iPhone app in a simulator on 2026-12-22. What it saw, and what it could not reach, is in [test-pass-2026-12-22-iphone.md](test-pass-2026-12-22-iphone.md).

Things that need a person, because an agent cannot pass the sign-up captcha, sign in as someone, or pay.
Tick an item when it is done and add the date. Add new items at the top.

For the full launch pass see [public-launch-checklist.md](public-launch-checklist.md); for the phone see [mobile-device-smoke.md](mobile-device-smoke.md).

## From the web test pass (added 2026-12-22)

Why: an agent used the web app in a browser from sign-up to paying and cancelling, against Staging and the Stripe sandbox. The full record is [test-pass-2026-12-22-web.md](test-pass-2026-12-22-web.md). These are the parts it could not see.

- [ ] After the fix merges, on production: Settings, Privacy, "Download my data". The file should download. Before the fix it failed for every account.
- [ ] Stripe dashboard (live): Developers, API keys. Check the key Plot uses is allowed to write Subscriptions. Deleting an account cancels its subscription first, and on Staging that failed because the test key was not allowed to.
- [ ] Stripe dashboard (live): Settings, Emails. Decide whether Stripe emails people about failed payments, receipts and cancellations. Plot itself sends none of these.
- [ ] Sign up on production with a new address and check the confirm-your-email step. Staging has it switched off, so it was not seen.
- [ ] Give the agent a Supabase login that can see PLOT Staging. Staging's server functions are from 16 November and could not be updated, so Staging no longer matches production.
- [ ] Decide: the 14-day banner says "Premium is on for 14 days", but themes and the For You Premium controls stay locked in those 14 days. Change the wording or unlock them.

## Themes, app icons and colour changes on iPhone (added 2026-12-22)

Why: Premium themes, app icons and pinned shelves were switched back on (#2068), and the leftover raw colours were moved to shared tokens (#2051, #2072). Web was checked by comparing screenshots. Nobody has seen these on an iPhone yet; they first appear in the next TestFlight build after 1.9.0 (19).

- [ ] Home, Calendar, Search: the frosted bottom bar and the describe bar look right in Light and Dark. In Light the bar should look warm, not grey. (Partly done 2026-12-22 on a simulator: Home and Calendar looked right in Light and Dark, Search in Light only. A real phone has not been checked.)
- [ ] Settings, Themes: as a Premium account pick a theme and check the bars, tags and buttons follow it, in Light and Dark. As a Free account tap a locked theme and check the upgrade sheet opens with themes wording. (Partly done 2026-12-22 on a simulator: the Free upgrade sheet opened, and a Premium account's Sage theme applied in Dark. Other themes and Light were not checked.)
- [ ] Settings, App icon (Premium): pick each icon and check the Home Screen icon changes. If it says icon switching needs the next app build, tell the agent which build you have. (2026-12-22: a simulator cannot show the Home Screen icon change, so this still needs a phone. A Free account tapping a Premium icon gets a note, not the upgrade sheet.)
- [ ] Pinned shelves on Home and custom artwork: as Premium, pin a list and set artwork. As Free, check the upgrade sheet opens. (2026-12-22: this cannot pass yet. Neither feature does anything in the redesigned iPhone app. See problem 2 in [test-pass-2026-12-22-iphone.md](test-pass-2026-12-22-iphone.md).)
- [ ] Calendar: under a Premium theme the "now" tag takes the theme colour. On Light and Dark it should look as before.
- [ ] Sign-in screen: it still uses nine cool-grey colours (blue-tinged black and white) that were left alone on purpose, so it looks slightly different from the rest of the app. Say whether to move it to the warm colours. This is your call.
- [ ] Sign-in screen: check the Google "G", and the amber warning notice (try a wrong password).
- [ ] Import screens: the Letterboxd, Trakt, Netflix, TMDB, Plex and other source icons keep their brand colours. Max and Apple were adjusted slightly between web and iPhone, so tell the agent if either looks wrong.
- [ ] Web (app.theplot.tv, after merge): open the privacy page and terms in Light and Dark. They now follow the theme, cream in Light.

## Stripe (added 2026-12-22)

Why: on 2026-12-22 an agent read the live Stripe account (read-only) and confirmed the two Premium prices ($3 monthly, $24 yearly) have no free trial, they match the production price secrets, and the webhook is enabled with the right events. The items below could not be checked from outside.

- [ ] Make one real purchase end to end (or a test-mode one) with a signed-in account: Stripe checkout opens with no free trial, payment completes, and Premium switches on in the app. This is the only full proof the webhook signing secret is right. (Partly done 2026-12-22: a test-mode purchase on Staging worked, and Premium switched on about 7 seconds after paying. Staging's checkout still showed "7 days free" because its billing function is from 16 November, so "no free trial" and the live signing secret are still unproven.)
- [ ] Stripe dashboard: open the customer billing portal settings and check cancel and update-card work the way you want. (Seen working in the sandbox portal on 2026-12-22: add a card, switch to yearly, cancel at period end. The live portal has its own settings.)
- [ ] Ask the agent to look at recent webhook deliveries in Stripe and confirm none are failing.
- [ ] Stripe dashboard: update the Plot Premium product description. It still says "your personal movie and TV companion". Pick the new wording first, then the agent can change it (or edit it under Products, Plot Premium).

## iPhone sign-in and the database memory chart (added 2026-12-21)

Why: the sign-in fixes in #1961 (magic link and Google) are in iPhone build 1.9.0 (19), but nobody has tried them on a real phone. The Supabase memory chart is the only way to see whether the Free plan database is back under its limit; an agent can read the logs but not the chart.

- [ ] iPhone: in TestFlight, install or update Plot to 1.9.0 (19) and sign out. Magic link: enter your email, open the link in the email on the same phone, and check Plot opens signed in. Google: tap Continue with Google, pick your account, and check you land back in Plot signed in. Tell the agent what you see at each step, especially an error or a stuck screen.
- [ ] Supabase: open the production project's Database report and check that the memory chart is under the limit and not in the red. Tell the agent if it is not.

## Books, games and anime on production (added 2026-12-21)

Why: they went live on 2026-12-18, but nobody has signed in on production and used them. The pricing page, the live app code and the database were checked from outside; a real session was not.

How to do it in a few minutes, with the agent checking the back end:

- [ ] 1. In a private browser window, go to app.theplot.tv and sign up with a throwaway address. A plus address of your own inbox works (for example `yourname+plottest@outlook.com`), so the email arrives in your normal inbox.
- [ ] 2. Search for **Frieren**, open the anime, and save it to your Library as "Want to watch". Search for **Elden Ring** and save that as well.
- [ ] 3. Open **Settings** and check the free-plan row and the AniList credit.
- [ ] 4. Press **Go Premium** and look at Stripe's page, without paying. There should be no "free trial" line on it.
- [ ] 5. Tell the agent the email you used.
- [ ] 6. The agent then checks the production side, read-only: the account exists, the anime and game were saved to the Library with the right group and `anime:` ids, and the free-plan status reads correctly. It reports anything off.
- [ ] 7. Delete the test account from Settings (the app has a delete-account option).

Also still open from the same launch (agent cannot do these):

- [x] Stripe dashboard: open Products, then the Plot Premium price, and confirm no free trial is set on it. (Done 2026-12-22: an agent read both live prices through the Stripe connector; neither has a trial.)
- [ ] Submit iPhone build 1.9.0 (19) for App Review in App Store Connect, then press Release This Version once approved. New sign-ups reach day 14 on 2027-01-01, so aim to have it live before then.
