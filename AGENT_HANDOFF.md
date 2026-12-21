# Maintenance page for theplot.tv and app.theplot.tv

**In everyday words:** Savannah asked for the site to be shut behind a page saying Plot is
undergoing maintenance and will be back soon. It is LIVE on theplot.tv and app.theplot.tv
since 2026-12-21, switched on with her yes. The sites underneath are unchanged. It stays on
until she says to bring the site back.

- Status: maintenance page ON. Waiting for Savannah to say when to turn it off.
- Owner: Claude Code (bb thread thr_96z6fvs9zc)
- Branch: `bb/deploy-maintenance-page-thr_96z6fvs9zc` (bb worktree)
- Last updated: 2026-12-21

## Live state on Cloudflare (account sav.black@outlook.com, zone theplot.tv)
- Worker `plot-maintenance` uploaded through the API, byte-identical to `src/index.js` at
  commit de2c1eb5f (sha256 98d215d5...).
- Route `theplot.tv/*`, id `2d36efdd2af14fa88cc6e5277f4881c3`
- Route `app.theplot.tv/*`, id `756bce06dedf4e15a80f4e43501887fe`
- Checked live: pages on both hosts answer 503 with `x-plot-maintenance: 1`; privacy,
  support, terms, community, fonts, `/api/region`, `/.well-known/...`, `/auth/callback`
  and both watchers (by user agent) reach the real site.

## To turn it off (needs Savannah's say-so)
Delete both routes above (dashboard, or `DELETE /zones/<zone>/workers/routes/<id>`), then
check `curl -sI https://theplot.tv/` and `https://app.theplot.tv/` answer 200.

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

## Approvals
- Given: build the page; switch it on for both hosts (2026-12-21).
- Still needed: when to turn it off; whether to open a pull request for the code.

## Before merge
Delete this file in the last commit. Open the PR only when asked; do not merge unasked.
