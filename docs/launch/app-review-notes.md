# App Review notes

This is the one copy of the text that goes into App Store Connect, under the
version's App Review Information > Notes. `docs/ops/app-store-listing.md` points
here rather than keeping its own copy: on 2026-11-11 the two had drifted apart,
and App Store Connect held the older text, which told the reviewer the app shows
no prices or purchase links when the US build shows both.

The notes say plainly what the app does, so a reviewer who tests the purchase
button is not surprised by it. Re-read Apple's App Review Guidelines (1.2,
3.1.1(a) and 3.1.3) before each submission; the Premium part was written against
them on 2026-10-17, and the rules change.

## Notes to paste

The demo password is not in this repository. It is only in App Store Connect,
in the Sign-In Information fields next to these notes. Leave
`[password in Sign-In Information]` as it is, or replace it there by hand; never
commit it.

The user-generated content paragraph below was rewritten on 2026-12-18 and
saved in App Store Connect the same day (iOS App Version 1.4.0, App Review
Information > Notes; confirmed after a reload). Profiles and follows are
switched off (`PUBLIC_PROFILES_ENABLED`, `FOLLOWS_ENABLED`), so the old
paragraph sent the reviewer to a Followers list and a second account,
@plotreader, that the app no longer shows. Reports now go to
reports@theplot.tv, which has its own Cloudflare Email Routing rule. Put the
old paragraph back from git history if profiles return. The TestFlight review
notes (TestFlight > Test Information) were empty on that date and were left so.

**Profiles and follows went back on in the code on 28 Dec 2026 (Savannah).**
The paragraph in the block below is still right for the build Apple has now
(1.10.0, build 20), which was made with both switched off: leave it as it is in
App Store Connect while that build is the one in review or on sale. It becomes
wrong for the first iPhone build made after 28 Dec 2026. See "Before the first
build with profiles and follows" at the end of this file.

The rest of this block matches what was saved in App Store Connect on 2026-11-13. The
Premium wording there was edited by hand on 2026-11-12 and is kept as written;
the sign-in paragraph changed because Sign in with Apple and Google now ship
(see `docs/ops/mobile-builds.md`, "Social sign-in status"). In App Store
Connect the paragraphs are pasted without the line wrapping used here.

Six paragraphs changed on 2026-12-22 after the iPhone test pass
(`docs/qa/test-pass-2026-12-22-iphone.md`) and are **not yet saved in App Store
Connect**: the opening line (the app now covers anime, books and games), the
new FINDING SETTINGS paragraph, the Community rules line, ACCOUNT DELETION, the
second and fourth PREMIUM paragraphs, and CONTENT. The old text sent the
reviewer to Settings rows that the redesigned app renamed or moved. Each path
was followed on a simulator running that day's `main`. The two non-US
statements were seen on 23 December on a build forced to the Australian
storefront: no price and no button on the Premium sheet, in Billing, or on a
locked theme (one price line in Billing was found and fixed in #2097).

The PREMIUM paragraph's last sentence gained the For You pick on 24 December
(#2115), also **not yet saved in App Store Connect**. That button is
storefront-gated like the others (`usePremiumCheckout` in
`apps/mobile/components/stageB/ForYouStageB.tsx`): outside the US the locked
pick shows with no button.

```
Plot keeps track of what you have watched, read and played, and what you want
to next: movies, TV, anime, books and games.

SIGNING IN
Please use the demo account below with email and password. The app opens on
"Create your account": tap "Sign in" next to "Already have an account?" at the
bottom, then enter the email and password. If a "Verify you are human" box
appears, tick it. The sign-in screen also offers "Continue with Apple" and
"Continue with Google". Both work, but the demo account does not use them.

Demo account: savannah+appreview@theplot.tv / [password in Sign-In Information]
Username: @plotreview

FINDING SETTINGS
Tap the Library tab, then your picture at the top left to open your profile,
then the gear at the top right. The paths below start from there.

USER-GENERATED CONTENT (Guideline 1.2)
Every profile is private. No account can search for, see or follow another
account, so the app shows no content written by other people and there is
nobody to block. Anyone can report a problem by email to reports@theplot.tv.
Reports are actioned within 24 hours.
Community rules: Settings > Help & about > Community Standards, or
https://theplot.tv/community

ACCOUNT DELETION
Settings > Danger zone > Delete account.

PREMIUM
Premium is purchased on our website through Stripe, and the same account
unlocks Premium in the app. The app has no in-app purchase.

The app describes Premium under Settings > Plot Premium > See what you get.
On the United States storefront that sheet shows the price and an “Upgrade to
Premium” button, which opens our web checkout in the browser, as permitted by
Guideline 3.1.1(a). On other storefronts, the app shows no price, no purchase
button or link, and does not direct people to buy outside the app.

The app uses StoreKit’s Storefront API to show the button only for the United
States storefront. If the storefront cannot be determined, the button is
hidden. Members who purchased Premium on the web can sign in and access it in
the app on any storefront.

To see the button, use a device or simulator whose App Store storefront is the
United States, then open Settings > Plot Premium > See what you get. The same
sheet opens when a Free account taps a Premium theme under Settings >
Appearance > Themes. On the United States storefront a "Go Premium" button
also appears when a Free account reaches the day's limit for enhanced search on
the Home tab (offered only on iPhones with Apple Intelligence), on the
one-time question a Free account is asked after its first 14 days, and on a
For You pick (the For You tab) of a kind the account's free plan does not
include, for example a book on an account that keeps Movies and TV.

CONTENT
Film and TV details and artwork come from TMDB under its API terms, with TV
schedules from TVmaze and ratings from OMDb. Game details come from IGDB,
anime details from AniList, and book details from Open Library. The app does
not play video, and it does not sell or deliver books or games.
```

## Checklist before each submission

- Sign in with the demo account on a Release build. If the password has
  rotated, App Review's first reply will be "we could not sign in", which costs
  a 24 to 48 hour cycle.
- The demo account should be on the Free plan, or the upgrade sheet and the
  button will not appear for the reviewer.
- The button is storefront-gated in code: `packages/core/purchaseLinkOut.js`
  (the list of storefronts) and `apps/mobile/modules/plot-storefront` (reads it).
  Confirm the list still matches Apple's current text. Only the US needs no
  entitlement. Other regions need a StoreKit External Purchase Link Entitlement
  and approved destinations, which we have not applied for.
- The App Store listing (description, screenshots, promo text, what's new) must
  not tell people to buy on the web. Outside the US, metadata may not carry
  calls to action to external purchase either. Screenshots of the upgrade sheet
  should be the US variant only, or omitted.
- Test the button on a US storefront and confirm it is absent on a non-US one
  (change the simulator or device's App Store region, or test with a non-US
  Apple ID).
- The Terms say Premium is purchased on the web and billed by Plot through
  Stripe, which matches the above.
- If a menu path above changes (Settings rows), update this text in the same
  pull request.
- Send a test email to reports@theplot.tv and confirm it arrives.
- Once the build has profiles and follows: check with a read-only query on
  production that `@plotreader` still follows `@plotreview` (accepted). A
  reviewer who tested Block in the last submission removed that follow, and
  Unblock does not put it back, so the Followers button the notes point to
  would be missing. Putting the follow back is a production write and needs
  Savannah's yes.
- There is no Android build. Mobile is iPhone only.

## Before the first build with profiles and follows

`PUBLIC_PROFILES_ENABLED` and `FOLLOWS_ENABLED` are `true` in the code since
28 Dec 2026. The build with Apple now (1.10.0, build 20) has them off. Before
the next build is submitted:

- Replace the FINDING SETTINGS and USER-GENERATED CONTENT paragraphs in the
  block above, and in App Store Connect, with the draft below. Every step was
  followed on 29 Dec 2026 on a simulator running that day's `main` against
  Staging, with a test account that had one follower. Three things differed
  from the first draft and are corrected here: the fourth tab is now Profile,
  not Library; Blocked accounts is under Settings > Data & privacy; and Block
  did nothing at all until the menu fix in the same pull request as this
  note, so **the build submitted must include that fix**. Not followed: the
  photo check (its function is not deployed on Staging) and the production
  demo accounts themselves. Follow the steps once more on the build being
  submitted, signed in as `@plotreview`.

  ```
  A second account, @plotreader, already follows the demo account.

  FINDING SETTINGS
  Tap the Profile tab at the bottom right, then the gear at the top right.
  The Settings paths below start from there.

  USER-GENERATED CONTENT (Guideline 1.2)
  People can make their profile public and follow each other. A profile shows a
  username, a name, a short bio, a photo, links, and what the person has
  watched. There is no feed, no comments and no messaging.

  Filtering: the server screens usernames, names, bios, profile links and
  list names when they are saved and refuses objectionable text. To see it,
  tap the Profile tab, then your picture at the top left to open your profile.
  Tap Edit profile, change the name to "Admin" and tap Save. The app answers
  "That isn’t allowed on Plot. Please change it and try again." Profile photos
  are checked automatically on upload and removed if they show sexual content,
  graphic violence or self-harm.

  Reporting and blocking: tap the Profile tab, then your picture at the top
  left to open your profile. Tap Followers, then the "..." button next to
  @plotreader, or tap @plotreader and use the "..." button at the top right of
  that profile. The menu offers Report and Block. Report asks for a reason and
  can block the account at the same time. Reports reach the team by email and
  are actioned within 24 hours. Blocked accounts are listed under Settings >
  Data & privacy > Blocked accounts, where a block can be undone with Unblock.

  Community rules: Settings > Help & about > Community Standards, or
  https://theplot.tv/community
  ```

- Blocking removes the follow between the two accounts, and Unblock does not
  put it back. A reviewer who blocks `@plotreader` leaves `@plotreview` with no
  followers, so the Followers button disappears for the next reviewer. The
  submission checklist above has the check for this.
- `@plotreader` exists on production since 29 Dec 2026 (Savannah said yes):
  `savannah+appreview2@theplot.tv`, name "Plot Reader", public, and it follows
  `@plotreview` (accepted). Its password was random and not kept; the reviewer
  never signs in as it. Before submitting, check with a read-only query that
  the follow is still there, because a block or an unfollow during testing
  removes it.
- Done on production on 29 Dec 2026 (Savannah said yes):
  - `@plotreview` is public, on the Free plan, has one follower
    (`@plotreader`) and no blocks; the `OPENAI_API_KEY` secret is set.
  - The photo check removes a photo for real. A medical image that the
    checker flags (`violence/graphic`) was uploaded as `@plotreader`'s photo:
    within 5 seconds the file was gone, `avatar_url` was empty and
    `avatar_removals` held the record. The record was deleted afterwards.
  - Signed in as `@plotreview` with a one-time link, against the server, not
    in the app: the Followers list returns `@plotreader`; saving the name
    "Admin" is refused (`PLT01`) and the name stays "Plot Review"; Block
    removes the follow and lists `@plotreader` as blocked; Unblock empties
    the list and leaves the follow gone. The follow was put back and the
    extra "new follower" notice removed.
  - Not done: the same steps tapped through in the app on production. The
    simulator's sign-in there sits behind the "Verify you are human" box. The
    screens were walked on Staging; tap through once on the build being
    submitted.
- `pnpm run staging:test -- unblock` proves the block rule the notes rely on:
  a block removes the follows both ways and Unblock does not restore them.
- The filtering paragraph is true for text since 28 Dec 2026
  (`20261228140000_screen_profile_text.sql` is on production), and for list
  names and photos once `20261229100000_screen_list_names.sql` and
  `20261229110000_screen_avatars.sql` are. **Photos are only checked while the
  `OPENAI_API_KEY` edge function secret is set on production**; without it
  `screen-avatar` logs an error and leaves every photo alone. Confirm the
  secret is set before telling Apple photos are screened. The check covers
  sexual content, gore and self-harm; it does not recognise hate symbols.
- The community guidelines (`apps/website/community.html`) describe Reporting
  and Blocking again since 28 Dec 2026.
- Confirm the age rating questionnaire declares user-generated content.
- Re-read Guideline 1.2 itself before submitting
  (`docs/research/app-store-guideline-1-2.md` quotes it as of August 2026).
