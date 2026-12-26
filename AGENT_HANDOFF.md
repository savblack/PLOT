# Handoff: iPhone app fixes from Savannah's walk-through (26 Dec 2026)

**In plain words:** Savannah went through the iPhone app and listed 29 things to fix. This branch works through them. Nothing here is merged or in a build yet; it reaches a phone only through a new App Store build.

- Status: active
- Owner: Claude Code (bb thread thr_d8aek5989c)
- Branch: `bb/mobile-app-ui-and-feature-refinements-thr_d8aek5989c` (a bb-managed worktree, outside the main checkout)
- Last updated: 2026-12-26

## Savannah's answers (26 Dec 2026)

- Dropped, already fixed in the latest build: the Decide limit, "bring back trailers", both search items (Blade Runner 2049 and The Green Mile for "shows like Sex and the City").
- Watch status: a movie only had "I've watched". It should be a "Watch status" button with choices, Didn't finish above all, and changeable afterwards.
- Glass: Apple's own Liquid Glass.
- Vertical video in For You: trailers autoplaying, ideally a studio's own YouTube Short or TikTok cut. Paid ads later, not now.
- The five "needs work" items (first onboarding screen, Settings, Calendar, Write a review, Top 10 TV/Movies switch): use judgment, show before and after.
- The tagline line: she forgot what it was for and asked whether the app says anything like it today.

## Done so far (type check, lint, unit tests and copy check pass; not yet run on a simulator)

- Title page: Watch status menu (system action sheet), status changeable after picking, no bookmark on Want to watch, bigger stars, review and note buttons and boxes, new section order. Rule in `packages/core/titleStageB.js` (`titleStatusChoices`), tested.
- Feedback: every new save shows "Saved to Want to watch" (one seam, `apps/mobile/lib/configureCore.ts`), status moves and a saved review confirm too. `NoticeToast` redrawn on glass with a tick.
- For You and Home feed cards: the card follows the finger and slides to the next; pull down on the first For You pick for new picks (`refresh` in `useForYou.js`, event `for_you_refreshed`); the tabs strip no longer opens the title; describe box as wide as the tab bar.
- Home: "Global Top 20 / This week worldwide", On this day moved above it with no Details button, no Movie/TV corner tag on posters, Top 10 platform marks are rounded squares, TV/Movies switch redrawn.
- Bookmark is the one save icon (was a plus on Home posters, the day sheet and onboarding picks).
- Share wording says "Plot" in sentences.

## Next

- Liquid Glass on the tab bar, describe box, toasts and round buttons over artwork.
- First onboarding screen, Settings, Calendar.
- Run it in the simulator and take before and after pictures.
- Answer the tagline question; report on vertical trailers.

## Checks

- `pnpm --filter @plot/mobile run typecheck`: pass. ESLint on changed files: no new warnings.
- `pnpm run test:unit`: pass except `scripts/tests/titlePageIndexWrite.test.mjs`, which starts a local Postgres the sandbox refuses (unrelated to this branch).
- `pnpm run copy:check`: pass. `pnpm run check`: not run yet.
