# Homepage section: "The book, the movie, the game. Linked."

**In plain words:** the marketing homepage gets a new panel that shows the "Also as" feature, now
that the app really does it. It uses a true example (the first Harry Potter film with its book
and two of its games), drawn as the app draws it. Nothing is published: merging this puts it on
theplot.tv, so it waits for Savannah's yes.

- **Status:** paused (built, checks pass, draft pull request open, waiting on Savannah)
- **Owner:** Claude Code thread in bb (`thr_wtmh24nuq9`)
- **Branch:** `agent/2027-01-01-homepage-also-as`, from `main` at `bb0449fdc`
- **Last updated:** 1 Jan 2027

## Done

- `apps/website/index.html`: section `#alsoas` between Lists and Premium, in the page's existing two-column pattern, plus five small style rules.
- The Figma frame ("section.hx · also as" in the Plot design system file) was used for intent only. Three things differ on purpose: the example (Figma shows "Dune: Awakening" under the Dune book, which Plot does not link because the game shares the franchise but is not recorded as based on the book), no "Only on Plot" line (not a claim anyone has checked), and the body copy ("from any title" promised more than the app does).
- The rows are text with no artwork, because that is how the app draws the panel.

## Checks (1 Jan 2027)

- `pnpm run check` and every check in CI's "generated and shared sources" step (including `test:website`, `csp:check`): pass.
- Seen with `pnpm run dev:website` at 1280px and 390px: no sideways scroll, no console errors.
- The example's links are the ones seen in the iPhone simulator on 1 Jan 2027 and returned by the real sources.

## Next action

1. Savannah's yes, then `gh pr ready` and `pnpm run pr:merge -- <number> --wait`. Remove this file in the last push.
2. Check the section in the pull request's Cloudflare preview before merging.
