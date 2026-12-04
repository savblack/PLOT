# storybook-scope-mobile-website

Status: active
Branch: agent/2026-12-04-storybook-scope-mobile-website
Worktree: ~/Developer/PLOT-worktrees/2026-12-04-storybook-scope-mobile-website
Updated: 2026-12-04

## What this is

The same Storybook tidy-up PR 1880 did for the web app, now for the mobile and
marketing-site Storybooks: static pictures of things that now live in Figma are
removed, and the stories that stay link to their Figma component.

## Done

- Removed: mobile ShareCardView; website Tokens, Footer, Navigation (and the
  swatch helper stylesheet only Tokens used).
- Kept and linked to Figma: mobile TitleFootBar, UpgradeSheet, PlotLoader
  (Figma name Spinner); website Buttons (Figma name Button).
- Kept without a link (no Figma component yet): mobile PrivateNote,
  CuratedLists, BroadcastGuideSetup; website Content catalog.
- Checks passed: pnpm run check, mobile typecheck, ciTier test, both
  build-storybook runs.

## Next

Open the PR. Do not merge unless Savannah asks.
