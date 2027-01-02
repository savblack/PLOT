# Handoff: two iPhone faults found in the Expo 58 test pass

Status: active (Claude, bb thread thr_htbged7tdn). Last updated 2027-01-02 02:20 AEDT.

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

- Passed: mobile `tsc --noEmit`.
- Pending: `pnpm run check`, `pnpm run test:unit`, and both fixes seen on a
  simulator (Release build, Staging, test account `plot-test+sdk58a@theplot.tv`).

## Next action

Finish the Release build, confirm both fixes on screen, then open a pull
request. After that, delete the Staging test account and its rows.

## Approvals

- Given: merge #2236 and do the follow-ups (Savannah, 2027-01-02).
- Still needed: merge of this branch's pull request.
