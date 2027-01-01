# Analytics choice follow-ups in the web app

**In plain words:** three loose ends from the cookie question review. Settings
now has a switch to turn analytics on or off. An app tab that was already open
stops counting when analytics is turned off somewhere else. And the cookie
question steps aside for dialogs and no longer hides the Undo message. Nothing
is live until this is merged; Savannah decides on merging.

- **Status:** paused (waiting on Savannah's merge decision)
- **Owner:** Claude (bb thread thr_q4i6fyj7ax)
- **Branch:** `agent/2027-01-01-analytics-choice-followups` (from `origin/main` c342f2e40)
- **Last updated:** 2027-01-01

## Done
- `apps/web/src/components/AnalyticsSetting.jsx` (new), `SettingsView.jsx`: the
  "Analytics preferences" switch in Settings › Privacy. Existing wording from
  `packages/core/copy/analyticsConsent.js`. No analytics event, as on the card.
- `apps/web/src/lib/analyticsChoice.js`: reads the shared cookie again when a
  tab becomes visible and tells listeners.
- `apps/web/src/lib/analytics.js`: a no after analytics started opts the running
  PostHog client out and stops session recording; a yes opts back in.
- `apps/web/src/components/AnalyticsConsent.jsx`, `.css`: the card closes when
  answered elsewhere, hides while any dialog is open (all widths, was phones
  only), and Undo/Saved messages stand above it.
- Tests: `apps/web/tests/unit/analyticsBlocked.test.js`, one more case in
  `apps/web/tests/smoke/consent-card-onboarding.spec.js`. Docs: `docs/analytics/README.md`.

## Checks
- `pnpm run check`: pass. `pnpm run test:unit`: 869 + 2449 + 159 pass.
  `pnpm run test:smoke`: 145 passed, 1 skipped.
- Not seen in a browser: the Undo message above the card, the card hiding for a
  desktop dialog, and the other-tab case (unit tested only). PostHog itself never
  runs off production, so the real client's opt-out was not exercised.

## Still open
- The iPhone app has no analytics question or opt-out.
- Whether billing events sent from the server should respect Decline (Savannah's call).

Remove this file in the last push before merge.
