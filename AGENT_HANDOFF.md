# for-you-iphone: books, games and anime in iPhone For You

Status: active
Owner: Claude (subagent of the 23 Dec "finish website and app" thread)
Branch: agent/2026-12-23-for-you-iphone (stacked on agent/2026-12-23-for-you-media #2114, merged with agent/2026-12-23-media-home-iphone #2113)
Worktree: ~/Developer/PLOT-worktrees/2026-12-23-for-you-iphone
Updated: 2026-12-23

## Goal
iPhone For You deals the same books, games and anime picks as web (#2114),
with Books and Games chips, catalog covers, kind wording, and a Premium lock
shown only where usePremiumCheckout().allowed (US storefront).

## Done
ForYouStageB.tsx (media library + access into useForYou, lock action, upgrade
sheet reason allMedia, catalog items open /(app)/media/[id], no share for
catalog picks), FeedCard.tsx (spark action icon).

## Checks
pnpm run check pass; test:unit web 795 / core 2257 pass, scripts
titlePageIndexWrite fails 1 (fails on main too); copy:check, core:check,
mobile typecheck pass. Not run on the simulator (not allowed for this task).

## Next
Owner to try on a device after #2109 is deployed; delete this file before ready.
