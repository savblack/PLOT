# for-you-media: books, games and anime in For You and the Home pick (web)

Status: active
Owner: Claude (subagent of the 23 Dec "finish website and app" thread)
Branch: agent/2026-12-23-for-you-media (stacked on agent/2026-12-23-media-home-web, #2112)
Worktree: ~/Developer/PLOT-worktrees/2026-12-23-for-you-media
Updated: 2026-12-23

## Goal
Phase 5 of the books/games proposal on web: For You deals books, games and
anime picks from catalog-search `picks` mode (#2109) alongside movies and TV,
with Books and Games chips; Home's For You card mixes them in too. Free
accounts see picks outside their plan with a calm Premium button that opens
the allMedia upgrade sheet (premium_gate_hit / premium_gate_viewed, feature
all_media). One catalog call per device per day, kept in local storage.

## Done
core: catalogPicks.js, useCatalogPicks.js, loadCatalogPicks, forYou.js
(buildForYouDeck, reasonText, book/game filters), useForYou (catalog saves),
copy (forYou, plansPage allMedia), upgradeSheet all_media.
web: ForYouView/ForYouStageB (lock, catalog covers, chips), HomeStageB(View)
(mixed pick + lock), stories LockedBook, LockedPickOpensPremium, LockedCatalogPick.
mobile: ForYouStageB keeps its three chips and uses reasonText (type fix only).

## Checks
pnpm run check pass; test:unit web 795 pass, core 2257 pass, scripts
titlePageIndexWrite fails 1 (fails on main too); copy:check, core:check,
mobile typecheck pass; storybook ForYou/Home/Search 27 pass.

## Blockers
Needs #2109 deployed (catalog-search picks mode) for real picks; until then
the call fails quietly and For You shows movies and TV only.

## Next
iPhone For You PR; screenshots; delete this file before ready.
