# Handoff: security pass (23 Dec 2026)

**Plain words:** A security check of the server functions, database rules, Cloudflare workers and website functions found no serious hole. This branch carries two small fixes: sync error messages shown to users are cleaned the same way as elsewhere, and the Plex server address check blocks a few more reserved address ranges. Nothing for Savannah to do except one product question (below).

- Status: active
- Owner: Claude Code security agent
- Branch: `agent/2026-12-23-security-audit`, worktree `~/Developer/PLOT-worktrees/2026-12-23-security-audit`
- Last updated: 2026-12-24

## Done
- Audit of `supabase/functions/*`, production RLS/grants (read-only SQL + security advisors), `apps/web/workers/*`, `functions/`, `apps/website/functions/`, CSP/headers.
- Fix: `supabase/functions/tracking-worker/index.ts` stores `clientSafeError(...)` in `last_error`.
- Fix: `supabase/functions/_shared/plexConnectionPolicy.js` blocks 192.0.0/24, 192.0.2/24, 198.18/15, 198.51.100/24, 203.0.113/24, 64:ff9b::/96 and /48, 2001:db8::/32. Test in `apps/web/tests/unit/plexConnectionPolicy.test.js`.

## Next action
- Run `pnpm run check`, `pnpm run test:unit`, `pnpm run edge:check`; open PR; delete this file before merge.

## Waiting on Savannah
- Should Simkl's two-way "Sync now" stay free? Trakt's manual sync is Premium-only; Simkl's is not (`supabase/functions/simkl-sync/index.ts`).
