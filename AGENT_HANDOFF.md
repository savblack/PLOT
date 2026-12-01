# search-ranking

Status: paused (fix done and checked, waiting on Savannah to approve a pull request)
Owner: Claude Code session, for Savannah
Branch: agent/2026-12-01-search-ranking
Worktree: ~/Developer/PLOT-worktrees/2026-12-01-search-ranking
Latest pushed commit: fb93198a0 (plus this handoff update)
Updated: 2026-12-01

## In plain words

Searching "fast and furious" showed three silent films from the 1920s and 30s
and hid the 2001 film and the franchise. Search now ignores small words like
"the" and "and" when comparing titles, and lets well-known titles beat obscure
ones with the same name. The same search now shows the Fast & Furious
franchise first, then the 2001 film, Spy Racers and Tokyo Drift. Shared code,
so web and mobile both get it.

## Done

- `packages/core/search.js`: `titleMatchScore` gains a loose match that drops
  the/a/an/and (exact = 90, prefix = 65, not "strong"); `scoreSearchResult`
  adds `standingScore` (up to +24 from vote count on a log scale, -40 for
  titles under MIN_RATED_VOTES with popularity < 5). The franchise filter in
  `mergeSearchResults` uses the loose match too, so the collection row returns.
- Tests: `packages/core/tests/unit/search.test.js`,
  `apps/web/tests/unit/search.test.js`.

## Checks

- `pnpm run test:unit`: pass (0 failures).
- `pnpm run check`: pass.
- Live TMDB comparison, old vs new ranking, for 10 queries (dune, the office,
  lord of rings, batman, avatar, harry potter, the bear, office, star wars,
  spider man): better or unchanged. Known trade-off: "lord of rings" now leads
  with the 1978 animated "The Lord of the Rings" (exact title), the 2001 to
  2003 films follow.
- Not checked in the running app's search palette (needs a signed-in dev
  session); the ranking functions were run on live TMDB responses instead.

## Approvals

- Given: Savannah approved making the fix (2026-12-01).
- Still needed: her go-ahead to open the pull request.

## Next

Open a pull request from this branch once Savannah says so. Delete this file
in the last commit before merge.
