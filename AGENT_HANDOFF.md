# analytics-consent

Visitors whose device is set to a time zone in the EU, the EEA, the UK or Switzerland now get no analytics on the website or the web app until they press "Accept" on a small cookie card. Everyone else is unchanged. The answer is remembered for a year across theplot.tv and app.theplot.tv, and can be changed from the privacy page. Savannah needs to review the pull request, look at the card on the preview, and pick card or bar. Nothing is live until she merges.

Status: active
Branch: agent/2026-12-13-analytics-consent (stacked on agent/2026-12-13-analytics-optout, PR #1922)
Worktree: bb thread worktree (thr_bthc2yh83a-1), not under ~/Developer/PLOT-worktrees
Owner: Claude Code (bb thread), for Savannah
Updated: 2026-12-13

## Goal

Approved by Savannah on 2026-12-13 ("build it wherever makes most sense"): no PostHog, Google Analytics, Tag Manager, session recording or heatmaps for consent-region visitors before "Allow". Two pull requests: website and web app (this branch), then the iPhone app.

## Done (this branch)

- `packages/core/analyticsConsent.js`: the time zone rule and the decision. `packages/core/copy/analyticsConsent.js`: the wording.
- `apps/website/js/analytics-gate.js` (new): the one gate for every non-app surface. Cookie `plot_dnt` is now `1` = off, `0` = explicit yes. Replaces the inline bootstrap in the eight static pages.
- `apps/website/js/analytics-consent.js` and `.css` (new): the card, the toast, and a phone-only spacer so the card never covers the foot of a page. `?consent=card` shows it anywhere. The slim bar was removed on 2026-12-13 (Savannah: the card is final).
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

## Next

- iPhone app: PR #1934 is a draft on hold (2026-12-13) until Savannah decides whether the app needs a prompt at all. If it resumes, its branch must pick up the renamed copy keys (`accept`, `accepted`, `privacyLink`) and its wording needs revisiting.
- Before merge: commit the deletion of this file.

## Needs Savannah

- Card or bar: decided 2026-12-13, the card is final and the bar is removed. Wording approved, including "Privacy Policy".
- The one new sentence on the privacy page (website and in-app).
- Merge order: #1922 first, then this.

## Approvals

- Given: build (2026-12-13), region by time zone, card shape for now. Wording replaced the same day with standard cookie-banner wording ("We use cookies", Accept / Decline, "Privacy policy").
- Still needed: merge. Do not merge without an explicit yes.
