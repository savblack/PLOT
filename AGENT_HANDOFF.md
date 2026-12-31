# Website review follow-ups (second pass)

**In plain words:** small fixes found while checking the last Figma review notes
against the real site. On phones the cookie question no longer covers the
homepage "Save my list" bar. The email sign-up field shows an outline when
reached by keyboard. The movie and TV pages no longer promise an alert Plot
does not send. Nothing is live until this is merged; Savannah decides on merging
and on the open items below.

- **Status:** paused (waiting on Savannah)
- **Owner:** Claude (bb thread thr_q4i6fyj7ax)
- **Branch:** `agent/2026-12-31-website-review-followups` (from `origin/main` 90bb50ce4)
- **Last updated:** 2026-12-31

## Done here
- `apps/website/js/analytics-consent.js`, `.css`, `index.html`: the consent card
  publishes its height (`--analytics-consent-space`); the phone tray sits above it;
  the card scrolls inside itself with large text.
- `apps/website/index.html`: `.woc-form:focus-within` outline.
- `apps/website/js/try-list.js`: re-checks the saved cookie on `pageshow` (Back button).
- `supabase/functions/title-page/index.ts` (+ regenerated
  `apps/website/functions/_lib/titleRenderer.generated.js`): "Not streaming" card
  promises an in-app alert for films on the member's services only; shows get
  "Save to your Plot"; the region control is labelled "Change region:".
- Figma (Plot design system, Website / Foundations): new States section and three
  functional type rows; notes 163:108 and 163:116 removed.

- `apps/website/js/try-list.js`, `copy/index.js`: at five titles the tray reads
  "That’s five. Save your list to add more." and the button stays "Save my list"
  (Savannah said yes, 31 Dec 2026). Figma note 300:830 removed.

## Checks
- `pnpm run check`: pass. `pnpm run edge:check`: pass.
- Browser, 320x568 and 390x844 with `?consent=card`: tray above the card, Save
  reachable, tray drops back after an answer, email field outline shows.
- Not run: `test:unit`, `test:smoke`; no real device.

## Open (not built; found by reading code, not yet seen in a browser)
- App: the consent card may cover Continue in desktop onboarding, dialog footers
  and the Undo toast; an open app tab keeps counting after analytics is turned off
  on the Privacy page; Settings has no analytics switch.
- Guest picks: a partly failed save shows only the success toast; nothing is said
  when every pick was already saved; the log-in page after a cancelled Apple or
  Google sign-in does not mention the picks.
- Decided by Savannah, 31 Dec 2026: the tray does NOT tell visitors their picks
  are kept in this browser only. No change; Figma note 300:779 removed.
- Decisions still open for Savannah: whether
  billing events sent from the server should respect Decline.

## Merging
Merging redeploys the `title-page` edge function. Remove this file in the last push.
