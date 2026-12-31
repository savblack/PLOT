# Handoff: homepage hero design annotations

**In everyday words:** the three notes on the Figma homepage hero were worked through. On the live homepage, each poster in the hero now shows its title underneath, and the old fallback hero's pink button says "Create a free account" ("Sign up free" on phones) instead of "Start tracking". The Figma file's wording was updated to "Your personal media library". Nothing is merged or live yet. Savannah needs to say whether to open the pull request.

- Status: paused (draft pull request #2216 open, not marked ready, not merged)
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
- Decided 2026-12-30 (Savannah): audiobook wording in the Figma designs stays, because audiobooks are being worked on. Nothing to do.

## Second pass, 2026-12-30: every annotation on the Figma "Website" page (38)

**In everyday words:** all 38 notes on the Website page were checked against the live site. Most were already handled, in the live site or in the design. Two more small site changes were made: the footer links are easier to tap on phones, and the release-dates line now says Plot notifies you on the day. 34 notes were removed from Figma; 4 are left for Savannah.

- Site: `apps/website/_partials/footer.css` (44px tap targets on touch for footer and legal links, regenerated with `pnpm run footer` into every page and both `footer.generated.ts`), `apps/website/index.html` and `copy/index.js` ("Plot notifies you the day it's out"; the in-app alert is `movie-release-notifications`).
- Figma text: homepage mock button "Search" (176:796), footer button 14px (165:10), trial and free-plan wording (226:864, 226:815), privacy cookies paragraph matched to live (172:596).
- Checks: `pnpm run check`, `footer:check`, `csp:check` pass; `pnpm run edge:check` pass (38 functions, run outside the sandbox because it writes to /tmp).
- Merging redeploys `title-page` and `marketing-feed` (their footer copies changed). Watch the Supabase deploy run.

Annotations left in Figma, each needs Savannah:
- 170:274 TV page providers: should "Watch on <service>" be the main action over "Save to your Plot"?
- 172:596 Privacy: a legal read of the analytics wording.
- 174:408 What's On: the mock's sample dates look stale; the live feed is automatic.
- 226:693 "Also as" tiles: needs real cover art.

## 2026-12-31

- Draft pull request: https://github.com/savblack/PLOT/pull/2216 (Savannah said yes to opening it; no approval to merge).
- With her yes, removed the TV page (170:274), Privacy (172:596) and What's On (174:408) notes in Figma. The live feed is newest first (`marketing-feed` orders by `scheduled_for` descending). The "Also as" tiles note (226:693) stays until there is cover art.
- Savannah ran a second review that added 48 notes to the Figma Website page, and asked for them to be worked through. Done: 33 removed (already true on the live site, or fixed below), 16 left.
- Site fixes from that pass: homepage Premium line shows the $24 yearly charge; pricing says what happens after the 14 days beside the plan buttons, and its comparison ticks read "Included" to screen readers; About overview names the free choice; Support links say "Community Standards", has jump links to the three urgent answers and linked email fallbacks; Community has jump links to Reporting and Blocking; email addresses on Community, Privacy and Terms are links (no wording changed); homepage search says so when the search itself fails; the analytics on/off status is announced.
- Checks: `pnpm run check`, `csp:check`, `footer:check`, `copy:check` pass. Browser: pricing at 320px in both billing states (no sideways scroll), support jump links, homepage price line.
- Notes left in Figma (16): two ask for design documentation (163:108, 163:116); seven are about concept pages that are not built (226:580, 226:686, 226:693, 226:783, 532:921, 226:812, 533:914); the rest need a decision or a test on real accounts and devices (171:240, 300:779, 300:830, 301:661, 327:702, 328:685, 328:766).
- Open question for Savannah: does "Go Premium" start the same no-card 14 days as "Start tracking"? The pricing note asked the page to say so; left unsaid because it was not verified.
- Next action: before merge run `gh pr ready 2216` once and remove this file in the last push.
