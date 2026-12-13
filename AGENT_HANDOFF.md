# analytics-consent-iphone

The iPhone app now asks the same question as the website. On an iPhone set to a time zone in the EU, the EEA, the UK or Switzerland, the first open shows "OK if Plot counts how you use the app?" and nothing is sent to PostHog until the person presses Allow. Everyone gets a "Share analytics with Plot" switch in Settings under Data & privacy. This has not been run on an iPhone or a simulator: it compiles and passes lint, nothing more. Savannah needs to try it in a TestFlight build before trusting it.

Status: paused (on hold since 2026-12-13: Savannah is deciding whether the iPhone app needs a prompt at all. The app is not released yet. Do not continue or merge until she says so.)
Branch: agent/2026-12-13-analytics-consent-iphone (stacked on agent/2026-12-13-analytics-consent, PR #1933, which is stacked on PR #1922)
Worktree: bb thread worktree (thr_bthc2yh83a-1), not under ~/Developer/PLOT-worktrees
Owner: Claude Code (bb thread), for Savannah
Updated: 2026-12-13

## Goal

Approved by Savannah on 2026-12-13 ("build it wherever makes most sense"): no PostHog, Google Analytics, Tag Manager, session recording or heatmaps for consent-region visitors before "Allow". Two pull requests: website and web app (this branch), then the iPhone app.

## Done (this branch)

- `packages/core/analyticsConsent.js`: the time zone rule and the decision. `packages/core/copy/analyticsConsent.js`: the wording.
- `apps/website/js/analytics-gate.js` (new): the one gate for every non-app surface. Cookie `plot_dnt` is now `1` = off, `0` = explicit yes. Replaces the inline bootstrap in the eight static pages.
- `apps/website/js/analytics-consent.js` and `.css` (new): the card, the toast, and a `data-layout="bar"` alternative. `?consent=card` or `?consent=bar` shows it anywhere.
- `apps/website/js/analytics-choice.js` and `privacy.html`: the "Analytics preferences" box with both states. One sentence added to section 7 about the time zone rule.
- `config.js`, `whats-on-head.js`, `title-page.js`, `apps/web/public/boot/public-page.js`: start analytics through the gate. This also closes the gap where What's On, title pages and the list page ignored the opt-out.
- `apps/web/public/boot/analytics-*`: byte-identical copies for the list page on app.theplot.tv.
- Web app: `apps/web/src/lib/analyticsChoice.js`, `components/AnalyticsConsent.jsx`, `main.jsx`, `lib/analytics.js`.
- The `<noscript>` Google Tag Manager frame is removed from the eight pages and the two templates.
- `supabase/functions/marketing-feed` and `title-page`: script version stamps bumped, noscript frame removed. These two functions redeploy on merge.
- Docs: "Consent and the opt-out" in `docs/analytics/README.md`; AGENTS.md analytics bullet.

## Checks

- `pnpm run check`: pass.
- `pnpm run test:unit`: pass (the Postgres-backed title index test needs to run outside the sandbox; it passes there).
- `pnpm run edge:check`: pass, 43 functions.
- `csp:check`, `footer:check`, `copy:check`, `colors:check`, `changelog:check`, `core:check`, `tokens:check`: pass.
- Chromium (Playwright), the repo's files served as https://theplot.tv and https://app.theplot.tv with the real CSP, every outside request recorded then aborted. 26 website scenarios and 5 web app scenarios. Berlin, London, Paris, Zurich, Madrid, Dublin and UTC: no analytics request and no cookie before Allow. After Allow: only `plot_dnt=0`, then gtag, GTM and PostHog load. After No thanks, and for a returning visitor with `plot_dnt=1`: nothing. New York: unchanged.
- Not checked: production itself, and the Cloudflare preview (not built until the PR is open).

## Done (iPhone branch, on top of the above)

- `apps/mobile/lib/analyticsConsent.ts` (new): the answer, kept on the device in AsyncStorage (`plot.analytics.choice`).
- `apps/mobile/lib/analytics.ts`: PostHog is created only when the answer allows it. Off resets the identity and opts the SDK out. Calls made while off are dropped.
- `apps/mobile/components/AnalyticsConsentSheet.tsx` (new), mounted in `app/_layout.tsx`.
- `apps/mobile/app/(app)/settings.tsx`: "Share analytics with Plot" under Data & privacy. The live Settings has no "Your data" group (that is the Stage B redesign), so the switch has its own "Analytics" group there.
- Checks: `pnpm --filter @plot/mobile run typecheck` pass, `pnpm run lint` pass, `copy:check` pass. Not run on a device or simulator.
- App Tracking Transparency: not needed. `apps/mobile/package.json` has one analytics SDK (posthog-react-native to a.theplot.tv) and no ad, attribution or social SDK; `app.json` declares no tracking.

## Next

- Run it: simulator set to a European time zone, fresh install, see the sheet, confirm nothing reaches a.theplot.tv before Allow. Steps are in the new row of `docs/agents/web-mobile-parity.md`.
- Before merge: commit the deletion of this file.

## Needs Savannah

- Card or bar. Look at both on the preview with `?consent=card` and `?consent=bar`.
- The one new sentence on the privacy page (website and in-app).
- Merge order: #1922, then #1933, then the iPhone pull request.
- The Settings switch sits in its own "Analytics" group for now. Say if it should go somewhere else before Stage B.

## Approvals

- Given: build (2026-12-13), wording, region by time zone, card shape for now.
- Still needed: merge. Do not merge without an explicit yes.
