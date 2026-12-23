# media-home-core: books, games and anime on Home (core rules)

Status: active
Owner: Claude (subagent of the 23 Dec "finish website and app" thread)
Branch: agent/2026-12-23-media-home-core
Worktree: ~/Developer/PLOT-worktrees/2026-12-23-media-home-core
Updated: 2026-12-23

## Goal
Phase 2 of /Users/savannahblack/.bb/thread-storage/thr_5sp6hf7a2j/books-games-home-proposal.md:
core rules for one mixed Up next shelf, saved books/games in Out this week,
the `mediaCount` signal for the "Add a book or game" tip, a shared library
read, and Books/Games chips for Search (SEARCH_MEDIA_KINDS).

## Owner decisions (23 Dec 2026)
One mixed Up next shelf; one Anime filter for TMDB anime and AniList; no
welcome line on Home (changed: no body copy around the greeting).

## Done
- packages/core/mediaLibrary.js: loadMediaLibraryShared + forgetMediaLibrary (forgotten on writes).
- packages/core/useMediaLibrary.js: optional userId shares the read.
- packages/core/homeStageB.js: homeMediaUpNext, homeUpNextMixed, homeMediaReleases, mergeReleases, homeMediaCount.
- packages/core/searchStageB.js: SEARCH_MEDIA_KINDS, searchRowChip, searchKindFromParam, searchKindHasTrending.
- Tests: homeStageBMedia.test.js, mediaLibrary.test.js, searchStageB.test.js.

## Checks
pnpm run check (pass), core unit tests 2220 pass, copy:check, core:check, mobile typecheck, edge:check (pass).

## Next
Web PR and iPhone PR stack on this branch.
