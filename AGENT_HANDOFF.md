# Handoff: two iPhone faults found in the Expo 58 test pass

Status: paused (Claude, bb thread thr_htbged7tdn). Last updated 2027-01-02 17:15 AEDT.

## In everyday words

Two things were broken in the app before the Expo upgrade and turned up while
testing it. On Home, ticking a movie in Up next saved it as watched but left it
in the list, so the tick looked dead (the website had the same gap). And after
pressing Share on a share card and closing Apple's share sheet, the iPhone app
stopped answering taps until it was restarted. This branch fixes both. Savannah
asked for the follow-ups on 2027-01-02.

## Goal

- SUH-718: a movie ticked in Home's Up next leaves Up next, on iPhone and web.
- SUH-719: the app keeps answering touches after a share card's share sheet is closed.

## Branch and worktree

- Branch `agent/2027-01-02-up-next-and-share-card`, from `origin/main` at `69106dee0`.
- Worktree: the bb thread's own
  (`~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_htbged7tdn-1/PLOT`).

## Done

- SUH-718: `markRow` in both `HomeStageB` files now marks a movie through core's
  `markMediaAsWatched`, the routine the title page uses, so the movie is logged
  and taken off Saved. Before, it only called `history.logWatched`.
- SUH-719: `ShareCardStageB` ignores a close while a share or save is running.
  Theory: the tap that closes the system share sheet also reaches the sheet's
  backdrop or Cancel, and closing the React Native modal underneath a presented
  system sheet leaves the app deaf to touch. Not yet proven on screen.

## Checks

- Passed: mobile `tsc --noEmit`, `pnpm run check`, `pnpm run test:unit` (one
  test needs Postgres shared memory and only passes outside the agent sandbox).
- Passed: a Release build of this branch for the simulator (Xcode 27.2).
- **Not done: neither fix has been seen on screen.** The Mac's load average was
  between 100 and 330 from other work on 2 Jan, a single tap took 20 to 70
  seconds, and taps and typed characters were dropped. Sign-in got as far as
  the "Verify you are human" box and no further.

## Next action

When the Mac is quiet, install the built app on a new simulator without
rebuilding (`xcrun simctl install <udid>
/Volumes/LaCie/Xcode/DerivedData/Plot-bjhjmglgsugqurgtujdyjpfglpio/Build/Products/Release-iphonesimulator/Plot.app`,
valid while this branch's mobile code is unchanged), sign in as
`plot-test+sdk58a@theplot.tv` (Staging; reset its password if needed), then:

1. Home: tick a movie in Up next. It should leave the list.
2. Profile, Insights, Share a card, Share, tap outside the system share sheet.
   The card sheet should still be there, and Cancel, then the tabs, should work.

Then mark the pull request ready, and delete the test account and that
DerivedData folder.

## Approvals

- Given: merge #2236 and do the follow-ups (Savannah, 2027-01-02).
- Still needed: merge of this branch's pull request.
