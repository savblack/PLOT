# Remove all loading screens

**In plain words:** Plot no longer draws anything while it waits for content, on the web app
or the iPhone app. The wordmark loader, the spinners and the grey placeholder shapes are
gone; the background shows and the page appears when it is ready. A button you just pressed
still shows it is working. Savannah asked for this on 1 Jan 2027 ("get rid of ALL loading
screens"). After that she asked for shorter waits, and then for the library to be kept on the device so
a return visit shows it at once. All three are in this branch. Nothing is merged; a draft
pull request is open for her to look at.

- **Status:** paused, work finished and checked, draft pull request #2240 open (https://github.com/savblack/PLOT/pull/2240)
- **Owner:** Claude (bb thread thr_7j63ybf2gk)
- **Branch:** `bb/remove-all-loading-screens-thr_7j63ybf2gk`
- **Worktree:** a bb harness worktree under `~/.bb/plugins/environment-git-worktree/`, outside
  the main checkout (not nested), not under `../PLOT-worktrees/`
- **Last updated:** 2027-01-01

## Done

- Web: `apps/web/src/components/Waiting.jsx` replaces `LoadingSpinner`, `ListsLoading`,
  `StateStageBSkeleton` and every per-screen skeleton. It holds the space and carries
  `role="status"` with the loading label, and draws nothing.
- Web first paint: `apps/web/index.html` no longer carries the wordmark, only the theme
  background. `scripts/build-tokens.mjs` generates one line per theme instead of three.
- Web gates (`router.jsx`, `ProtectedRoute.jsx`, `RootRoute.jsx`, `App.jsx`, `SavePage.jsx`)
  show the background only.
- iPhone: `apps/mobile/components/Loader.tsx` became `Waiting.tsx` (blank, same space,
  VoiceOver label). Start-up in `app/_layout.tsx` shows the themed background.
  `packages/ui/PlotLoader.native.tsx` is deleted (nothing used it any more).
- Rule written down in `docs/design/shared-design-system.md` ("No loading screens").
- Guard: `apps/web/tests/unit/initialPaint.test.js` fails if the document or the gates draw
  a loader again.

## Shorter waits (second ask, 1 Jan 2027: "make the app wait shorter")

- Web: a browser that is already signed in now asks for the sign-in check, the app and the
  page at the same time, as soon as the router file runs (`apps/web/src/router.jsx`,
  `preloadSignedInStart` in `apps/web/src/routeChunks.js`). They used to arrive one after
  another. Measured in Chromium with every script held back 400 ms: all three are requested
  within 10 ms of each other; queued, the last one started about 800 ms later. A signed-out
  browser still fetches none of the app. Guard: `apps/web/tests/unit/signedInStart.test.js`.
- iPhone start-up: the phone remembers that an account finished setup
  (`apps/mobile/lib/bootProfile.ts`), so the next open shows the app at once and re-reads the
  profile behind it (`apps/mobile/app/_layout.tsx`). Same rule as web's cached profile. Only a
  finished account is remembered; signing out forgets it.
- iPhone Home: the profile and the six shelf requests go out together instead of the profile
  first (`apps/mobile/app/(app)/index.tsx`).
- Correction: that iPhone Home change is in the old Home, which is not the one people see
  (`STAGE_B_IPHONE_ENABLED` is on, so `HomeStageB` is shown). It is harmless and changes
  nothing a person sees.

## Library kept on the device (third ask, 1 Jan 2027: "do all of these")

- `packages/core/deviceSnapshot.js` keeps the last copy of a person's library on their device
  and the hooks show it at once, then replace it with what the server says. Covered:
  watchlist, watching, history, custom and shared lists, favorites, top lists, Home setup
  alerts, the media library and (web) reminders. Private notes are left out on purpose.
- Storage is passed in by each app (`config.snapshotStorage`): the browser's local storage
  on web (`apps/web/src/utils/snapshotStorage.js`), AsyncStorage on iPhone
  (`apps/mobile/lib/configureCore.ts`). The copy is kept per account, is ignored after 30
  days or above 1.5 million characters, and is removed on sign-out
  (`sessionCache.js` on web, `app/_layout.tsx` on iPhone).
- `snapshotStorage` is in the config typedef only, not in `defaults`: the defaults are bundled
  into the import engine and adding a key fails `build-import-engine --check`.
- iPhone reads the copy before the first screen (`hydrateSnapshots` in `app/_layout.tsx`) and
  the signed-in person is known on the first render (`initialUser` in `AppDataContext.tsx`,
  `useCurrentUser.ts`).
- Watchlist in one trip: `readMyList` in `packages/core/listReads.js` reads the items with the
  list id remembered on the device while it confirms the id, instead of one after the other.
- Custom lists: item reads go out eight at a time instead of one by one
  (`packages/core/useCustomLists.js`).
- Privacy policy says so, in both copies (`apps/website/privacy.html`,
  `apps/web/src/pages/PrivacyPage.jsx`), dated January 2027. Savannah should read that sentence.
- Tests: `packages/core/tests/unit/deviceSnapshot.test.js`, `readMyList.test.js`, additions to
  `historyStore.test.js`, and a browser test `apps/web/tests/smoke/device-copy.spec.js` (a
  second visit shows the library while the server is held back; sign-out removes the copy;
  another account never sees it).
- Known small edge: a History screen still open at the moment of sign-out can store an empty
  history copy for that account. The next sign-in replaces it with the server's answer.

## Kept on purpose

A control that was just pressed still shows it is working: the sign-in and reset-password
buttons, Smart list "Load more", an episode tick, a running import (row spinner, Home card,
Settings source chip), the username check in Edit profile, and iPhone `Button busy`.
Import steps that wait say so in words ("Connecting…") with no spinner.

## Checks

- `pnpm run lint`: 0 errors (127 warnings, the existing mobile backlog)
- `pnpm run build`, `pnpm run bundle:check`: pass
- `pnpm --filter @plot/mobile run typecheck`: pass
- `pnpm run test:unit`: web 874/874 and core 2488/2488 pass. One script test,
  `scripts/tests/titlePageIndexWrite.test.mjs`, could not start its local Postgres inside
  the agent sandbox (`shmget: Operation not permitted`). It does not touch this change.
  Re-run it outside the sandbox before merge.
- `pnpm run test:smoke`: 149 passed, 1 skipped (re-run after the on-device copy)
- `pnpm run test-storybook:web`: 173 passed (re-run after the on-device copy)
- `tokens:check`, `copy:check`, `csp:check`, `core:check`: pass

## Run in a browser and a simulator (1 to 2 Jan 2027)

- Web, real Chromium, this branch's build served locally against Staging as the dedicated
  test account (the Cloudflare preview sits behind Cloudflare Access): no loader on Home,
  Library, History or Calendar; with the server held 6 s a return visit had drawn by 0.7 s
  from the copy, and a visit with no copy stayed blank for the 6 s.
- iPhone simulator (iPhone 17 Pro, iOS 27.0), development build of this branch: Home and
  Library draw; after closing the app and renaming a title in the stored watchlist copy, the
  first draw listed the renamed title and the server's answer replaced it 4 s later.
- iPhone sign out, same kind of build, dedicated test account: before, the phone held seven
  `plot-snapshot` copies, `plot_boot_profile` and the session; after Settings > Sign out, all
  of those were gone and the sign-in screen showed.
- A Release build of this branch compiles (0 errors) and opens to the sign-in screen. It was
  not signed in: the screen shows Cloudflare's "Verify you are human", which an agent must not
  tick, and a Release build deletes a hand-placed session by design. So a true cold start of
  a signed-in Release build has still not been timed.
- Not on a physical phone.
- Noticed, older than this branch: sign out leaves `plot:home-recs`, `plot.forYou.catalogPicks`
  and `plot:person-alerts` for that account in the phone's storage.

## Next action

Savannah looks at the draft pull request's Cloudflare preview and reads the new privacy
sentence. The iPhone changes ran in a simulator (above), not on a physical phone. Re-run
`scripts/tests/titlePageIndexWrite.test.mjs` outside the sandbox. Delete this file in the
last push before merge.

## Approvals

- Given: remove all loading screens; shorter waits; keep the library on the device, watchlist
  in one trip, open a draft pull request (all 1 Jan 2027).
- Still needed: marking the pull request ready, and merging.
