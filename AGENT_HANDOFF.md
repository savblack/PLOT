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

## Done (type check, lint, unit tests, copy check and `pnpm run check` pass; NOT run on a simulator)

- Title page: Watch status menu (system action sheet), status changeable after picking, no bookmark on Want to watch, bigger stars, review and note buttons and boxes, new section order. Rule in `packages/core/titleStageB.js` (`titleStatusChoices`), tested.
- Feedback: every new save shows "Saved to Want to watch" (one seam, `apps/mobile/lib/configureCore.ts`), status moves and a saved review confirm too. `NoticeToast` redrawn on glass with a tick.
- For You and Home feed cards (`FeedCard.tsx`): the card follows the finger and slides to the next; pull down on the first For You pick for new picks (`refresh` in `useForYou.js`, event `for_you_refreshed`); the tabs strip no longer opens the title; describe box as wide as the tab bar.
- Home: "Global Top 20 / This week worldwide" (shared wording, so web's Home says it too), On this day moved above it with no Details button, no Movie/TV corner tag on posters, Top 10 platform marks are rounded squares, TV/Movies switch redrawn.
- Bookmark is the one save icon (was a plus on Home posters, the day sheet and onboarding picks).
- Share wording says "Plot" in sentences (`copy/sharing.js`, `copy/settingsView.js`).
- Liquid Glass through one component (`GlassSurface.tsx`): tab bar, describe box, both toasts, round buttons and pills on artwork. Design rule updated in `docs/design/shared-design-system.md`.
- Calendar: a dot under days with a release, a ring on the tapped day, a Today button on other months, one tag per row, rows flush with the heading.

## Waiting on Savannah

- **Simulator run: she said "not now" (26 Dec 2026).** Two Dayzie simulators were running on the Mac. Until it is run, nothing above has been seen on a screen, and there are no before and after pictures. Ask again before starting one.
- **First onboarding screen (she means both "Create your account" and "Pick 5") and Settings:** not started. They need the simulator to judge by eye. The sign-up screen is also step 7 of `docs/ops/iphone-system-ui-plan.md` ("rebuilt once, in the system style"), so a redesign there is that step.
- **The tagline** ("Your go-to guide to the plots that make us feel something, across movies, TV, books and games."): the nearest line today is the sign-up screen's "Keep track of everything you watch, read, play and listen to." (`AUTH_PAGE.subheading.signup`, shared with web). Not changed; she has not said where it goes.
- **Share card wordmark:** the card's foot draws lowercase "plot" as the logo. Left as is (the brand rule keeps the logo lowercase); only sentences were changed. Confirm if she wants the card's mark capitalised too.
- **Vertical trailers in For You:** not built. Needs a source for studio Shorts or TikTok cuts (TMDB lists YouTube trailers with no orientation), and a check of YouTube's player terms on autoplay and cropping.

## Next action

Get Savannah's OK for a simulator run, then: run the changed screens against Staging, take before and after pictures, and do onboarding and Settings.

## Checks

- `pnpm run check`: pass. `pnpm --filter @plot/mobile run typecheck`: pass. ESLint (mobile): 0 errors, no new warnings.
- `node --test packages/core/tests/unit/*.test.js`: 2371 pass. `pnpm run copy:check`: pass.
- `pnpm run test:unit`: pass except `scripts/tests/titlePageIndexWrite.test.mjs`, which starts a local Postgres the sandbox refuses (unrelated to this branch).
