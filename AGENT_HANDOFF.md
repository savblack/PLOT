# Plan wording for "14 days of everything, then keep one for free"

**In plain words:** the pricing wording still promised a 7-day free trial and a free plan with no limits. Both stop being true on the day the new free plan is switched on. This branch holds the rewritten wording, ready for that day. **It must not merge before that day**, because until then the old wording is the true one.

Status: paused, waiting on Savannah to read the wording (the Terms page most of all).
Last updated: 2026-12-15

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
- 15 Dec 2026: #1970 merged (`f4496b19e`), then `origin/main` merged in here; the one clash (`TermsPage.jsx`) kept both. #1941 now differs from main only in plan wording. After the merge: lint pass, `copy:check` pass, unit web 804, core 1818 pass. `vite build` cannot run on this Mac since #1942: it brought undici 8.13.1, which needs Node 22.19 or newer, and this Mac has 22.14 (`.nvmrc` says 22.17.1, also too old). CI's `check` is the build gate for this push. This worktree folder was deleted by something else during the day and recreated from the pushed branch; nothing was lost.
- 15 Dec 2026: the name changes (we/Plot on the legal pages, Susumu House, email footers) were split into their own pull request, #1970 (branch `agent/2026-12-15-operator-name`, worktree `../2026-12-15-operator-name`), so Savannah can merge them ahead of the plan wording. This branch still carries the same commits; after #1970 merges, merge `origin/main` in here so #1941 shows only plan wording (expect a small clash in `TermsPage.jsx`; keep both the name changes and this branch's 14-day paragraph).
- 15 Dec 2026, Savannah's rule: her name never appears in copy; say "we" or "Plot". The app's Terms, Privacy and Community pages no longer name her in the body (they now match the website's wording), and the "Operated by Savannah Black" line under each title is gone. The operator sentence now reads "Plot is operated by Susumu House, [address]" (her words, 15 Dec) on Terms, Privacy and Community in the app and on the website, and every email footer says Susumu House: `REGISTERED_ADDRESS` in `supabase/functions/_shared/alertEmail.js`, the six sign-in email templates in `supabase/templates/` with `scripts/push-auth-emails.mjs`, and the three newsletter footers under `marketing/newsletter/`. The six sign-in email templates were pushed to PLOT Production with `node scripts/push-auth-emails.mjs` on 15 Dec 2026 after Savannah said "update the sign in email templates"; before the push each differed from the live one only in the footer name, and a read-back shows Susumu House on all six, subjects unchanged. Brevo needed nothing: its templates already say SUSUMU HOUSE (checked through the API on 15 Dec). Production's sign-in emails are therefore ahead of `main` until this branch merges: do not re-run the script from `main` before then, it would put the old name back. After it: `check` exit 0, `edge:check` 43 clean, `emails:check` and `footer:check` pass, unit web 796, core 1802 pass, marketing tests 305 pass.
- 15 Dec 2026, Savannah's wording: every "No card needed" is now "No credit card needed" (plans page, pricing page and its copy file, the sign-up note in `authPage.js`). She said the other variations are fine, so only "card" became "credit card". Left as they are: "your card details" and "full card number" in the Stripe and legal sentences. After it: unit web 796, core 1802 pass, `check` exit 0, `copy:check` pass, `premium-preview.spec.js` 4 passed.
- 15 Dec 2026, Savannah's wording: the Free card intro on the app's plans page is now "14 days of everything" (was "14 days of everything, then keep one for free:"), and the Terms paragraph in both copies is headed "The first 14 days free. No credit card required." (was "The first 14 days and the free plan"). Do not change these back. After it: unit web 796, core 1802 pass, `check` exit 0, `copy:check` pass, `premium-preview.spec.js` 4 passed.
- 15 Dec 2026: main merged in with no conflicts (pushed `3ef31f887`). After the merge: unit web 796/796, core 1802 pass 0 fail, `check` exit 0, `copy:check` pass. `scripts/tests/titlePageIndexWrite.test.mjs` fails on this Mac only (initdb: shared memory limit), unrelated.
- `pnpm run check`: pass, 0 errors. `copy:check`, `core:check`, `csp:check`, `footer:check`: pass.
- `pnpm run test:unit`: web 796, core 1802 pass. `titlePageIndexWrite` cannot start its local Postgres inside the agent sandbox; unrelated.
- `npx playwright test tests/smoke/premium-preview.spec.js` (apps/web): 4 passed.
- A second agent read the diff (billing change). Fixed from it: the smoke test, the Free ticks for movies and TV in the comparison tables and the About answer, the Premium row's link gated on `MEDIA_CATALOG_ENABLED`, and a Terms sentence for a 7-day trial already running. Left, and not from this branch: web Settings and the iPhone still show the 7-day lines while the billing read is pending or has failed (`SettingsBilling.jsx:63`, `useBillingStatus.js:70`).

## 14 Dec 2026: brought up to date and looked at in a browser
- Merged `origin/main` (835ddc0b4) into the branch. No conflicts, nothing to regenerate.
- After the merge: `pnpm install --frozen-lockfile` ok. `pnpm run check`: pass. `pnpm run test:unit`: web 796, core 1802 pass and 1 skipped, scripts 142 pass. `npx playwright test tests/smoke/premium-preview.spec.js` (apps/web): 4 passed. Check and the smoke test were run again after the fix below: pass.
- Browser pass, signed out, at 1440px and 390px, with Playwright against a local `vite` and `wrangler pages dev` of this branch. The web app's Cloudflare preview sits behind the Cloudflare Access login, so an agent cannot open it; the marketing preview is open. Pages: app `/plans` and `/terms`, website `/pricing`, `/about`, `/terms`, with every FAQ answer opened.
  - No sideways overflow, no wrapped button or nav text, no console errors on any of the ten views.
  - Prices: $3 monthly, $24 yearly (shown as $2 a month) everywhere.
  - No 7-day promise left for a signed-out visitor. The only mention is the Terms sentence for a trial already running.
  - No em dashes, British spellings, "type" or "journal" in the changed wording. The website Terms has three older em dashes (sections on availability, warranties and liability) and both Terms keep their British legal spellings; neither is from this branch and legal wording was not touched.
- Fixed: on desktop the Premium card's five rows left "Live calendar subscription" alone in the left column. `apps/web/src/pages/PlansPage.css` now lets the first row ("Track everything together") take the full width when the count is odd, so the other four sit two by two. Phones were already one column.

## For Savannah to decide (wording, left as written)
- The pricing page still opens with "Free forever" and its description says "Plot is free to use, forever", next to a Free plan that now keeps one of three after 14 days. True, but she may want it to say so sooner.
- Free card on the pricing page: "Track movies and TV, books and audiobooks, or games" can be read as all of them. The app's card says "then keep one for free" above the same row.
- A signed-out visitor on app `/plans` sees the button "Upgrade to Premium"; the website says "Go Premium".
- About still says "What it costs: Nothing." and describes Plot as movies and TV only (see the choice above about the marketing site).
- App Terms says "Savannah Black may change the price", website Terms says "We may". Older difference, not from this branch.

## Exact next action
1. Savannah reads the wording on the preview, the Terms paragraph first.
2. On the day: merge this, then the `free_type_rule` row (Staging, then production with her yes).
3. The iPhone build for that day must be cut from a tree that includes this branch.
4. Delete this file in the last commit before merge.
