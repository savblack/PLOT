# media-home-iphone: books, games and anime on iPhone Home and Search

Status: active
Owner: Claude (subagent of the 23 Dec "finish website and app" thread)
Branch: agent/2026-12-23-media-home-iphone (stacked on agent/2026-12-23-media-home-core, #2110)
Worktree: ~/Developer/PLOT-worktrees/2026-12-23-media-home-iphone
Updated: 2026-12-23

## Goal
Phase 4 on iPhone: one mixed Up next shelf on the Home page, saved books and
games in Out this week, Books and Games chips on Search (`?kind=` opens one).

## Done
HomeStageB.tsx, HomeShelvesStageB.tsx (type only), LibraryStageB.tsx (shared read), SearchStageB.tsx.

## Checks
pnpm run check pass, mobile typecheck 0 errors, core tests pass, copy:check, core:check pass.
Not run on the simulator (not available to this agent): to be checked separately.

## Next
Simulator check by Savannah's simulator pass; delete this file before ready.
