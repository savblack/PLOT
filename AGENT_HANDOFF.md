# Hide movie and TV buttons for an account that keeps Books or Games

**In plain words:** once someone on the free plan has picked Books or Games, the
website and the iPhone app stop showing movie and TV buttons the database would
refuse (save, favourite, rate, mark watched, add to list, import). Buttons that
remove something stay. Nothing changes today, because books and games are still
switched off. Savannah has two small decisions listed under "Open questions".

- Status: finished, pull request open, NOT to be merged without Savannah's yes.
- Owner: Claude Code (bb thread thr_bcnve4rmvf). Last updated 2026-12-13.
- Branch: `agent/2026-12-13-screen-read-only-controls`, from `origin/main` f9946c1e0.
- Worktree: bb-managed, `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_bcnve4rmvf-1/PLOT`.

## Done

- `screenReadOnly(access)` in `packages/core/freeType.js` (true only for someone who
  picked Books or Games; not for someone who has not answered yet).
- Web: `screenReadOnly` on the app context (`apps/web/src/App.jsx`), read by the title
  panel, cards, Library, calendar, search, import and Settings sources.
- iPhone: `screenReadOnly` on `AppDataContext`, read by the same surfaces.
- The title panel says `FREE_PLAN.readOnly.screen` once.

## Checks passed

`pnpm run check`; core unit 1784; web unit 754; mobile typecheck; `copy:check`;
`core:check`; Playwright `tests/smoke/media-item.spec.js` 11 pass (new `?screen=1` case).

## Not checked

- Nothing opened on an iPhone or simulator. The web title panel, Library, import and
  Settings changes are covered by lint and build only, not by a browser test.
- Not covered: onboarding, the Trakt/Simkl/TMDB callback pages, `SavePage`, the
  keep/skip buttons on a pending tracked watch in Settings sources. A save there is
  refused by the database and explains itself.

## Open questions for Savannah

1. Undo is hidden for these accounts (putting a title back is an add, which is refused),
   so removing a movie or show cannot be taken back until they go Premium.
2. Two empty-list messages on iPhone still say "Tap + to add one" and "Heart any title"
   with no + or heart to tap. Fixing them needs new wording.

## Next action

Wait for Savannah's yes to merge. Delete this file in the last commit before merge.
