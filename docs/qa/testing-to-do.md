# Testing to do

Things that need a person, because an agent cannot pass the sign-up captcha, sign in as someone, or pay.
Tick an item when it is done and add the date. Add new items at the top.

For the full launch pass see [public-launch-checklist.md](public-launch-checklist.md); for the phone see [mobile-device-smoke.md](mobile-device-smoke.md).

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

- [ ] Stripe dashboard: open Products, then the Plot Premium price, and confirm no free trial is set on it.
- [ ] Submit iPhone build 1.9.0 (19) for App Review in App Store Connect, then press Release This Version once approved. New sign-ups reach day 14 on 2027-01-01, so aim to have it live before then.
