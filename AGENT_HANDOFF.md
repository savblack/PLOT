# Maintenance page for theplot.tv and app.theplot.tv

**In everyday words:** Savannah asked for the site to be shut behind a page saying Plot is
undergoing maintenance and will be back soon. The page is built and tested but is NOT live.
Nothing on the live sites has changed. It goes live only after Savannah says yes.

- Status: paused, waiting for Savannah's yes to switch it on
- Owner: Claude Code (bb thread thr_96z6fvs9zc)
- Branch: `bb/deploy-maintenance-page-thr_96z6fvs9zc` (bb worktree)
- Last updated: 2026-12-20

## Done
- `apps/web/workers/maintenance/`: Worker `plot-maintenance`, answers 503 with the page.
  No routes in its config, so merging or deploying it changes nothing for visitors.
- Runbook: `apps/web/workers/maintenance/README.md` (on, off, what stays up).
- Pointer added in `docs/ops/kill-switches.md`.
- Checked on Cloudflare (read only, account sav.black@outlook.com): zone `theplot.tv`
  (Free), both hosts are proxied Pages domains, the zone has no Worker routes today, and
  no `plot-maintenance` Worker exists yet.

## Checks
- `pnpm run test:workers`: 136 pass (9 new)
- `pnpm run check`: pass
- `npx wrangler deploy --dry-run -c wrangler.jsonc`: bundles, 5.61 KiB
- Light theme seen in a local browser, desktop and phone widths. Dark theme not seen.

## Exact next action (needs Savannah's yes first)
1. Upload the Worker `plot-maintenance` to Cloudflare (no routes yet: harmless).
2. Add routes `theplot.tv/*` and `app.theplot.tv/*` to it. This is the moment the sites go
   behind the page.
3. Check `curl -sI https://theplot.tv/` and `https://app.theplot.tv/` answer 503 with
   `x-plot-maintenance: 1`, that `https://theplot.tv/privacy` still answers 200, and that
   uptime-watch stays green.
4. To end maintenance: delete both routes.

## Approvals
- Given: build the page.
- Still needed: yes to switch it on; whether the kept pages (privacy, terms, support,
  community) and the still-working iPhone app are what she wants.

## Before merge
Delete this file in the last commit. Open the PR only when asked; do not merge unasked.
