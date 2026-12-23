# media-home-web: books, games and anime on web Home and Search

Status: active
Owner: Claude (subagent of the 23 Dec "finish website and app" thread)
Branch: agent/2026-12-23-media-home-web (stacked on agent/2026-12-23-media-home-core, #2110)
Worktree: ~/Developer/PLOT-worktrees/2026-12-23-media-home-web
Updated: 2026-12-23

## Goal
Phase 3 of the books/games proposal on web: one mixed Up next shelf, saved
books and games in Out this week, `mediaCount` for the "Add a book or game"
tip (opens Search on Books, or Games when only games are kept), and Books and
Games chips on Search.

## Done
HomeStageB.jsx, HomeStageBView.jsx, AppHintCard.jsx, SearchStageB.jsx,
SearchStageBView.jsx (+css), LibraryStageB.jsx (shared read), core icons
book and game, stories (MixedUpNext, BooksAndGamesChips).

## Checks
pnpm run check pass; storybook tests for Home, Search, AppHintCard, Library pass;
web and core unit tests pass; scripts/tests/titlePageIndexWrite.test.mjs fails
on main too (pre-existing, not this change); copy:check, core:check, mobile typecheck pass.

## Next
Before/after screenshots from a signed-in Staging session; delete this file before ready.
