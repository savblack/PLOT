# Handoff: New Releases folded into For You

Status: active
Owner: Claude Code agent (spawned from thread thr_5sp6hf7a2j)
Branch: agent/2026-12-23-for-you-new
Worktree: ~/Developer/PLOT-worktrees/2026-12-23-for-you-new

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
- [ ] core rules + tests
- [ ] web
- [ ] iPhone
- [ ] removals
- [ ] checks, screenshots, PR

Last updated: 2026-12-24
