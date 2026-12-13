# analytics-optout

The privacy page now says what Plot's analytics really collects, and people can turn analytics off from the page itself. Before this the page said the data was anonymous (it is not, once you have an account), did not mention session recordings, and the only way to opt out was a hidden web address. Savannah needs to review and merge the pull request. Nothing is live until she does.

Status: active
Branch: agent/2026-12-13-analytics-optout
Worktree: ~/Developer/PLOT-worktrees/2026-12-13-analytics-optout
Owner: Claude Code (bb thread), for Savannah
Updated: 2026-12-13

## Goal

Steps 1 and 2 of the analytics plan Savannah approved on 2026-12-13 ("go"):

1. Make the privacy page accurate.
2. Give people a visible way to say no to analytics.

## Done

- `apps/website/privacy.html`: usage data is no longer called "aggregate and anonymised"; a Session recordings item is added; section 7 mentions recordings and gains a "Turning analytics off" paragraph with a link to `/privacy?dnt=1#analytics`.
- `apps/website/js/analytics-choice.js` (new): once the `plot_dnt` cookie is set, shows "Analytics is off in this browser." and a "Turn analytics back on" button that deletes the cookie.
- `apps/website/_partials/footer.html`: "Analytics preferences" link to `/privacy#analytics`. `pnpm run footer` regenerated the eight pages and three generated footer files.
- `apps/web/src/pages/PrivacyPage.jsx`: the in-app privacy page gets the same facts and points to the website for the switch.
- `docs/analytics/README.md`: records where the opt-out is reachable and why it sends no event.

## Checks

- `pnpm run check`: pass.
- `pnpm run copy:check`, `footer:check`, `csp:check`: pass.
- `pnpm run test:unit`: pass (run outside the sandbox; inside it one Postgres test cannot start).
- `pnpm run edge:check`: pass, 43 functions (run outside the sandbox; inside it the script cannot write `/tmp/edge-lint.out`).
- Headless browser against `pnpm run dev:website`: both states of the choice render, no console errors, footer link present on desktop and at 390px.
- Not checked: the real cookie round trip. The cookie is scoped to `.theplot.tv`, so it cannot be set on localhost. The off state was simulated by forcing `window.PLOT_DNT`. Check on the Cloudflare preview is not possible either (`*.pages.dev`); verify on production after merge.

## Next

- Open the pull request, then wait for Savannah's review.
- Before merge: `pnpm run worktrees -- done` and commit the deletion of this file.

## Deferred, with reasons

- **Settings switch (web and iPhone).** PR #1919 is editing `SettingsView.jsx`, `apps/mobile/app/(app)/settings.tsx`, `analyticsEvents.js` and `config.js`. Do it as a second pull request after #1919 merges. The iPhone app has no opt-out until then, and the privacy page says so.
- **Consent for EU and UK visitors.** Savannah uses Google Analytics, so removing it is out. The remaining option is a consent banner. Not decided, not started.
- **"By using the Service, you consent to this use."** Left as is. Needs a lawyer.
- **Other approved wording, Figma only so far:** `support@theplot.tv` in place of "contact us via the app", and "Stripe processes payments on Plot's behalf" in place of "merchant of record", on Privacy and Terms. Savannah approved the wording for the mockups; she has not yet been asked to approve it for the live pages in this pull request, so it is not included.

## Approvals

- Given: steps 1 and 2 as one pull request for review (2026-12-13).
- Still needed: merge. Do not merge without an explicit yes.
