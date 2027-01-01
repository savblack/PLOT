# Web and iPhone: share behavior, not screens

The rule for what the web app and the iPhone app share, the record of what was brought
across from web under the old rule, and the two environment traps that will otherwise
cost you an hour each. (The file keeps its old name because many docs link to it.)

Read this before picking up any `apps/mobile` work.

## The rule

The rule changed on 22 Dec 2026 (Savannah; `docs/adr/0002-share-behavior-not-screens.md`).
It was "everything should copy the web app". It is now **"share behavior, not screens"**.

`@plot/core` decides what a feature does, what it says and what it counts. Each app decides
how it looks. Web stays web. The iPhone app stays Expo, React Native and TypeScript.

**On iPhone, navigation and controls are the system's:** native tabs, headers, search,
sheets, alerts, menus, SF Symbols, Dynamic Type. **Plot's own look is for content and
identity:** the lowercase plot wordmark, the app icon, posters, lists, title pages, share
cards, and the brand color on the primary action.

- **Do not rebuild a web control or port a web layout to iPhone.** A layout difference
  between the apps is not a bug. Do not open a "mobile parity" issue for one.
- **Until the migration lands, do not build or polish custom iPhone chrome**: tab bars,
  headers, sheets, alerts or menus. The steps and their order are in
  `docs/ops/iphone-system-ui-plan.md`. The custom ones in the app today stay as they are
  until their step replaces them.
- **Mobile Figma frames are content guides only** where they draw a custom tab bar, header,
  sheet, alert or menu. Take the content and its order from the frame, not the chrome.

Still shared, still mandatory. When you add or change a feature in either app:

- **Put the logic in `@plot/core` first**, not in `apps/web/src`. Anything free of DOM APIs
  belongs there — hooks included (`useDiscover`, `usePlatformCharts` and friends are core
  modules for exactly this reason). Web then imports it like mobile does. Rendering stays
  per-app; derivation, fetching and business rules do not.
- **If the iPhone is missing a behavior, a rule or a string that core already has**, open an
  issue in the same PR. That is the only kind of gap worth tracking. "Mobile will catch up
  later" with nothing written down is how the last round of drift happened.
- **Never hand-port a core module into `apps/mobile/lib`.** If mobile needs a variant, widen
  the core module's arguments. Mobile previously carried its own `timezones.ts`,
  `importParsers.ts`, `spelling.ts` and five copies of `localDateStr`, all shadowing code that
  already existed in core.
- **Copy strings live in the shared catalog** (`packages/core/copy`), not inline in JSX, so
  both apps read the same wording. That includes system alert titles, button labels and
  menu items. A system alert or header is plain text, so it says "Plot"; "plot" is only for
  the drawn wordmark.
- **Analytics events fire from core**, so both apps count the same action once. Swapping a
  custom control for a system one adds no event.
- **A feature is hidden on both apps or on neither.** The pivot-cut switches in
  `packages/core/features.js` are read by web and iPhone alike; hide a new way into one of
  those features in both apps in the same PR. What each switch covers:
  `docs/ops/pivot-cut-flags.md`.

Nothing in CI enforces this — lint and `tsc --noEmit` can't tell that a feature is missing.
It's a review-time responsibility.

### What still holds on iPhone

A system control does not loosen any of these.

| Constraint | Where it lives | What new iPhone UI must do |
|---|---|---|
| Payments link out to the web, US storefront only, no in-app purchase | `packages/core/purchaseLinkOut.js`, `apps/mobile/lib/usePremiumCheckout.ts`, `apps/mobile/modules/plot-storefront`, `BROWSER_CHECKOUT_ENABLED` in `apps/mobile/lib/launchFeatures.ts` | Every buy button reads `usePremiumCheckout().allowed`. Never put one where that cannot be checked. |
| Describe search (iPhone only): 5 a day free, counted on the server | `packages/core/useDescribeSearch.js`, `describeSearch.js`, `searchRequests.js` (`record_search_request`) | Wherever the field moves, it still goes through `useDescribeSearch`. Never count on the device. |
| Write buttons hidden on read-only media | `packages/core/useFreePlan.js`, `freeType.js`; `screenReadOnly` from `AppDataContext` (title page), `canTrack` (book and game page) | A system menu leaves out Add to list, Mark watched and the like when read-only. It does not grey them out. |
| iPhone only, no Android | | iOS-only APIs are fine. Do not list Android as untested. |

## History: what was brought across under the old rule

Everything from here down to "Environment notes" was written while the rule was "copy the
web app". Keep it as the record of what exists and what has and has not been run on a
device. Where an entry says something should match web's layout, nav shape or controls,
that part no longer applies.

## Done

| Area | State |
|---|---|
| Core hoist (spelling, history, mediaFilters, importDedup, timezones, importParsing, dates) | done |
| Mobile launch flags + PostHog analytics | done |
| Shared copy catalog (`packages/core/copy/`) | done |
| My Lists section system, multi-select, Top 5 folded in | done |
| Date-watched editing in the media panel | done |
| Discover hooks in core (`useDiscover`, `useNewReleases`, `usePlatformCharts`, `useGenres`; the upcoming grouping helpers in `useUpcoming.js`) | done |
| Mobile Discover sub-tabs: Discover · New Releases · Upcoming · Guide | done |
| Official platform Top 10 charts on mobile | done. A Home shelf (`platforms`) on both apps since 2026-11-17; it sat on New Releases for two weeks before that |
| Type + Genre filters on Discover / New Releases / Upcoming | done |
| Notifications screen + header bell | done |
| "Help build Plot" drawer section (feedback + Ko-fi), flat mobile variant | done |
| Drawer account menu as web's `AccountMenu.jsx` (`components/DrawerMenu.tsx`; web's own phone drawer has used `AccountMenu` too since 2026-11-18, so all three places show the same menu): Light / Dark / System, a chip per theme family (a locked one opens the `themes` upgrade sheet), View your profile, Settings, Help build Plot, Sign out. Sign out is shared with Settings (`lib/signOut.ts`). The note beside Mode says "This device" where web says "This browser" | **run in the iOS simulator against Staging (2026-11-17)** on a Free account, iPhone 17 Pro: the menu opened above the profile row with every section, Dark applied at once, a locked theme (Sage) opened the upgrade sheet and Cancel left Default selected, and Sign out showed the confirmation with the logo in its title ("Sign out of plot?", drawn by `brandTitle` in `components/Dialog.tsx` for any dialog title with the lowercase brand word), where Cancel kept the session. **Run again on the merged code (2026-11-18)**, same simulator and account: Sign out confirmed from the drawer signed out, closed the drawer and landed on the sign-in screen. **Not run**: Sign out from Settings (it calls the same `signOutOfPlot`), System mode, a Premium account picking a theme, View your profile / Settings / Give feedback / Support Plot tapped from the menu, a small screen (iPhone SE size), VoiceOver **Deleted from the iPhone app on 2026-12-24**: the drawer's only opener was the old tab bar; the redesign puts these behind the avatar. |
| Premium upgrade sheet at the Free list cap (My Lists, title panel, collections; content from `@plot/core/upgradeSheet.js`). "Compare every feature" opens Settings' Premium section, since mobile has no /plans | done |
| New onboarding (#1167): save a few with the Switching apps? branch, where do you watch, then Home (the building moment was removed from both apps on 2026-11-16); name from the sign-in provider (`app/onboarding/*`, state in `contexts/OnboardingFlowContext.tsx`) | **run in the iOS simulator against Staging (2026-11-17)** on three new test accounts, on `main` after the building screen was removed. Seen: sign-up with no captcha box over the Password field; step 1 with Skip top right, the two-part bar, the three-across grid, the picked state and "Continue with N titles"; "No titles found." for a search with no matches; the import sources with the row reading "Switching apps?" alone, the "upload it here" hint, and the Letterboxd sheet's "Choose your export file" and "Upload the ZIP here"; the row returning to the grid with picks kept; services with back, Skip and the bar at two of two; Continue on services dimming while it saves, then Home with both picks under Up next and no building screen; Skip on services (Home, both picks saved, no services saved even with one selected); and Skip on step 1 with a title picked (Home, nothing saved). The saved results were read back from each account's own rows on Staging. **Not run**: a real import queued from step 1; the "Search isn't working right now" line with Retry (it needs a failed TMDB read, and is covered by `packages/core/tests/unit/onboardingSeed.test.js`); sign-up with the captcha shown and completed (the runs set `EXPO_PUBLIC_TURNSTILE_SITE_KEY` empty); a physical iPhone. **Seen in passing**: an empty search collapses the grid, so the Continue button jumps up the screen |
| First-run Saved to watch rail, and the Finishing touches card with its friends, import and people sheets (`components/FinishingTouches.tsx`, storage in `lib/finishingTouches.ts`) | **static only**: not run on a device |
| "Your first week of Premium" on Home (`components/PremiumFirstWeek.tsx`, storage in `lib/premiumFirstWeek.ts`): the current steps, wording and seven-day window from `@plot/core/premiumFirstWeek.js`, drawn with the Finishing touches card's styles and shown in its place. The remaining buttons open mobile's own screens (Themes, Your people, Settings > Connections for the calendar, My Lists). The phone has no checkout return and the profile has no upgrade date, so the week starts when the phone sees an account it had seen on Free turn Premium, or a Premium account under seven days old (`premiumFirstWeekShouldStart`). Someone who upgraded on web before ever opening this phone, on an account older than a week, gets no card | **run in the iOS simulator against Staging (2026-11-11)** on a test account switched from Free to Premium in the database: the card took Finishing touches' place, survived a restart, expanded to the steps, "Pick a theme" opened Themes, choosing a theme ticked the step (1 of 5), `settings?section=connections` opened on Subscribe to Calendar, and Dismiss gave the slot back. The header was fixed after this run showed its arrow wrapping to a second line. **Not run**: the start after returning from Stripe, the other three buttons pressed from the card, the all-done state, Android |
| Books, audiobooks, games, anime and manga (on both apps since `MEDIA_CATALOG_ENABLED` was switched on; the iPhone side reaches people with the next App Store build): the Books, games and anime view of Library (Show menu; `components/MediaLibrarySection.tsx`) and each item's own page (`app/(app)/media/[id].tsx`, `components/MediaItemView.tsx`). Same hooks and facts as web (`useMediaLibrary`, `useMediaItem`, `mediaShelves.js`, `mediaItemPage.js`), same 2:3 poster for every media (`PosterArt`) | **simulator, 13 Dec 2026** (iPhone 17 Pro, dev build, switch on locally only, Staging, made-up rows since removed). Seen on screen and read back from Staging: the three-across grid with counts and the Books / Audiobooks / Games filters, a square audiobook cover filling its frame, the initial when there is no cover, all five statuses for each media, progress saved and refused (letters, 150 percent), half stars set and cleared, first save from the page, Remove, and Back. Three faults found and fixed that day: Back landed on Home, the grid kept a removed or changed row, and no audiobook or game could show a progress bar. **Presses were made through Metro's debugger (calling each control's handler), not by touch**, because the machine had no tap tool. Still not run: the decimal keyboard and whether it covers the progress box, a real finger on the half-star targets, the Also as section (Staging had no links), and the progress-bar fix on a device (confirmed by the Staging query and a unit test; the simulators were deleted from the machine mid-run) |
| Books, audiobooks, games, anime and manga in search (on with `MEDIA_CATALOG_ENABLED`): in the one results list, slotted among the movies and shows by how well each title answers the search, with Book / Audiobook / Game / Anime / Manga where a movie's row says Movie (Savannah, 13 Dec 2026). A row opens the item's page; there is no save button in search. Fetching and ordering are core's (`useUnifiedSearch`, `weaveCatalogResults`, `catalogResultCard`); `app/(app)/search.tsx` only draws the row | **simulator, 13 Dec 2026** (iPhone 17 Pro, iOS 27, dev build, switch on locally only). Seen on screen: a book second in the list for its own title, labelled Book, movies in their usual order around it, and the row opening the item's page. Staging's lookup function is off, so the results came from a local stand-in that read the catalog table; **the real lookup has not been seen on a device**, and neither has a game or audiobook row. Presses were made through Metro's debugger, not by touch. **Web, same day, headless Chromium against Staging with the real lookup on** (switch on locally only): "dune" and "harry potter" at 1280px and 390px gave books among the movies and shows with the Book label, small covers (`coverThumbUrl`, Open Library's `-M` file), a book row opening its page, and no console errors. **iPhone again, same day, real lookup:** "dune" in search showed the small covers filled in within a couple of seconds, and a book's page showed tidy genre tags (Horror, Thriller, Fantasy, Gothic). The search term was entered through Metro's debugger. No game row has been seen anywhere (Staging has no IGDB keys) |
| Anime and manga as the fourth free-plan group (16 Dec 2026): the Anime and Manga chips in the Library view, the item page with Episodes watched / Chapters read progress and its own status words, the question's fourth option ("Anime and manga", `FREE_PLAN.names.anime`), the Free plan row in Settings, the read-only line on the item page, and the AniList credit under Settings > Credits. All wording is `@plot/core/copy`; the kind lists come from `LIBRARY_KINDS` and `TYPE_GROUPS` in core, so neither app lists them by hand | **not run on a device or simulator yet.** Web: the smoke specs (`library.spec.js`, `media-item.spec.js`) were extended but could not run on the build machine (Node 22.14 is too old for vite's undici); CI runs them. iPhone: `tsc` and lint only. To do: open the question, the Settings row, an anime page and a manga page in the simulator against Staging |
| The free plan after the 14 days, idle on both apps until a start is written to `free_type_rule` (and whenever `MEDIA_CATALOG_ENABLED` is off): the question (`components/FreePlanChoice.tsx`, mounted in `app/_layout.tsx`) the read-only note on an item's page (`components/MediaItemView.tsx`), and the Free plan row in Settings with its Change sheet (`FreePlanSettings` in `app/(app)/settings.tsx`, `FreePlanChangeSheet`). Same hook and rule as web (`useFreePlan`, `freeType.js`), same copy (`copy/freePlan.js`). "Go Premium" draws only where `usePremiumCheckout().allowed` | **simulator, 13 Dec 2026** (iPhone 17 Pro, iOS 27, dev build, `MEDIA_CATALOG_ENABLED` on locally only, Staging with a `free_type_rule` start 15 days back, since removed). Seen on screen and read back from Staging: the question appears for an account past its 14 days and its close does nothing; Settings and Go Premium both step out of it and it returns on the way back; picking and confirming saves the choice and closes it; the page of a media that is not kept shows its status, the note and Remove only, and a kept one keeps every control; Settings, Billing shows what is kept with the date it can next change, then Change once the choice is 31 days old; the Change sheet leaves out the kept one, has Cancel, and saves; a refused movie save shows the read-only notice. No faults found. **Presses were made through Metro's debugger (calling each control's handler), not by touch.** Still not run: dragging the question's sheet down with a finger, the pick-only wording outside the US storefront, and the question arriving on its own in an app left open across the end of the 14 days |
| Title panel foot bar (Watched it? / Thoughts?, half stars, Review and Private note boxes, one editor sheet): same state in `@plot/core/useTitleFootBar.js`, drawn in `components/TitleFootBar.tsx` | **static only**: not run on a device |
| Streaming alerts on watchlist films (Free, in the app): the title-panel card (`components/StreamingAlertsCard.tsx`, only when the film is on the watchlist), the Settings > Viewing switch and muted films list (`StreamingAlertsSettings` in `app/(app)/settings.tsx`), and a Manage alerts footer on Notifications. Hooks `useStreamingAlerts.js` and copy `STREAMING_ALERTS` are shared with web; the notification row already rendered | **run in the iOS simulator against Staging (2026-10-05)**: the card on a watchlist film (on, then muted, with the write confirmed in the database), the Settings > Viewing group, the muted films list, and the `?section=viewing` deep link. **Not run**: the switched-off card state, "Turn on" from the muted list, and the Manage alerts footer (needs a `streaming_arrival` notification). The simulator's installed dev client predates `expo-image-picker` (#1193), so it was run with that one module stubbed, uncommitted |
| Customize Home (#1334): shelf order and hidden shelves on Home. Rules and persistence shared in `@plot/core/homeLayout.js` and `useHomeLayout.js` (profiles.home_layout). Mobile draws its feed from the layout (`app/(app)/index.tsx`, the releases slot carries Out Today, recent and coming soon), lists the shelves on `/(app)/home-layout` with up/down and show/hide (no drag), and links it from Settings > Appearance and a Customize link under the feed | **run in the iOS simulator against production (2026-10-15)**: Home renders from the layout, the screen opens from a deep link and lists every shelf, and a move before the migration had merged showed the save error and reverted (the column did not exist yet). **Not run**: a successful save, Reset, and the Settings row (needs the migration on production) |
| Pinned shelves (Premium), density, card style, sidebar order: shared core (`homeLayout.js` pins, `homePins.js`, `usePinnedShelves.js`, `uiPrefs.js`, `useUiPrefs.js`, `useProfileJson.js`) with `profiles.ui_prefs` and `home_layout.pins`. Mobile draws pinned shelves on Home (`PinnedShelves` in `components/people/HomeShelves.tsx`), scales poster cards by density (`lib/homeLook.ts`), and manages both from Customize Home (`app/(app)/home-layout.tsx`, Free viewers get the `pins` upgrade sheet). Card style List is drawn by `components/PosterRail.tsx` and `components/ListRow.tsx` for the poster rails (Up next, Hot Right Now, Continue watching, Your people, pinned shelves); the backdrop cards, platform charts and Releases rails keep their layouts, as on web. Sidebar order is web only because mobile has no sidebar | **run in the iOS simulator against Staging (2026-10-16)**: the Customize Home screen with Look (Density and Cards), Pinned (Free note and the upgrade sheet) and Shelves; choosing List saved and drew Up next and Hot Right Now as rows, and Posters restored them. **Not run**: pins on a Premium account (the Staging test account is Free), Continue watching and Your people as rows (no data on the test account), and density saving on a device |
| My Lists section order: the order saved on web's Customize My Lists (`profiles.ui_prefs.myLists.order`, rules in `@plot/core/uiPrefs.js`) places mobile's sections too (`arrangeByMyListsOrder`; Watchlist and custom lists are web's one Lists section and move together). `/(app)/my-lists-layout` lists the sections with up/down and Reset, linked from a Customize link under the All view. Folds are shared too: Watching, Top 5, Lists and Smart lists read and write `ui_prefs.myLists.collapsed` (`FOLD_SYNCED` in `my-lists.tsx`), so folding one on web folds it on the phone; Watchlist has no fold of its own on web and stay per device (`lib/sectionOpenState.ts`). Shared and collaborative lists were removed from both apps on 2026-12-02; owned custom lists remain | **run in the iOS simulator against Staging (2026-11-11)**: My Lists drew in the default order, Customize listed the four sections, two moves and Reset each saved (read back from `profiles.ui_prefs` on Staging) and My Lists followed, and folding Top 5 and Smart lists wrote `collapsed`. **Not run**: the Shared section (the test account has no shared list), a fold made on web showing on the phone, the collapse-all control, Android **Deleted from the iPhone app on 2026-12-24** with the old Library (`my-lists-layout.tsx` and the folds); the one-page Library replaced it. |
| Tab bar and header: the tab bar is icons only, with a More button last that opens the drawer, as on web's phone tab bar (`app/(app)/_layout.tsx`; the button is the `menu` route's tab, which never navigates). The header's left slot is search, where the menu button was (`components/ScreenHeaderBar.tsx`), and Home has no search bar of its own. Just Decide is opened from the drawer: the round pink button that used to float over Home was removed on 2026-11-16 (#1697), so do not bring it back. The title panel closes on a downward drag: the handle always, the content while scrolled to its top (`components/MediaPanel.tsx`, rules in `@plot/core/sheetDrag.js`) | **run in the iOS simulator against Staging (2026-11-12)**: five centered icons with no labels; More opened and closed the drawer; search in the header on Home and My Lists; the restyled button in the light theme; on the title panel a downward swipe closed it, a short slow drag sprang back, the content still scrolled, and the handle closed it while scrolled. **Not run**: how the drag feels under a real finger (the simulator's taps lag), the dark theme, VoiceOver, Android |
| My Lists and History closer to web's phone layout: on the All view every list is a fanned cover (`components/ListCover.tsx`; Watchlist, custom and smart lists) that opens the list on its own with a way back, Top 5 sits behind a Movies / TV switch, and the Lists view still shows each list in full. History's month grid is capped at 240 wide, as web caps it on a phone | **run in the iOS simulator against Staging (2026-11-12)** on a test account with sample titles: the Watching row, the Top 5 switch and podium, covers with a Public badge, a cover opening its list with the back row, and the capped month grid. **Not run**: the dark theme, Android **Deleted from the iPhone app on 2026-12-24** with the old Library; the one-page Library replaced it. |
| Upgrade on mobile is limited to where Apple allows a link out (#1373 opens Stripe Checkout in the browser; this limits it): `packages/core/purchaseLinkOut.js` lists the iOS storefronts (US only), the local `modules/plot-storefront` iOS module reads the App Store storefront, and `lib/usePremiumCheckout.ts` exposes `allowed`; the upgrade sheet and Settings > Premium draw no Upgrade control otherwise, and the closed-checkout state is the waitlist mailto (the old closed message is gone). No in-app purchase, ever (PLO-526). Android shows no control until Play's policy is checked. What to tell App Review: `docs/launch/app-review-notes.md` | **built and run in the iOS simulator (2026-10-17)**: a full dev build with the Swift module compiled (0 errors), and the Upgrade button showing on the simulator's US storefront. **Not run**: a non-US storefront (the control should be absent; the rule is unit tested), the waitlist state, tapping Upgrade (it would create a Stripe session). The dev client must be rebuilt once for the new native module. **Handoff counting (#1459, 2026-12-14)**: Upgrade now goes through core's `redirectToCheckout`, the helper web uses, so the phone sends `premium_checkout_redirect_attempted` just before the browser opens and `premium_checkout_browser_failed` if the request or the open fails (`docs/analytics/checkout-outcomes.md`). **Static only**: unit tested in core and typechecked, not run on a device, and no phone event has been seen in PostHog |
| Calendar Agenda as web's "My dates" stream (`app/(app)/calendar.tsx`): every upcoming date from today forward under month headings with the count ("September  6 dates"), a day number and weekday column, and one row per title (poster, title, what the date is, network, the "1 episode behind" pill, chevron) split by hairlines, no cards. Grouping and row wording are shared with web in `@plot/core/calendar.js` (`groupCalendarEventsByDay`, `groupCalendarDaysByMonth`, `describeCalendarEvent`, `calendarEventMeta`, `calendarEventBehind`); the empty state and count use `CALENDAR_VIEW`. Web has no Agenda / Week / Month switch on a phone, so mobile keeps its own, in the title bar's filter menu (#1645); the period arrows show for Week and Month only, because the Agenda is no longer paged by month. The day list under Week and Month uses the same rows. Not brought across: web's All releases scope, the Show and Genre filters, title search, the Add upcoming sheet, and EPG reminders (mobile has no reminders data) | **run in the iOS simulator against Staging (2026-11-12)**: the Agenda with one upcoming episode showed the month heading with its count, the date column, and the row with poster, episode line, network and chevron; the three-way switch drew as a segmented control (since moved into the filter menu, #1645). **Not run**: Week and Month, the "behind" pill, several dates in a month, the dark theme, Android |
| Shared mobile components: screens that drew the same thing by hand now use one copy. `components/icons.tsx` (search, chevrons, close, check, plus), `SectionTitle.tsx`, `EmptyPrompt.tsx`, `RetryButton.tsx` (now the small secondary `Button`), `ModalHeader.tsx` (with an optional back chevron), `BackBar.tsx`, `ReorderRows.tsx`, `ListCover.tsx` and `ScreenHeaderBar.tsx`. `SearchField.tsx` matches web's `.search-field` and is used by every in-page search except the full search screen's own header, which is bigger on purpose | **static only** for the original refactor (#1601) |
| One look per component (design review round 5, 2026-11-16, #1714 and #1718). Use these; do not hand-draw a new variant. **Bookmark**: `components/Icon.tsx` draws any `ICON_PATHS` glyph from `@plot/core/icons.js`; `BookmarkGlyph` is white on posters and artwork (outline, solid when saved) and a grey outline that turns solid charcoal elsewhere. The title panel keeps the pink "Add to watchlist" and green "✓ In watchlist" pills, and web matches them. Hearts and Favorites stay behind `FAVOURITES_ENABLED = false`. **Premium**: `components/PremiumMark.tsx`, the one spark (#1697); the padlock only means private. **Buttons**: `components/Button.tsx` in primary (pink), secondary (beige) and outline (on/off actions in a row: Follow, alerts, Undo), each `md` or `sm`; chips for pickers. **Poster cards**: `components/PosterCard.tsx` (`PosterArt`, `PosterCaption`, `posterColumnWidth`, `POSTER_GAP`) on every shelf and grid; profile thumbnails, search rows and the onboarding picker are deliberately different. **Sheets**: `BottomSheet` for choices, `PageSheet` for forms, both with the same top bar (title, Cancel or Done, hairline); the title panel keeps its X over the artwork. **Empty messages**: `EmptyState` (a whole page), `EmptyPrompt` (a section waiting for its first item), `EmptyNote` (an empty shelf, filter or search), words from `@plot/core/copy`. **List markers**: `ListCardMarkers.tsx` with `@plot/core/listCardMarkers.js` (private note padlock, review bubble), as on web (#1709) | **run in the iOS simulator against Staging (2026-11-16)**: saved and unsaved bookmarks on Home posters, the tab bar bookmark, the spark in the drawer and on Themes, Home without the floating button, the list markers (forced on locally, as the account has none), Home and My Lists posters with the shared caption, and the New list sheet. **Not run**: outline Follow buttons, the TV Guide, Import, most empty messages, the grey and charcoal row bookmarks, the dark theme, Android |
| Home shelves (2026-11-15, #1687 and #1690): the six shelf ids in `HOME_SECTION_IDS` (plot's Picks, Up next, Hot Right Now, Top 20 This Week, Your people, Most Anticipated), each title shown once (`dedupeHomeShelves`). New Releases, Most Binged, Now Showing and Top 10 by Platform moved to the New Releases screen, and those rows were then removed from both apps on 2026-11-17, except Top 10 by Platform, which went back to Home as the `platforms` shelf: the screen is its genre rails on both apps (mobile's Out Today and Coming Soon went the same day; `HomeReleases.tsx` deleted). Most Anticipated reads `anticipatedMoviesFrom` in `@plot/core/useDiscover.js`, shared with web | **run in the iOS simulator against Staging (2026-11-15)**: Most Anticipated under Top 20 with posters that open the title panel. **Not run**: the New Releases screen's new lead rows on a device |
| Search in one place (`app/(app)/search.tsx`): the search screen has web's "Search in:" row (Everywhere, Home, Calendar, My Lists, Smart lists for a Premium account that has some, History). A place searches only that page's titles, from what is already loaded, and each match says which list it is in or its date. Which rows a place holds is shared with web in `@plot/core/search.js` (`SEARCH_PLACES`, `placeSearchRows`, `listsPlaceSources`, `homePlaceShelves`) and `loadSmartListTitles` in `@plot/core/smartLists.js`; the hook is `useUnifiedSearch` with `place` and `placeRows`. My Lists no longer has its own search field: the header's search button opens the search screen, as on every other page | **run in the iOS simulator against Staging (2026-11-16)**: the row drew under the field; My Lists selected, the placeholder and hint changed, and typing a saved title listed it with "Watchlist" under it; My Lists drew with no search field. **Not run**: Home, Calendar, History and Smart lists places, opening a result, the dark theme, VoiceOver |
| Stage B (the redesign), on for web since 2026-12-21 (no switch: the old web screens were deleted, and the sites sit behind the maintenance page) and for the iPhone app since 2026-12-18 through its own switch, `STAGE_B_IPHONE_ENABLED` (apps/mobile reads it as `STAGE_B_ENABLED` from `lib/stageB.ts`, a name that is local to the iPhone app; the iPhone Home page, header, tab bar and profile tab were built there first and have no web version yet): Pick 5 (`components/OnboardingPick5.tsx`), Home with the Get set up card (`components/stageB/HomeStageB.tsx`, `ServicesSheet.tsx`), the five-tab bar and the header's bell and avatar (`StageBTabsLayout` in `app/(app)/_layout.tsx`, Stage B branches in `components/ScreenHeaderBar.tsx`), and For You (`components/stageB/ForYouStageB.tsx`, route `app/(app)/for-you.tsx`). Rules, hooks and copy are web's: `onboardingPick5.js`, `homeStageB.js`, `useHomeStageB.js`, `useHomeSetupAlerts.js`, `forYou.js`, `useForYou.js`, `STAGE_B_NAV_ITEMS`. Phone differences: "Turn on alerts" asks for push first and falls back to in-app alerts; "See Premium" opens Settings' Premium section; the drawer still lists its old rows. Search and Calendar (`components/stageB/SearchStageB.tsx`, `CalendarStageB.tsx`, shown from `app/(app)/search.tsx` and `calendar.tsx`) use web's `searchStageB.js` and `calendarStageB.js`; Library (`components/stageB/LibraryStageB.tsx`, shown from `app/(app)/my-lists.tsx`) uses web's `libraryStageB.js`; Profile, Public profile and the share sheet (`components/stageB/ProfileStageB.tsx`, `PublicProfileStageB.tsx`, `ShareCardStageB.tsx`) use web's `profileStageB.js` and `shareCardStageB.js`; the title page (`components/stageB/TitleStageB.tsx`, `TitleStageBView.tsx`, shown from `RootMediaPanel` in `app/_layout.tsx`) uses web's `titleStageB.js`; Settings, the paywall, Imports and Delete account (`components/stageB/SettingsStageB.tsx`, `PaywallStageB.tsx`, `ImportsStageB.tsx`, `DeleteAccountStageB.tsx`) use web's `settingsStageB.js`, `paywallStageB.js` and `importsStageB.js`; Notifications, History and Smart lists (`components/stageB/NotificationsStageB.tsx`, `HistoryStageB.tsx`, `SmartListStageB.tsx`, the last at the new `app/(app)/smart-lists.tsx`) use web's matching `*StageB.js` rules; Insights has no Stage B screen on either app (the Stage B tiles were deleted on 2026-12-22): both open the Option A page with its share cards (`app/(app)/insights.tsx`, web's `components/InsightsView.jsx`, shared rules in `insights.js` and `shareCards.js`) | **static only** (2026-12-15): `tsc --noEmit` and ESLint pass; not run on a device or simulator. First things to look at there: five labels in the tab bar, swipe against the chips' sideways scroll on For You, and where the toast, round buttons and next-pick peek sit. **Run in the iOS simulator against Staging (2026-12-22)**, Release build, iPhone 17 Pro, Free and Premium accounts: record and open problems in `docs/qa/test-pass-2026-12-22-iphone.md`. The bar has four tabs, and the drawer cannot be reached at all under Stage B (only the old bar's More button opened it), so "the drawer still lists its old rows" no longer describes anything a person can see. **Not run**: sign out and back in, Delete account, a non-US storefront, small and large phones, large text, VoiceOver |
| One-page Library (Figma "Proposal / Library + Profile · Option 1", 2026-12-18; iPhone first, **web since 2026-12-22**, issue #2020: `apps/web/src/components/stageB/LibraryStageB.jsx`, `LibraryStageBView.jsx` and `LibraryStageBFilters.jsx` at `/my-lists`, replacing the one-tab-per-shelf layout. Web draws the same rows, chips, search, Sort and filter panel, filters line, "Only on my services" lookup, pick-up card, read-only tags and Insights card from the same core rules. Where web differs on purpose: no picture in the heading (the top bar has the account's), the search box is always showing, the tools stay on a shelf opened whole, the open shelf is in the address (`?shelf=want`), and a list opens its own page. The names of the filters that are on (`LIBRARY_STAGE_B.page.filterNames`) and "did the panel change anything" (`sameLibraryFilters`) moved into core for both apps. Web's Insights page now stores the watching type too.) On iPhone: your picture (opens your profile), Sort and filter, New list and Search at the top, the media chips, a "Pick up where you left off" card, then a row of covers for In progress, Want, Finished and Lists; a row's arrow opens the shelf whole (`components/stageB/LibraryStageB.tsx`). Search, the Genre, Released and Your rating filters, the sort (with Your rating) and the `library_filters_applied` event are core's (`refineLibrary`, `libraryPage`, `libraryGenres`, `libraryFiltersAppliedProps` in `libraryStageB.js`; wording in `LIBRARY_STAGE_B.page`), so a web version draws from the same rules. "Only on my services" looks each title in In progress and Want up live, 40 a press with a "Check more" link (`useLibraryAvailability.js`), and empties Finished while it is on. The Insights row is built and hidden behind `INSIGHTS_ENABLED`. The Insights card names the watching type the Insights page last stored on the device (`insightsTypeKey`). The bottom bar is four tabs (Home, Library, For You, Calendar): the profile has no tab and gets a back arrow (`StageBTabsLayout` in `app/(app)/_layout.tsx`, `ProfileStageB.tsx`). `watching_progress.release_date` and `genre_ids` (20261218120000) give a show in progress its year and genres; core fills them in per show (`fillShowFacts` in `useWatching.js`), on web too | Web: **seen in Storybook in a browser** (2026-12-22, 1440px and 390px, Light and Dark: the page, an empty library, a shelf whole, the panel, search, lists, read-only tags, the Insights card), with made-up titles and no posters; not yet seen signed in with a real library, and "Only on my services" has not been run against real lookups on web. iPhone: **run in the iOS simulator** (2026-12-18, Release build, Staging): the page, shelves, Grid and List, search, the panel, the badge and Clear line, New list, the picture opening the profile. Not seen: Dark, a Want row with titles, a rating filter with rated titles, the release date fill (Staging has no column until the migration merges) |
| Title page, brought back from the old panel (22 Dec 2026, Savannah: these "were not meant to disappear"): a Trailer section (the title's artwork with a play button, then YouTube's player in place, `Trailer` in `TitleStageBView.tsx`; the pick is `titleTrailerKey` in `@plot/core/titleStageB.js`), an "Episode ratings" row under the episodes that opens the grid in iOS's own page sheet (`EpisodeRatingsPageSheet`), "Add a private note" beside "Write a review" (`usePrivateNoteEditor`, written in the new `components/ComposeSheet.tsx`, also a page sheet; the review uses it too), and the streaming and episode alert cards under the episodes, where web has them. A book, game, anime or manga page gets the same private note (`media_library.note`, `setNote` in `useMediaItem.js`). From this change on the iPhone app uses iOS's own sheets and controls and no longer copies web's layout. **On web since 24 Dec 2026:** the Trailer section (`Trailer` in `stageB/TitleStageBView.jsx`, youtube-nocookie after a press, the same `titleTrailerKey` pick) and the private note on the title page (`usePrivateNoteEditor`, written in `components/NoteDialog.jsx`), and the note on `MediaItemPage.jsx` (`setNote`). Which writing buttons show is core's on both apps: `titleWriting` in `titleStageB.js` (a review needs watched or "didn't finish", a note any time, neither while read-only); web draws the review and the note as two matching boxes under the status (`components/WritingBox.jsx`, rules in `titleWritingBoxes`), side by side from 640px and stacked on a phone, and an empty box says why (Savannah, 24 Dec 2026); the iPhone app keeps its own iOS layout and `itemNoteState` in `mediaItemPage.js` (needs a saved row; read-only still shows a saved note). Web's episode ratings grid is not brought back | See the pull request for what was run in the simulator |

The upcoming feed had **three** independent implementations (web's
`UpcomingContent`, mobile's Upcoming tab, mobile's `HomeReleases`). All three
now run through `pickOutNow` / `groupFuture` in `packages/core/useUpcoming.js`.

## Left

These are interactive/visual mobile work. None should ship without running
the app — see the blocker below.

Top 5 drag-to-reorder is in the mobile working tree, not on main, and has not
been opened on a device. Edit mode keeps the ↑/↓ buttons. A vertical drag
lands on the slot under the finger (`moveToRank`, same as the web drop),
clamped to ranks 1 through 5. Down stops at the last filled rank.
`react-native-gesture-handler` and `reanimated` are not installed, so this
uses `PanResponder` and does not need a native rebuild.

Discover section headers and drawer icons are in the mobile working tree, not
on main. Headers follow live `DiscoverSectionHeader`: a display title with an
optional subtitle under it. That treatment was seen on the iPhone 17 Pro
simulator (Hot Right Now / Trending today, Out Today / New releases). The
drawer icons have not been opened on a device yet.
The old "uppercase kicker over uppercase title" note was stale, and web's
expand-all button is unused CSS, so mobile does not add it. Drawer rows use
the web nav strokes at 18px, including feedback, Support Plot, and an 18px
profile avatar. The drawer width matches web `min(300px, 85vw)`.

The onboarding row was driven in the simulator with new sign-ups on
2026-11-16 and again on 2026-11-17 (see its row). The Finishing touches card
was seen on Home in those runs (1 of 5, then 1 of 4 after a later change to the
card); its tiles and the Import tile opening the import modal on the chosen
source have still not been pressed on a device. Run this on a simulator nobody
else is driving: on 2026-11-17 a second chat was using the same device, and
taps landed on the wrong screens until the run moved to its own.
Differences from web that are deliberate: the card starts collapsed (web opens
it on wide screens only), the import sources open in place of the poster grid
rather than on their own screen (the "Switching apps?" row is the way back),
Following a person still hits the Free-tier upgrade sheet through
`useFollowPerson`, and there is no saved-title shortcut or checkout intent
(neither exists on mobile).

Settings gaps, rechecked against the code:

- **Username availability checking** was already on mobile, in
  `EditProfileModal` (the `username_available` RPC). The old note was stale.
- **Invite friends** has no web counterpart: web Settings has no such row, only
  an unused `inviteText` string in the shared copy. Mobile's Settings has the
  same profile share row web does. Nothing to match.
- **Data export** is on mobile (Privacy section: JSON and CSV through the share
  sheet). The fetch, file names and CSV flattening moved to
  `@plot/core/exportData.js`; web keeps only the browser download. Static
  checks only, not run on a device. On Android the share sheet carries the file
  contents as text, like the calendar snapshot, so a very large export may not
  fit there.
- **Avatar upload** is on mobile (Settings, Account: Add or Change photo, and
  Remove), via `expo-image-picker` with the system square crop, to the same
  `avatars/<user>/avatar.jpg` path as web. It adds a **native module**, so it
  only works in a **new binary**: an update delivered to an existing install
  without it would crash, the same reason `expo-sharing` is not used (see
  `lib/shareCalendarFile.ts`). Do not ship this branch over the air to old
  builds. Static checks only, not run on a device.

### Describe search is iPhone only (22 Dec 2026)

This is a deliberate difference, not drift. Do not port it to web.

The Decide page is gone from both apps: web's `/tonight` opens Search, the
iPhone's `tonight` route opens Home, and neither menu lists it. For a few hours
on 22 Dec 2026 (#2070) the typed request was on both apps. Savannah then cut it
from the web app the same day: it is **Describe search**, in the describe bar
on iPhone Home. The web app has one search, and nothing in it is named,
counted or limited.

Later the same day she settled what web does with a sentence: "we don't
distinguish ordinary search and enhanced search, it's just all search". So the
web Search page reads what is typed with the same free rules and, when it
reads as a request ("a funny movie under 2 hours"), draws up to five titles
that fit under a plain "Matches" heading
(`@plot/core/searchMatches.js`, `useSearchMatches`). It never calls
`record_search_request`, never reads the allowance, keeps nothing, and shows
no hint, count, limit card or Premium line. When it has nothing, it draws
nothing.

`searchMatchesPlacement(text, titles)` in the same file is the whole "should
the matches show" rule, and it has no React in it, so both Search screens use
it (the iPhone one since 1 Jan 2027, see below):

- The rules must have set two or more things, or one with no word left over,
  and at least one of them must say what is wanted (a mood, a length, a
  decade, a language, a score, a format). "Movie", "for the family" and "on my
  services" alone draw whatever is popular, so they do not count.
- A title found by name that is the text almost exactly wins: "Scary Movie"
  reads as a scary movie and shows only its title results.
- If a title found by name holds every word typed, the results by name stay
  first and the matches go under them. If none does, the matches go first and
  the results by name follow under "By name".

**The iPhone Search screen draws the same matches (1 Jan 2027).**
`components/stageB/SearchStageB.tsx` calls `useSearchMatches` and
`searchMatchesView` exactly as web does: same placement, same chip counts,
same "Titles named …" link and "By name" heading, a sideways row of cards
under "Matches". Savannah asked for it with Apple Intelligence reading the
sentence, and no separate button or screen. So on a phone whose model is
available (`modules/plot-language-model` `getLanguageModelStatus`), the hook
also gets `askModel`:

- The model is asked only about three words or more that the rules could not
  read in full, and only when its answer could change something
  (`searchMatchesAsksModel`): no mood found, or too little read to show.
  "Something short and funny for a school night" is drawn from the rules at
  once.
- It is asked once per text, after the same 700 ms pause, for up to 5 seconds
  (`SEARCH_MATCHES_MODEL_MS`, `readSearchMatchesWithModel`). Missing, failing,
  slow or an answer that is not a mood all read as no mood, and the rules'
  reading stands. The results by name never wait for it.
- Its mood is used where the rules found none, and it can lift a sentence the
  rules read too little of ("a cozy show to fall asleep"), but never under or
  past a title found by name. When it lifts one, the left-over words are not
  also looked up as subjects (`searchMatchesLiftedByModel`).
- Nothing is counted, limited, kept or sold. It is not Describe search and
  does not call `record_search_request`. `search_match_opened` carries
  `used_model`.
- **Run in the iOS simulator against Staging (1 Jan 2027)**, iPhone 17 Pro on
  iOS 27.0, the dev-client build of 26 Dec with the JavaScript served from the
  branch, a new Free test account, AXe typing. The simulator reported the
  model as `available` and it answered in 2 to 3.5 seconds (4.4 the first
  time). Seen: "80s horror on Netflix" (matches first, link, opened list with
  "By name"), "something short and funny for a school night", "funny movies
  from the 90s" (rules only), "a cozy show to fall asleep" (the model said
  "moving": TV dramas), "the walking dead" (the model said no mood: titles
  only), a match opening its title page, and a model answer past the time
  limit (the first try, at a 3-second limit) leaving the rules' reading on
  screen. **Not run**: a real iPhone, a
  phone without Apple Intelligence (that path is the web path, rules only),
  Dark, VoiceOver.

The iPhone bar goes through `@plot/core/useDescribeSearch.js` and
`describeSearch.js`: the sentence is read with the rules below (and the phone's
own model for a mood the rules missed), counted on the account
(`record_search_request`, `search_requests`), and drawn by the picker. Free
gets 5 a day; Premium and the first 14 days have no limit. Every account gets
up to five matches. What was typed is kept 90 days.

- Enhanced search appears only with Apple Intelligence available. Only the cap card mentions Premium, where checkout is allowed.
- **The database still accepts `platform: 'web'`** (3 a day) in
  `search_request_limit`, `search_allowance` and `record_search_request`.
  Nothing calls it. It was left alone on purpose: removing it needs a
  migration, which applies to production on merge, and leaving it is harmless
  (a signed-in person calling it by hand gets a count and nothing else).
- **Gone with web:** Premium's list of recent searches and "Save as smart
  list" on the matches. The iPhone never had them; they need a design first.
- **Not run on a phone:** the iPhone wording change is checked by typecheck,
  lint and unit tests only.

The sections below describe how a sentence is read. Where they say "Decide",
"the free-pick gate" or "one pick a day", that screen and that limit are gone.

### Decide from a typed sentence: the mood guess is iPhone only, on purpose

Typing a request into Decide ("a funny movie under 2 hours") is on both apps.
The reading is in `packages/core/pickerFromText.js`: plain rules read the clear
parts (movie or show, a mood by its everyday name, a length, a decade, a rating,
a language, where it streams). They cost nothing to run.

What the request is about ("movies about zoos") is on both apps too. The words
after "about", or left over beside something the rules read ("dog movies"), are
looked up as a TMDB keyword by exact name, and every pick must carry it. It
shows as an "About zoos" chip under the box, which takes it off when pressed. A
subject TMDB has no keyword for is ignored. "Set in New York" and "takes place
in Paris" are subjects too, matched to the way TMDB files places ("new york
city", "paris, france"), and "new" in a place name is no longer read as
"recent". TMDB's tags are loose: a film with
one scene in a zoo can carry "zoo". Those subject words are the only part of a
sentence that leaves the device, to TMDB's keyword search through Plot's proxy;
nothing stores them and analytics never carries them. A subject beside Scary,
Romantic or Gripping on a show keeps both ("a scary show about high school"):
those three moods are TMDB keywords for shows, and TMDB takes one keyword list
per search, all "and" or all "or", so the picker asks once per mood keyword (at
most four), each time for the subject and that keyword.

"A show like Succession" is on both apps as well. The words after "like" (or
"similar to") are searched as a title with the app's own search, and only a
title named exactly that counts, so stray words never become one. It shows as a
"Like Succession (2018)" chip; the year is there so a wrong match is visible.
Picks come from TMDB's recommendations for that title (about 20, read from the
one details request a title page makes), then, when those run short, from titles
sharing its keywords and genres. "A movie like Succession" has no
recommendations to use (they are same-kind only) and goes straight to the
keyword search. With no movie or show said, the request takes the title's kind.
The title words go to TMDB the way any search does.

Words after "like" that the rules can read in full are either a title ("like
Scary Movie", "like It") or a description ("like a thriller"). When they look
like a title (a capital, quotes, or two or more lower-case words that are not
plural and have no "a" in front) the title search decides: a title of exactly
that name wins, and otherwise the words are read as a description, as before. A
scary, romantic or gripping show "like" a title keeps the mood in the wider
search, with the title's genres. Not handled: one lower-case word that is also
a title ("like it", "like up"), and "like" with a watchlist-only request, which
ignores the title.

**Subjects and "like a title", iPhone, run in the iOS simulator against Staging
(2026-12-21)**, iPhone 17 Pro on iOS 27.0, a new Free test account, taps and
typing through AXe (two letters at a time). The app was the Release build of 18
Dec with its JavaScript bundle replaced by one built from `main` (nothing native
changed), not a fresh native build; the original bundle was put back afterwards.
Seen on screen: "a scary show about high school" gave School Tales the Series
reading "You asked for scary, about high school", and Edit showed the "About
high school" chip; "movies like scary movie" gave American Reunion reading "You
asked for something like Scary Movie". **Not run**: the "Like Scary Movie" chip
on Edit, "a show like Succession" (the recommendations path), a Premium account
(five picks), a real iPhone, VoiceOver, and the Stage B Home feed.

**Gaps closed, web, run in a headless browser against Staging (2026-12-21)**,
two new Free test accounts: "movies like scary movie" gave Not Another Teen
Movie reading "You asked for something like Scary Movie", with a "Like Scary
Movie (2026)" chip and no Scary chip on; "a scary show about high school" gave
All of Us Are Dead reading "You asked for scary, about high school", with TV,
Scary and "About high school" on. **Not run**: a scary show "like" a title,
Premium. The iPhone run is above.

**"Like a title", web, run in a headless browser against Staging
(2026-12-18)**, a new Free test account: "a show like Succession" gave The
Sopranos reading "You asked for something like Succession"; Edit showed the
"Like Succession (2018)" chip and the switch on TV. **Not run**: iPhone (only
the Scary Movie sentence was run there, see above), "like" with a length or services (the path that reads each
recommendation's details), the wider keyword search after the recommendations
run out, a movie asked for like a show, Premium's five picks.

**Subjects, web, run in a headless browser against Staging (2026-12-18)**, a
new Free test account: "movies about zoos" gave a pick TMDB tags with "zoo",
reading "You asked for about zoos" (the wording was then changed to "something
about zoos" and is covered by a unit test, not re-run on screen); Edit showed
the "About zoos" chip, and pressing it took the subject off. **Not run**:
a subject with a length on web, a watchlist-only request, Premium. A subject
with a mood on a show was run later, on web and iPhone (see above).

**Web, run in a headless browser against Staging (2026-12-18)**, local dev
server, a new Free test account. Seen on screen: the box under the Movies / TV
switch at desktop and phone width; "what is the weather" gave the "couldn't work
that out" line and used no pick; "a funny movie under 2 hours" set Funny and
Under 2 hours and gave a pick reading "You asked for funny, under 2 hours"; a
second request the same day ("a scary show from the 90s") set TV, Scary and
1990s and opened the free-pick gate. **Not run**: a Premium account (five
picks), a screen reader, Safari and Firefox.

**Run in the iOS simulator against Staging (2026-12-18)**, iPhone 17 Pro on
iOS 27.0, local Release build, a new Free test account, taps and typing through
AXe. Seen on screen: the box on the Decide card; "a funny movie under 2 hours"
gave a pick with "You asked for funny, under 2 hours"; "something to cheer me up"
gave a funny pick; "a puzzle to keep me guessing" gave a gripping and
mind-bending pick; "what's the weather" gave the "couldn't work that out" line
and used no pick; a second request the same day opened the free-pick gate.
**Not run**: a real iPhone, VoiceOver, a Premium account (five picks), and proof
that the phone's own language model answered inside the simulator (the mood
question was run on the Mac's model with `node scripts/decide-from-text/try.mjs`).
The simulator's autocorrect rewrote some machine-typed words before submit; that
came from the test tool's typing speed, not the app.

**Since 28 Dec 2026** the field is a round button that floats over Home and For You
(`components/stageB/DescribeButton.tsx`): it drags, docks to the nearer side edge,
remembers its place, and a tap opens the typing sheet. The answers open on their own
screen (`app/(app)/describe.tsx`). Home no longer opens on full-screen Up next cards.
The paragraph below is the 18 Dec record.

**On Stage B's Home feed too (2026-12-18).** The same
reader sits in a glass field above the tab bar on every Home card
(`components/stageB/DescribeBar.tsx`), and the answers open as a third tab,
"Matches" (`components/stageB/DescribeMatchesStageB.tsx`; Figma "Proposal / Home feed ·
Describe it", approved 18 Dec 2026). It uses Decide's own picker and storage, so
a request made on Home is the one Decide shows and Free still gets one pick a
day. **Run in the iOS simulator against Staging (2026-12-18)** with the switch on
locally and the test account forced past setup: the field on the Up next card,
the keyboard with the three examples, "what's the weather" (the message, keyboard
stays up), "a funny movie under 2 hours" and "something scary" (a Matches card
with the reason and where to watch), a second request the same day (the free-pick
card with Upgrade to Premium), and the cross clearing the request and the tab.
**Not run**: a Premium account (five cards and the "Pick 1 of 5" line), Seen it
and Not for me, Dark, VoiceOver, a real iPhone.

### Ko-fi on iOS is an unresolved App Review question

The drawer's **Support Plot** row is the first outbound donation link in the
iOS app. Before an App Store submission, decide whether to remove it or gate it
in `lib/launchFeatures.ts`; Apple guideline 3.1.1's donation carve-outs are not
an obvious fit for a Ko-fi tip to an individual developer.

On 21 Dec 2026 the row was deleted from both apps. The question comes back
only if a Ko-fi link is added again.

## The app has now been run (2026-09-11)

For the first time, on a physical iPhone via an EAS `development` build. Before
that it had never executed at all, and `tsc --noEmit` plus ESLint were the
entire safety net under 25 mobile commits in 30 days.

The first run immediately justified itself, twice:

1. **It could not be built.** react-native had been bumped to 0.87.1 while Expo
   SDK 57 pins 0.86.3, so Expo's `ExpoReactNativeFactoryDelegate` no longer
   compiled. Nine packages were off the SDK's versions. `pnpm run mobile:deps`
   now guards this.
2. **The EPG was visibly broken.** The guide's ruler ScrollView was growing into
   the column's spare space, pushing the programme grid 355pt below the channel
   sidebar — the two panes ~7 rows out of alignment. Fixed in `GuideView.tsx`.

Neither was visible to a type check. Phases 0, 0a and 1 of
[the smoke checklist](../qa/mobile-device-smoke.md) are done; **Phases 2 to 7
are not**, so most of the app is still unverified at runtime. "It builds and the
Guide is correct" is not "it works".

**There is a working simulator on this machine as of 2026-09-14** — Xcode 26.6
and an iPhone 17 Pro on iOS 26.5, with the app built and driven on it. Earlier
revisions of this file said there was no Xcode at all; that is out of date.
Getting the simulator usable needed two fixes that no error message names, both
written up in [docs/ops/mobile-builds.md](../ops/mobile-builds.md) — read that
before debugging a simulator that lists no devices, or a `pod install` that dies
talking about Unicode.

**Xcode is still not the only path.** Plot is
enrolled in the Apple Developer Program (Individual, confirmed 2026-09-11), and
EAS builds on hosted macOS workers, so an `eas build --profile development`
puts a signed build on a real iPhone without Xcode existing locally. That is
the fastest route to a first run. See
[docs/ops/mobile-builds.md](../ops/mobile-builds.md) for the profiles and
[docs/qa/mobile-device-smoke.md](../qa/mobile-device-smoke.md) for what to
drive once it runs.

A mobile change is still static-only unless someone actually ran it. Say so
plainly rather than implying a change was seen working — the device loop now
exists, so "I could not check" is a choice rather than a constraint.

## ⚠️ What static checks do not catch

A stale `MOBILE_READY` set left the Upcoming tab **fully implemented and
unreachable** on `main` for several commits. The component, the render branch
and the filter wiring all landed; only the `['discover','new','guide']`
allow-list did not pick up `'releases'`, because a rebase merged that hunk in
favour of the other side. `tsc`, eslint and CI were all green — the tab was
simply never rendered.

Lessons:

- A feature-flag or allow-list set is exactly the kind of one-line gate that
  compiles perfectly while disabling the feature. After a rebase, re-read the
  gate, don't just re-run the build.
- That gate no longer exists: Home has no sub-tabs now (one feed, New Releases at
  `/(app)/new-releases`), so there is no `mobile:tabs` check. Reachability of each
  screen is covered by `docs/qa/mobile-device-smoke.md`.

## Environment notes

- **Worktrees + Metro.** Symlinking the root's `node_modules` into a worktree
  satisfies `tsc`/eslint but **not** Metro: it resolves symlinks to their real
  path, which sits outside `watchFolders`, so the bundle 404s on
  `expo-router/entry`. Temporarily appending the real checkout to
  `config.watchFolders` in `apps/mobile/metro.config.js` fixes it — keep that
  edit uncommitted. Probe the bundle at
  `/.expo/.virtual-metro-entry.bundle?platform=ios&dev=true&minify=false`;
  `/index.bundle` 404s for an unrelated reason and looks like a real failure.
- **Simulator input is in device POINTS** (440×956 on the 17 Pro Max) while
  screenshots come back ~2.1× larger. Passing screenshot pixels lands every tap
  in the top-left — on Discover that is the hero card, so it looks exactly like
  a frozen app. The status-bar clock keeps ticking regardless; it is drawn by
  the simulator, not the app, and proves nothing.
- **`pod install` after an Expo/RN bump** fails with "could not find compatible
  versions for pod ExpoFileSystem … differs from the version stored in
  Pods/Local Podspecs". `rm -rf ios/Pods ios/Podfile.lock && pod install`
  clears it; both paths are gitignored and untracked.
- Run `pod install` and `expo prebuild` with `LANG`/`LC_ALL` set to a UTF-8
  locale, or pod install fails while prebuild still exits 0.
