# Handoff: New Releases folded into For You

Status: active
Owner: Claude Code agent (spawned from thread thr_5sp6hf7a2j)
Branch: agent/2026-12-23-for-you-new
Worktree: ~/Developer/PLOT-worktrees/2026-12-23-for-you-new
Latest pushed commit: 2cbebdb62 (checkpoint)

## Goal
Bring the switched-off New Releases page into For You as a "New" chip on web and
iPhone, built on TMDB calls the app already makes (no Supabase load), then remove
the dead New Releases page code. /new-releases (web) and the iPhone route open
For You with New selected.

## Decisions
- Chip is "New": a one-word chip reads like the others (All, Movies, TV, Anime, Books, Games).
- New covers movies and shows (anime from TMDB included). Books and games have no
  cheap release-date source without new server calls.
- Source: tmdb.getRecentReleases(30), three TMDB requests, only when New is opened.
- One event: for_you_filter_changed (filter).

## Progress
- [x] core rules + tests (forYou.js buildForYouNewCards, forYouFilterFrom; useForYou)
- [x] web (chip, redirect, story + interaction test)
- [x] iPhone (redirect, for-you param, loading state; old screen code removed)
- [x] removals (switch, nav item, icons, page, hook, copy, CSS)
- [x] screenshots before (4) and after (1440/390 light, 1440 dark so far)
- [ ] full checks, PR, delete test account plot-test+fynew12231@theplot.tv

Last updated: 2026-12-24
