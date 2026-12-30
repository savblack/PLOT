# Handoff: homepage hero design annotations

**In everyday words:** the three notes on the Figma homepage hero were worked through. On the live homepage, each poster in the hero now shows its title underneath, and the old fallback hero's pink button says "Create a free account" ("Sign up free" on phones) instead of "Start tracking". The Figma file's wording was updated to "Your personal media library". Nothing is merged or live yet. Savannah needs to say whether to open the pull request.

- Status: paused (work finished, no pull request opened)
- Goal: implement the annotations on Figma node 226:568 (Plot design system, page Website) and update Figma wording to the 30 Dec 2026 rebrand
- Owner: Claude Code (bb thread thr_q4i6fyj7ax)
- Branch: bb/implement-design-annotations-thr_q4i6fyj7ax
- Worktree: ~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_q4i6fyj7ax-1/PLOT
- Last updated: 2026-12-30

## Done
- Annotation 1 (headline): no code change. "Track everything you watch, read and play" is superseded by the rebrand headline already live.
- Annotation 2 (button): `apps/website/index.html` fallback hero (`?try=0`) label; catalog in `apps/website/copy/index.js`. The default hero already says "Search" with a line explaining sign-up.
- Annotation 3 (cover row): `.shelf-title` under each hero poster, filled from the same TMDB response as the poster; "+ Add" moved up so it stays on the poster.
- `pnpm run csp` regenerated `_headers` and `csp.generated.js` (inline script changed).
- Figma text edits: hero 226:579/580/611, footer 165:8 and 369:1013, What's On about card 170:173 and 174:535, sign-up line and "Everything you watch, read and play." on Screens and Screens (Light), cover description 22:6.

## Checks
- `pnpm run check`: pass. `csp:check`, `copy:check`: pass.
- `pnpm run test:unit`: 866 + 2430 pass; 158/159 in the third suite. The one failure (`scripts/tests/titlePageIndexWrite.test.mjs`) could not start its local Postgres inside the agent sandbox; rerun outside it.
- Browser check on a plain static server at 1440 and 390 wide, `?try=1` and `?try=0`. The live poster swap from `/api/discover` was not exercised (static server); the fallback posters were.

## Next action
- Open a draft pull request if Savannah wants it; check the hero in the Cloudflare preview with live posters.

## Not done, for Savannah to decide
- "Start tracking" is still the label in the footer and on other pages.
- Figma annotation 1 still suggests the old headline; left as written.
- Figma still shows audiobook screens and labels in app designs and lower concept sections.
