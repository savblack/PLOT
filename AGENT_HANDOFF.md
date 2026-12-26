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

## Added after Savannah's second reply (26 Dec 2026)

- Share card foot says "Plot" on both apps (`SHARE_CARDS.brand`; web's `ShareCard.jsx`, iPhone's `ShareCardView.tsx`). The large faint logo behind the card is unchanged.
- Link previews say "Plot": `supabase/functions/og-card/index.ts`, `functions/save.js`, `functions/list/[id].js`, `functions/u/[username].js`. She approved this knowing it deploys to production on merge.
- Haptic taps (`expo-haptics` ~57.0.3, a new native package, so it needs a new build): `apps/mobile/lib/feedback.ts`. A "done" tap on saves, status changes and a saved review; a light tap on a star and on pull to refresh.
- Vertical trailers: researched, not built. Findings were given to Savannah in chat. In short: TMDB has no orientation field; YouTube forbids drawing anything over its player and allows one autoplaying player at a time, so a TikTok-style feed over YouTube embeds is out; TikTok's player can embed a known post but has no way to find a studio's clip for a title. The compliant route is getting vertical files from studios or a licensed trailer supplier.

## Trailer trial on For You (26 Dec 2026, Savannah: "build a lightweight version so I can see it before committing")

- Off by default: `FOR_YOU_TRAILERS_ENABLED` in `apps/mobile/lib/launchFeatures.ts`, on only when a build sets `EXPO_PUBLIC_FOR_YOU_TRAILERS=true`.
- A pick with a trailer plays it muted in a 16:9 frame under the tabs (`media` on `FeedCard.tsx`, `FeedTrailer` in `ForYouStageB.tsx`, `muted` on `TrailerPlayer.tsx`). Nothing is drawn over YouTube's player, only the pick on screen has one, and it waits 700ms so fast swipes do not start one per card.
- Known limits: phones under 780pt tall get no trailer (the frame would meet the action rail); a swipe that starts on the player goes to the player, not the card; no analytics event yet. Not run on a device.

## Waiting on Savannah

- **Simulator run: she said "not now" (26 Dec 2026).** Two Dayzie simulators were running on the Mac. Until it is run, nothing above has been seen on a screen, and there are no before and after pictures. Ask again before starting one.
- **First onboarding screen (she means both "Create your account" and "Pick 5") and Settings:** not started. They need the simulator to judge by eye. The sign-up screen is also step 7 of `docs/ops/iphone-system-ui-plan.md` ("rebuilt once, in the system style"), so a redesign there is that step.
- **The tagline** ("Your go-to guide to the plots that make us feel something, across movies, TV, books and games."): the nearest line today is the sign-up screen's "Keep track of everything you watch, read, play and listen to." (`AUTH_PAGE.subheading.signup`, shared with web). Not changed; she has not said where it goes.
- **Vertical trailers in For You:** her decision on which route to take (see above).

## Next action

Get Savannah's OK for a simulator run, then: run the changed screens against Staging, take before and after pictures, and do onboarding and Settings.

## Checks

- `pnpm run check`: pass. `pnpm --filter @plot/mobile run typecheck`: pass. ESLint (mobile): 0 errors, no new warnings.
- `node --test packages/core/tests/unit/*.test.js`: 2371 pass. `pnpm run copy:check`: pass.
- `pnpm run edge:check`: every function type-checks and 398 shared tests pass; the script's last step writes to `/tmp`, which the sandbox refuses, so `deno lint` was run directly (195 files, clean). `pnpm run mobile:deps`: pass.
- `pnpm run test:unit`: pass except `scripts/tests/titlePageIndexWrite.test.mjs`, which starts a local Postgres the sandbox refuses (unrelated to this branch).
