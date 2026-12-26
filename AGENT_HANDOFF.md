# Handoff: Plot follows Simkl (import only, automatic sync for Premium)

**In plain words:** Simkl now has an app that pulls a person's Netflix and Crunchyroll watches into Simkl. Plot already connects to Simkl, so those watches can reach Plot. This branch makes Plot's Simkl connection correct and simple: it only brings Simkl's watches in, it no longer copies Plot's history back into the person's Simkl account, it stops counting "plan to watch" and "dropped" titles as watched, and Premium accounts get automatic sync (Plot checks Simkl when it opens). Nothing is merged or live. Savannah needs to say when to open the pull request.

- **Status:** paused (built, checked and read by a second agent; draft pull request open)
- **Goal:** Plot keeps up with Simkl, correctly, and by itself for Premium
- **Owner:** Claude Code thread, for Savannah
- **Branch:** `bb/integrate-with-simkl-api-thr_qtvcqr86vw` (bb harness worktree, not under the main checkout)
- **Last updated:** 2026-12-26

## Decisions (Savannah, 2026-12-26)
- Sync when Plot opens is **Premium**, and it is called **"Automatic sync"**.
- Plot **stops sending history to Simkl**.
- No line naming Netflix or Crunchyroll. A broken Netflix link is Simkl's promise, not Plot's.

## Decisions made by the agent (reversible, say if you want them changed)
- **No on/off switch.** A Premium account with Simkl connected has automatic sync. A switch needs a new database column (a production migration), so it was left out.
- Automatic sync runs at most once every 15 minutes per account (`SIMKL_AUTO_SYNC_MIN_MS`, held equal in core and the edge function).
- On iPhone a Free account gets the system confirm, then the Premium section of Settings (the same path the existing automatic-import gate uses). Web opens the upgrade sheet (new reason `simklAutoSync`).
- `packages/core/tests/unit/upgradeSheet.test.js` forbade the word "automatic" in every upgrade sheet. It now allows it for the Simkl sheet only; Plex and Trakt stay held to the old rule.

## Done
- `supabase/functions/_shared/simklSync.js`: `simklEntryWasWatched()` (status rule), `simklAutoSyncDue()`; `buildSimklHistoryBody` removed.
- `supabase/functions/simkl-sync/index.ts`: `pushToSimkl` removed; new `auto-sync` action, refused with `premium_required` unless `is_premium`; it never changes the connection's status or error.
- `packages/core/simklSync.js`: `runSimklAutoSync`, `useSimklAutoSync` (on open and on return to screen, never a timer). Mounted in `apps/web/src/components/AppShell.jsx` and `apps/mobile/contexts/AppDataContext.tsx`.
- Copy: `packages/core/copy/importView.js`, `settingsView.js` (`sources.simklAuto*`, `integrations.simklBlurb`), `plansPage.js` (`upgradeSheet.reasons.simklAutoSync`).
- Settings row "Automatic sync" in the Simkl source on web and iPhone.
- Analytics: `simkl_synced` now carries `trigger: manual | automatic` and no `pushed`; gate feature `simkl_auto_sync`. `docs/analytics/README.md` and `docs/premium/features-to-build.md` updated.
- `supabase/functions/_shared/importEngine.generated.js` regenerated (`pnpm run import-engine`) because core copy changed.

## Checks (all on this branch's working tree)
- `pnpm run check`: pass. `pnpm run test:unit`: pass (822 + 2353 + 159). `pnpm run edge:check`: pass (36 functions).
- `pnpm --filter @plot/mobile run typecheck`: pass. `pnpm run copy:check`, `pnpm run core:check`: pass.
- Playwright `tests/smoke/trakt-sync.spec.js` and `history-import-sources.spec.js`: 8 passed.
- **Not done:** no round trip with a real Simkl account; nothing run on a real iPhone; the Premium row was not looked at in a browser by a person (the smoke test covers the Free row).

## Second read (done 2026-12-26, by a separate agent, before the pull request)
No way found for a Free account to get automatic sync. Fixed from it:
- A connection Simkl refuses (revoked or expired) is now marked for reconnecting by automatic sync, not retried forever while Settings says "On" (`SimklAuthError`, `handleAutoSync`).
- Two tabs or devices asking at once: one wins a claim on `sync_started_at`, the rest are skipped.
- Web trusts the Premium flag only when the profile belongs to the signed-in account. A 403 refusal is not reported as a failure.
- Leftover "Manual two-way sync" subtitle on the web import page and the README paragraph.
- Tests for `runSimklAutoSync`, and a stricter test that the Premium refusal sits before the sync.

Left as they are, on purpose: a show Simkl lists as "watching" or "on hold" with a watch date goes into Plot's history (same as before, and as Trakt's import does); an undated completed title is dated the day it is imported (same as before).

## Next action
1. Draft pull request is open. When Savannah says go: delete this file in the same push as the last change, `gh pr ready`, then merge with `pnpm run pr:merge -- <number> --wait` only when asked.
2. After merge, watch `.github/workflows/supabase-deploy.yml`: it redeploys `simkl-sync`.

## Not started (need Savannah's yes)
- Plan-to-watch titles into Plot's watchlist (no import writes the watchlist today).
- Read Simkl's separate `anime` bucket (Crunchyroll watches land there; Plot skips it).
- Clean up titles already wrongly imported as watched for existing Simkl users (real user data).
- An on/off switch for automatic sync (needs a migration).

## Open questions
- Is Plot's Simkl app on Simkl's new sign-in system (AUTH V2)? Old-system apps are expected to stop around April 2027. The code uses PKCE and refresh tokens, which looks like V2, unconfirmed.
- Plot still asks Simkl for write permission (`scope: 'media:write'`) when connecting, though it no longer writes. Asking for read-only needs Simkl's scope names confirmed first.
