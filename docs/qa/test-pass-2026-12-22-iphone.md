# iPhone test pass, 22 December 2026

An agent built that day's `main` (commit `be4c86ed0`) as a Release build, ran it
in an iPhone 17 Pro simulator (iOS 27.0) against the PLOT Staging database, and
used it the way a new person would, taking a screenshot at each step. Nothing
touched production and no purchase was completed. There is no Android build, so
there is nothing to test there.

**The short version.** The app starts, signs up, saves, rates and undoes
correctly, and the free plan and the typed search limit both work as designed.
It is not ready to send to Apple as it stands, for three reasons: books and
games that a person saves never show up in their Library, two Premium features
the app sells (pinned shelves and custom artwork) do nothing in the redesigned
app, and the last third of the plan (deleting an account, signing out and back
in, the non-US screens, small and large phones) could not be watched on screen
because the Mac ran out of memory while other agents were building on it.

Screenshots are numbered and kept outside the repository, in
`~/.bb/thread-storage/thr_5sp6hf7a2j/screenshots/iphone-test/`. Numbers in
brackets below are those files.

## What was tested and what happened

| Area | Result | Seen on screen |
| --- | --- | --- |
| A. Launch, sign-up, onboarding | Pass, in part | Launch, email sign-up (with the "Verify you are human" tick), Pick 5, the services sheet, the alerts prompt, Home after setup (001 to 017). Signing out and back in with email and password, the path the App Review notes describe, was **not** reached. |
| B. The redesigned app | Fail | Works: four-tab bar, describe bar, Home feed, movie, TV, book, game and anime pages, watched, rating, review, Undo, Library sort and filter, For You, Calendar, Profile, Insights, share card, Settings, Themes (022 to 085, 110 to 112). Fails: saved books and games are missing from the Library, pinned shelves and custom artwork have no effect, the streak line is not drawn. |
| C. Typed describe search | Pass | Inside 14 days there is no count. After day 14 a Free account sees "4 of 5 described searches left today" count down to the limit card after five (093, 094). `plot://tonight` (old Decide) lands on Home. |
| D. Free plan after day 14 | Pass, with one bug fixed | The day-15 question appears, "Not now" closes it for good, choosing Books is saved, the Library shows "Read-only" tags, TV and game pages hide their write buttons and show the quiet reminder (090 to 100). The Home feed still offered Watched and Save and then said "Couldn't save that" (101, 102): fixed here, not yet seen fixed on screen. |
| E. Buying | Not finished | US storefront: Yearly $24, Monthly $3, "Upgrade to Premium" opens Stripe's page in Safari (039 to 044). No purchase made. The non-US storefront was read in the code only. |
| F. Delete account, sign out, wrong password, offline | Not tested | The simulator stopped responding first. |
| G. Smallest and largest iPhone, large text | Not tested | Same reason. |

## Second pass, 23 December 2026

The same simulator, now with the Mac quiet enough, against Staging. Screenshots
are in `~/.bb/thread-storage/thr_5sp6hf7a2j/screenshots/iphone-pass/2097/`
(named `<what>-<light|dark>-<before|after>.png`).

| Area | Result | Seen on screen |
| --- | --- | --- |
| Every fix in this pull request | Pass | All seven, before and after: the read-only Home feed and For You without Watched or Save, the trending TV title, the bell no longer under Back, the Billing line, the locked share card (the first fix had changed the old share sheet; the redesigned one is now fixed too), Back from Insights and Settings sections, and the services list in the country's order. |
| Sign out, sign back in with email and password | Pass | Both, with the "Verify you are human" tick (`signed-out-light-after`, `signed-back-in-light-after`). A fresh install opens on "Create your account" with "Already have an account? Sign in", as the App Review notes say. The tick sometimes needs several presses on the simulator. |
| Import | Pass | A Letterboxd `watched.csv` from Files: 2 imported, 1 to review (`import-letterboxd-light-after`). A read-only account sees the import sources with no Import buttons. |
| Export | **Fail on Staging** | "permission denied for table media_integrations", shown to the person as the raw database message. Staging's `export-user-data` function is older than migration `20261221100000`; production's deploy ran, so production is probably fine, but check it there once. |
| Non-US storefront | Pass, with one fix | On a build forced to Australia: no price or button on the Premium sheet or a locked theme. Billing's "See what you get" still printed "$24 a year or $3 a month, taxes included"; fixed here (`nonus-billing-explore-*`). The enhanced search limit card hides its Go Premium button outside the US (same `checkout.allowed` rule, read in the code). |
| App Review paths | Pass | Library > picture > gear; Settings > Danger zone > Delete account; Settings > Plot Premium > See what you get; Help & about > Community Standards. US sheet: Yearly $24, Monthly $3, Upgrade to Premium. |
| Delete account | Not finished | The Danger zone row is where the notes say. The deletion itself was not run on screen: the "Verify you are human" tick kept refusing the simulator's taps, and signing a test account back in for it would have cost the rest of the pass. The test accounts were removed on Staging directly instead. |
| Smallest and largest iPhone, large text | Not tested | Only one simulator at a time was allowed on the Mac. |

## Problems found, most serious first

### Open

1. **Saved books and games never appear in the Library. (Blocks users)**
   Save a book or a game from its page, open Library: the chips are All,
   Movies, TV and Anime only, and the item is nowhere (065, 071). A Free
   account that keeps Books as its free thing gets a Library where every chip
   says Read-only and no books (099). The list of Library kinds comes from
   `packages/core/libraryStageB.js` (`LIBRARY_KINDS`); the shelf that does show
   them, `MediaLibrarySection`, is only used by the old Library in
   `apps/mobile/app/(app)/my-lists.tsx`. The redesigned web Library has the same
   gap. This needs a design decision, so it was not changed here.
2. **Two Premium features do nothing in the redesigned app. (Would get rejected
   by Apple, guideline 2.1, and people would be paying for them)** Settings
   offers Customize Home and Premium "Pinned shelves" (047), but they only drive
   the old Home screen, which the app no longer shows
   (`apps/mobile/app/(app)/index.tsx` returns the new Home before it reads
   `useHomeLayout` or `usePinnedShelves`). Custom artwork has no button on the
   new title page (nothing in `apps/mobile/components/stageB` opens
   `ArtworkSheet`). Either wire them up or take them off the Premium list and
   out of Settings before submitting.
3. **Stripe's page on Staging offers a 7-day free trial the app does not
   mention. (Would get rejected if production does the same)** The app said
   "US$24 a year, taxes included. Cancel anytime." and Stripe's sandbox page said
   "Try PLOT Premium 7 days free, then A$38.51 per year" (041). Production's two
   prices were read earlier the same day and have no trial, so this is probably
   Staging only, but it is worth one look at the live page (step 4 of "Books,
   games and anime on production" in `testing-to-do.md`).
4. **The streak line added in #2075 is never drawn. (Embarrassing)** It was
   added to the old Home in `apps/mobile/app/(app)/index.tsx`, which the
   redesigned app does not show.
5. **The Home "page" view and the Up next tick circles still offer ticks to a
   read-only account. (Embarrassing)** `apps/mobile/components/stageB/HomeStageB.tsx`.
   The feed and For You are fixed below; these two were left because the same
   screen is due to be rebuilt.
6. **The limit card promises something the iPhone does not have. (Embarrassing)**
   It says Premium "keeps your past searches", but the iPhone shows no search
   history.
7. **A built-in example costs a search and finds nothing. (Embarrassing)** "A
   scary show from the 90s" answered "Nothing fits that yet" and still counted.
8. **Wording that predates books and games. (Embarrassing)** The sign-in
   tagline "Your personal movie & TV companion", and the Free and Premium
   feature list in Settings > Billing ("Movie and TV tracking", and the custom
   lists line twice).
9. **Smaller things. (Cosmetic)** A cold start shows a white screen for seven
   to ten seconds even in Dark. "Seen it" is offered on a film that is not out
   yet. A Free account tapping a Premium app icon gets no upgrade sheet, only a
   note. "Copy link" stays live on a locked share card. Search and Library have
   no Books or Games chip although results include them. A book or game page's
   Back goes to Library, not to the search it came from. The episode-alert
   prompt appeared on a book page. Calendar has no search button and the Home
   feed has no bell.

### Custom chrome, will be replaced

Savannah has decided the iPhone app moves to Apple's own tab bars, headers,
sheets and menus, so these were recorded and left alone.

- The day-15 question has a drag handle, but dragging does not close it (091).
- The More actions sheet has two Cancel buttons.
- Three different Back controls: a "‹ Settings" text link, a bar, and a round
  button.
- The tab labels on Home and For You are hard to read over a bright poster.
- The describe sheet overlaps the describe bar and tab bar when no on-screen
  keyboard is up.
- Customize Home switches are labelled "Hide X" and read as on while the row is
  showing.
- Title page header buttons scroll away under the blur; pills and dates are cut
  short ("COMING TO PRIME VID…").
- The side drawer cannot be reached at all in the redesigned app. Only the old
  tab bar's More button opened it.

### Fixed in this pull request

Each was a wrong result, not a styling choice. All seven were seen fixed on
screen in the second pass (above); the first pass's "before" screenshot number
is given. Two more were found and fixed in the second pass: the redesigned
share card (fix 6 had only changed the old sheet) and the Australian Billing
price line.

1. **Back always went to Home.** Open Insights from Profile, or App icon from
   Settings, and press Back: you landed on Home. The tab group now goes back to
   where you were. `apps/mobile/app/(app)/_layout.tsx`.
2. **A read-only account was offered Watched and Save on the Home feed and For
   You**, then told "Couldn't save that. Try again in a moment." (101, 102,
   103). Those buttons are now left out, as they already are on title pages.
   `apps/mobile/components/stageB/HomeFeedStageB.tsx`, `ForYouStageB.tsx`.
3. **"Pick your services" listed Filmtap, Sun Nxt and aha and left out Disney
   Plus** (013). It ranked by TMDB's worldwide order; it now uses the order for
   the person's own country. Web's dialog had the same fault and is fixed with
   it. `packages/core/onboardingSetup.js`, with a new unit test.
4. **A trending TV show in Search had no title**, and VoiceOver read "Open
   undefined" (056). `packages/core/useSearchStageB.js` (web too).
5. **The notifications bell was drawn underneath the Back button** on Settings
   sections (036, 037). `apps/mobile/app/(app)/settings.tsx`.
6. **A locked share card was unreadable**: "Not yet" was printed over the
   sample card (050, 052). `apps/mobile/components/share/ShareCardSheet.tsx`.
7. **Settings > Billing still said "and a little support"** after the Ko-fi
   link was removed on 21 December. `packages/core/copy/settingsView.js`.

## What could not be tested, and why

- **Everything in F and G, the non-US storefront on screen, signing back in,
  Premium app icons actually changing the Home Screen icon, Manage
  subscription, and the fixes above after they were made.** Partway through,
  the Mac's memory filled (swap 12.5 of 13 GB, load average above 700) while
  other agents ran builds and a second simulator. Apple's simulator service
  stopped answering; a screenshot request waited more than four minutes with no
  reply. The app itself did not crash.
- **Offline.** Turning off the Mac's network would have cut off every other
  agent working on it.
- **A real purchase.** Not allowed, and not wanted. Stripe's page was opened
  and closed.
- **Magic link, Sign in with Apple and Google.** They need a real inbox or a
  real Apple or Google account, on a real phone.
- **Push notifications and the changed Home Screen icon** need a real phone.

## Is Expo itself unreliable?

Nothing seen says so. The Release build compiled first time with no errors, the
app never crashed and never showed its error screen, and data loaded every
time. The trouble was the test tooling (the tap tool refused or dropped input
now and then) and an overloaded Mac.

## What is left in place for the second pass

The pass stopped early, so three things were kept on purpose for whoever
finishes it once the Mac is quiet:

- The Staging test account `plot-test+iphone1222a@theplot.tv` (Free, past day
  14, keeping Books). Delete it, and its rows, when the second pass is done.
- The simulator "Plot test pass 17 Pro"
  (`D1F68149-D0EA-4568-84B3-2111DACD4B0D`) with the app installed.
- The Release build under Xcode's DerivedData
  (`Plot-bpvtlzuwndxwyeetylbgddhdfolq`).

The second pass should cover F and G, the non-US storefront, signing out and
back in, and each fix above on screen.
