# Title page load guard

A private Worker the marketing site asks before a movie or TV page costs
Supabase anything. It was added after the 16 Dec 2026 outage, when one scraper
requested about 70 new title pages a minute from a single address. The free
(Nano) database stopped answering after about 20 minutes.

The site reaches it through the `TITLE_GUARD` service binding on the
`plot-site` Pages project (Production and Preview). It has no route,
workers.dev endpoint or preview URL.

- `POST /visitor` (header `x-plot-client-ip`): `{ allowed }`. One visitor may
  cause 10 fresh renders a minute in a Cloudflare location (Workers Rate
  Limiting binding, keyed by a SHA-256 hash of the address). Stored copies are
  never counted.
- `POST /budget`: `{ granted, retryAfter }`. One Durable Object, `site`, grants
  15 Supabase requests a minute across the whole site (`src/policy.js`). The
  count is held in memory only, so it uses no Durable Object storage.

The website side is `apps/website/functions/_lib/loadGuard.js`. It fails open:
without the binding, or when this Worker errors, pages render as before. It
remembers refusals per isolate, which keeps calls here low.

Cost on the Workers Free plan: service-binding calls are not billed as
requests, and rate-limit checks are free. The Durable Object is asked once per
Supabase request title pages make (about 3 a minute normally) and once a minute
per isolate while the budget is closed. That is a few thousand calls a day,
against a free allowance of 100,000.

## Deploy

`workers-deploy.yml` deploys it on merge. By hand:
`cd apps/web/workers/title-guard && npx wrangler deploy`. After the first
deploy, add the `TITLE_GUARD` service binding to `plot-site` (Settings,
Bindings, for Production and Preview). The site needs no deploy of its own: it
picks the binding up on its next deployment.

Rollback: remove the binding. Pages go back to rendering without the guard.

## Tests

`node --test apps/web/workers/title-guard/test/*.test.mjs`
(`pnpm run test:workers` runs every Worker's tests).
