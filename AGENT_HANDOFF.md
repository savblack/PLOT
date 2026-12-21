# insights-share-cards

Status: paused (pull request open, waiting for Savannah)
Owner: Claude (Claude Code)
Branch: agent/2026-12-21-insights-share-cards
Worktree: ~/Developer/PLOT-worktrees/2026-12-21-insights-share-cards
Updated: 2026-12-21

## In plain words

Insights is switched on in both apps. It is the page from the Figma "Option A"
mockup, and every section can be shared as one of the existing share cards.
There is one new card, "How you watch right now", with your watching type.
Everything is free. On iPhone you reach it from a new Insights row on your
Profile page. On web it is in the avatar menu, because web's Profile page is
still switched off.

## Goal

Build the approved Insights design (Figma file IKQq2pMF7Z98NeiUs5GGnI:
Option A `463:17747`, watching type card `500:20884`, Profile row `463:17677`).

## Done

- `INSIGHTS_ENABLED = true`, with the switch test and `docs/ops/pivot-cut-flags.md`
  updated. The import engine bundle was regenerated, because it copies the switch.
- Core: `CARD_IDS.TYPE` and `typeCard()` in `packages/core/shareCards.js`. The
  card leads `buildShareCards`, has a caption, and its title comes from the
  Insights copy. A locked card shows the sample type behind the lock.
- The card is drawn on web (`ShareCard.jsx` and `.css`) and on iPhone
  (`ShareCardView.tsx`), at post and story size.
- Both Insights pages have "Share a card" at the top, a Share button on the
  watching type, and share icons on hot takes (opens the crowd card) and on
  which days you watch (opens the activity card).
- iPhone and web both show the live Insights page under Stage B, not the
  Stage B tiles screen.
- iPhone Profile has an Insights row. The Insights page saves the type, so the
  row and the Library card can name it.
- Web: the avatar menu has an Insights item. The shell draws the page title.

## Checks

- `pnpm run check`: passes (0 errors, 174 warnings, all from before this branch)
- `pnpm run test:unit`: passes, except `scripts/tests/titlePageIndexWrite.test.mjs`.
  That test fails here because the Mac is out of shared memory for its
  throwaway Postgres. It is unrelated to this change.
- `pnpm --filter @plot/mobile run typecheck`: clean
- `pnpm run edge:check`: clean (run outside the sandbox)
- Storybook screenshots of the web page and cards were taken.
- Not run on an iPhone simulator. A cold build takes over an hour.

## Next

Savannah reviews the pull request. Do not merge without her yes. Before the
merge, delete this file.

## Follow-ups

- `InsightsStageB` (web and iPhone) is no longer routed. Delete it in a
  separate change once she confirms Option A.
- Merging touches `supabase/functions/_shared/importEngine.generated.js`, so
  the deploy workflow redeploys functions that use `_shared`.
