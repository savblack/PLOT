# Cookie question no longer covers onboarding's Continue

**In plain words:** on a desktop browser, visitors in the EU, UK and Switzerland
saw the cookie question sitting on top of the Continue button that finishes
setup. For that one screen the question now sits in the bottom left instead.
Nothing is live until this is merged; Savannah decides on merging.

- **Status:** paused (waiting on Savannah's merge decision)
- **Owner:** Claude (bb thread thr_q4i6fyj7ax)
- **Branch:** `agent/2027-01-01-consent-card-onboarding` (from `origin/main` 413965e7c)
- **Last updated:** 2027-01-01

## Done
- `apps/web/src/components/AnalyticsConsent.css`: at 1024px and wider, with
  onboarding's `.p5-page` on screen, the card moves to the bottom left and the
  page gets room after its last row.
- `apps/web/tests/smoke/consent-card-onboarding.spec.js`: new guard at 1024 and 1440.

## Evidence
- Before the fix, measured in a browser at 1024, 1280 and 1440 wide: the card
  overlapped Continue at all three.
- `pnpm run check`: pass. `pnpm run test:smoke`: 144 passed, 1 skipped.
- Not run: `test:unit` (no logic changed). No real EU device.

## Still open from the same review (not built)
- An open app tab keeps counting after analytics is turned off on the Privacy page.
- The card can cover the Undo toast and a tall dialog's footer on desktop (from
  reading the code, not seen).
- Settings has no analytics switch; the iPhone app has no question or opt-out.

Remove this file in the last push before merge.
