# Testing to do

Things that need a person, because an agent cannot pass the sign-up captcha, sign in as someone, or pay.
Tick an item when it is done and add the date. Add new items at the top.

For the full launch pass see [public-launch-checklist.md](public-launch-checklist.md); for the phone see [mobile-device-smoke.md](mobile-device-smoke.md).

## Stripe (added 2026-12-22)

Why: on 2026-12-22 an agent read the live Stripe account (read-only) and confirmed the two Premium prices ($3 monthly, $24 yearly) have no free trial, they match the production price secrets, and the webhook is enabled with the right events. The items below could not be checked from outside.

- [ ] Make one real purchase end to end (or a test-mode one) with a signed-in account: Stripe checkout opens with no free trial, payment completes, and Premium switches on in the app. This is the only full proof the webhook signing secret is right.
- [ ] Stripe dashboard: open the customer billing portal settings and check cancel and update-card work the way you want.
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
