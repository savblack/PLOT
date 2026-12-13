# Plan wording for "14 days of everything, then keep one for free"

**In plain words:** the pricing wording still promised a 7-day free trial and a free plan with no limits. Both stop being true on the day the new free plan is switched on. This branch holds the rewritten wording, ready for that day. **It must not merge before that day**, because until then the old wording is the true one.

Status: paused, waiting on Savannah to read the wording (the Terms page most of all).
Last updated: 2026-12-13

## Record
- Branch: `agent/2026-12-13-free-plan-copy`, cut from `origin/main` at 4d2f73f51. Worked in the bb harness worktree of thread thr_wr756j4x8s (same folder as `bb/implement-game-integration-thr_wr756j4x8s`, PR #1940, which switches books and games on).
- Runbook: `docs/ops/free-plan-switch-on.md`. This is its "merge the copy" step.
- Approval given: Savannah asked for the follow-ups from PR #1940 to be done (13 Dec 2026). The wording itself has not been read by her.
- Approval needed: the wording, the Terms change, and the merge on the day.

## Done
- `packages/core/copy/plansPage.js`: what everyone sees (closed-checkout lines, FAQ, fine print, Free card, comparison row, a new `premium.startNote`, `assurancesStart`) describes the 14 days. The 7-day strings are kept, and stay drawn only for an account whose billing read allows the card trial, so switching the rule off again still reads correctly.
- `apps/web/src/pages/PlansPage.jsx`: a signed-out visitor gets the 14-day lines, not the trial lines.
- `packages/core/membership.js`: the new Premium card row ("Track everything together") links to Library.
- Website: `pricing.html`, `about.html`, `llms.txt`, and their reference copies in `apps/website/copy/`.
- Terms, both copies: the Free trial paragraph is now "The first 14 days and the free plan", Refunds follows it, date is December 2026.

## Choices made without Savannah (say if any is wrong)
- "14 days of everything" is written as every kind of media, not Premium features such as unlimited Decide. The code only opens the media.
- The marketing site still talks almost only about movies and TV. Only the lines that became false were changed; announcing books and games there is a separate piece of work.
- Premium buttons on the website say "Go Premium" where they said "Start 7-day free trial".
- The runbook lists the upgrade-sheet trial bodies and `billing.exploreHint` for rewriting. They were left: they only show to an account that can still have the 7-day trial.

## Checks
- `pnpm run check`: pass, 0 errors. `copy:check`, `core:check`, `csp:check`, `footer:check`: pass.
- `pnpm run test:unit`: web 796, core 1802 pass. `titlePageIndexWrite` cannot start its local Postgres inside the agent sandbox; unrelated.
- `npx playwright test tests/smoke/premium-preview.spec.js` (apps/web): 4 passed.
- A second agent read the diff (billing change). Fixed from it: the smoke test, the Free ticks for movies and TV in the comparison tables and the About answer, the Premium row's link gated on `MEDIA_CATALOG_ENABLED`, and a Terms sentence for a 7-day trial already running. Left, and not from this branch: web Settings and the iPhone still show the 7-day lines while the billing read is pending or has failed (`SettingsBilling.jsx:63`, `useBillingStatus.js:70`).
- Not done: looking at the pages in a browser. The Premium card now has five rows in a two-column list; check it on the preview.

## Exact next action
1. Savannah reads the wording on the preview, the Terms paragraph first.
2. On the day: merge this, then the `free_type_rule` row (Staging, then production with her yes).
3. The iPhone build for that day must be cut from a tree that includes this branch.
4. Delete this file in the last commit before merge.
