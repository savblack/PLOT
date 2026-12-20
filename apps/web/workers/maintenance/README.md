# Maintenance page

One "We'll be back soon" page shown in place of theplot.tv and app.theplot.tv
while Plot is being worked on. It answers 503 with `Retry-After`, so search
engines treat the pages as away for now, not removed.

The Worker (`plot-maintenance`) does nothing until it has a route. The two
routes are the switch.

## Turn it on

Cloudflare dashboard, account `sav.black@outlook.com`, Workers & Pages,
`plot-maintenance`, Settings, Domains & Routes, Add, Route. Zone `theplot.tv`,
once for each:

- `theplot.tv/*`
- `app.theplot.tv/*`

It takes effect within seconds. Check: `curl -sI https://theplot.tv/` answers
`503` with `x-plot-maintenance: 1`.

## Turn it off

Delete both routes in the same place. The sites underneath were never
changed, so they come back exactly as they were. Do this as soon as
maintenance ends: while a route is on, every request to that host spends one
of the account's 100,000 daily Worker requests (shared with every Pages
Function and Worker).

## What it does not stop

- **The iPhone app.** It talks to Supabase directly and keeps working.
- **A web app tab that is already open.** It keeps working until its next
  full page load.
- **These pages on theplot.tv**, which the App Store listing and the iPhone
  app link to: `/privacy`, `/terms`, `/support`, `/community`.
- **`/api/*`, `/.well-known/*` and files** (styles, fonts, images,
  `robots.txt`, sitemaps) on both hosts, and **`/auth/*` on
  app.theplot.tv** (a password reset from the iPhone app finishes there).
- **Our own watchers.** uptime-watch and whats-on-watch are let through by
  name, so they keep checking the real site and send no false alarm. The daily
  `adult-title-health` workflow only reads a sitemap, which is a file.

The rules are `passThrough()` in `src/index.js`.

## Change the wording

Edit `PAGE` in `src/index.js` and merge; `workers-deploy.yml` deploys it. The
config has no routes on purpose, so a deploy never turns maintenance on.

## Tests

`node --test apps/web/workers/maintenance/test/*.test.mjs`
(`pnpm run test:workers` runs every Worker's tests).
