# Plot

Plot is a personal media library: a React/Vite app (plus an iPhone app) for keeping the movies, TV, anime, books, manga and games you love, have finished, or want to get to next. Public profile sharing is deferred from the first public release while account-visibility rules are still being designed. It uses Supabase for auth, storage, database access, and edge functions, TMDB for media metadata, and PostHog for product analytics.

## Stack

- React 19 and React Router
- Vite
- Supabase client and edge functions
- PostHog
- Cloudflare Pages deployment (web app and marketing site)

## Monorepo layout

This repo is a pnpm-workspaces monorepo. `pnpm install --frozen-lockfile` at the root installs every workspace. The root `package.json` is the workspace root and the orchestrator CI calls (`lint`, `build`, `test:*`, `tokens:*`, `mkt:*`); `build`/`dev`/`preview`/`test:*` delegate into `@plot/web`.

- **`apps/web/`** (`@plot/web`) — the Vite/React app (`src/`, `index.html`), deployed to Cloudflare Pages (build output `apps/web/dist`; SSR routes are Pages Functions in the repo-root `functions/`).
- **`apps/website/`** — the static marketing site (theplot.tv), its own Cloudflare Pages project (Root Directory `apps/website`); SSR routes are Pages Functions in `apps/website/functions/`. No build step.
- **`apps/mobile/`** (`@plot/mobile`) — the Expo / React Native app. Platform seams (storage, Supabase client options) are injected into `@plot/core` via `configure()` at startup; see `apps/mobile/lib/configureCore.ts`.
- **`packages/core/`** (`@plot/core`) — platform-agnostic logic (data hooks, Supabase/TMDB access, tokens, date/calendar helpers) shared by web and mobile. Both apps import it directly (e.g. `import { useWatchlist } from '@plot/core/useWatchlist.js'`), so there is one source of truth — no copy to drift.
- **`marketing/`**, **`supabase/`**, **`scripts/`** — marketing automation, Supabase backend (functions + migrations), and repo tooling. These stay at the root and run from there.

## Local Setup

1. Use Node 22. `.nvmrc` pins the exact version CI runs (22.17.1); `nvm use` or `fnm use` picks it up. Then install dependencies:

   ```sh
   pnpm install --frozen-lockfile
   ```

2. Create a `.env` at the repo root. Vite reads the repo-root `.env` (see `envDir` in `apps/web/vite.config.js`), so it lives at the root, not under `apps/web`. Add the browser-safe `VITE_*` values:

   ```sh
   VITE_SUPABASE_URL=<PLOT Staging project URL>
   VITE_SUPABASE_ANON_KEY=<PLOT Staging publishable/anon key>
   VITE_TMDB_PROXY_URL=<staging tmdb-proxy Worker URL>
   VITE_SHOW_APPLE_LOGIN=<optional; set false to temporarily hide Apple sign-in>
   VITE_TRAKT_CLIENT_ID=<Trakt OAuth app client ID>
   VITE_IMPORT_EVENTS_ENABLED=false
   VITE_IMPORT_ANNOTATIONS_ENABLED=false
   VITE_TRACKING_JOBS_ENABLED=false
   VITE_TVTIME_IMPORT_ENABLED=<optional; TV Time import is on unless this is false>
   VITE_SIMKL_CLIENT_ID=<Simkl OAuth app client ID>
   VITE_SHOW_SHARED_LISTS=<optional; set false to hide shared/collaborative lists, on by default>
   ```

3. These values are browser-safe (they ship in the app bundle). `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` belong to PLOT Staging, Plot's preview Supabase project (local dev has no backend of its own, so it borrows a real project, and Staging keeps that off real user data). Pull them from the Supabase dashboard, project `PLOT Staging`. Don't repoint these at Production for routine dev. Keep service-role and TMDB API keys server-side or local-script-only.

   `VITE_TMDB_PROXY_URL` must point at the staging tmdb-proxy Cloudflare Worker (`https://tmdb-proxy-staging.<subdomain>.workers.dev`), not the Supabase edge function directly: the Worker adds a shared-secret header the browser cannot set. See `apps/web/workers/tmdb-proxy/wrangler.toml`.

   `VITE_TURNSTILE_SITE_KEY` is ignored on `localhost` and `*.plot-5wr.pages.dev` previews: the sign-in pages skip Turnstile there, because Staging does not enforce captcha and the production key is not valid on those hosts. To test Turnstile itself locally, set `VITE_TURNSTILE_ON_PREVIEW=1` with one of Cloudflare's test site keys (`1x00000000000000000000AA` always passes, `3x00000000000000000000FF` always shows the checkbox).

   `VITE_AUTH_REDIRECT_BASE_URL` is optional for local web development. Set it when auth and provider callbacks must use a stable production URL or a native deep-link base.

4. Start the app:

   ```sh
   pnpm run dev
   ```

## Staging

`localhost:5177` uses the separate PLOT Staging Supabase project, as do the
per-branch Cloudflare preview deployments (`https://<hash>.plot-5wr.pages.dev`,
linked from every PR). Their accounts and data never overlap with Production.

There is no longer a stable staging hostname. `preview.theplot.tv` was retired on
2026-09-06: the long-lived `preview` branch behind it had been deleted weeks
earlier, so it served a frozen August build, and per-branch previews already
covered what it was for. It was also the only publicly reachable non-production
deployment — the per-branch ones sit behind Cloudflare Access.

Use the guarded command for any routine staging backend work. It always targets
PLOT Staging and refuses a user-supplied project reference:

```sh
pnpm run supabase:staging -- functions deploy title-page
pnpm run supabase:staging -- secrets list
```

The wrapper covers Supabase Functions, Secrets, and project configuration. Database
commands require an explicit staging database connection and are intentionally not
wrapped. Do not use an unqualified `supabase db push` or `supabase functions deploy`
for staging: the repository's default Supabase configuration is intentionally linked
to Production for production releases.

### Agent-ready staging login

Keep the dedicated staging account credentials in macOS Keychain, not in a prompt,
`.env`, or the repository. In **Keychain Access**, create two Password items named
`com.theplot.staging.test.email` and `com.theplot.staging.test.password` with the
account's email and password respectively.

Create an ignored Playwright session for local testing with:

```sh
pnpm run staging:session
```

`--origin` accepts local origins only. A per-branch preview is behind Cloudflare
Access, which a Playwright session can't pass without an Access service token.

The command refuses non-staging Supabase configuration and writes a token-bearing
file under `.playwright/` with owner-only permissions. An agent can use that session
for browser tests, but must never print, commit, upload, or share the file.

## Scripts

- `pnpm run dev` starts Vite locally.
- `pnpm run build` creates a production build.
- `pnpm run lint` runs ESLint.
- `pnpm run check` runs lint and build together.
- `pnpm run test:smoke` builds the app and runs Playwright route smoke tests.
  Run `npx playwright install chromium` once first on a fresh machine if the Chromium test browser is not installed yet.
- `pnpm run preview` serves the production build locally.

## Supabase Functions

The frontend expects `VITE_TMDB_PROXY_URL` to point at the Cloudflare `tmdb-proxy` Worker. The Worker keeps the TMDB API key out of the browser, allows only the TMDB endpoints used by the app, and serves cache hits without contacting TMDB. Set `TMDB_API_KEY` as a Worker secret in staging and production. The Worker is the only route to TMDB for the apps: the Supabase `tmdb-proxy` Edge Function it once fell back to was removed on 2026-12-18.

Functions deploy to Production automatically: `.github/workflows/supabase-deploy.yml`
redeploys the `supabase/functions/*` functions a merge to `main` changed (and applies
migrations). There is no Supabase GitHub integration. The workflow sends the urgent email
if the deploy fails, and it reads production's migration list back after applying
migrations. Do not deploy to Production by hand unless that run failed. To try a
function on PLOT Staging first:

```sh
pnpm run supabase:staging -- functions deploy <name>
```

Required function secrets:

- `TMDB_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PLEX_TOKEN_SECRET` for encrypting Plex auth tokens at rest
- `TRAKT_CLIENT_ID` and `TRAKT_CLIENT_SECRET` for the Trakt OAuth app
- `SIMKL_CLIENT_ID`, `SIMKL_CLIENT_SECRET`, and `SIMKL_TOKEN_SECRET` for the Simkl OAuth app
- `TRAKT_TOKEN_SECRET` for encrypting Trakt auth tokens at rest
- `OMDB_API_KEY` for the `critic-score` function's Rotten Tomatoes lookups (already used by the marketing scripts — same key, needs setting separately for Supabase via `supabase secrets set OMDB_API_KEY=...`)

Optional function secret (off until set):

- `PLOT_PAGES_SHARED_SECRET` closes the `og-card` and `title-page` functions to anyone but Plot's own Cloudflare Pages Functions, which sit in front of them and cache their output. Both functions are public (`verify_jwt = false`), so without it anyone can call them directly and each call costs a TMDB request and a render or a database write. It is one long random value set in three places, in this order:
  1. Cloudflare Pages project for the app (`plot`, app.theplot.tv): variable `PLOT_PAGES_SHARED_SECRET`, as a secret, for Production and Preview. `functions/og.js` sends it.
  2. Cloudflare Pages project for the marketing site (theplot.tv): the same name and value, for Production and Preview. `apps/website/functions/_lib/proxy.js` sends it.
  3. Redeploy both Pages projects (a Pages variable only reaches deployments made after it was set), and check a title page and a share card still load.
  4. Supabase function secrets on Production: `PLOT_PAGES_SHARED_SECRET` with the same value. This is the step that turns the check on. Until it is set the functions answer everyone, exactly as before.

  Doing step 4 before steps 1 to 3 breaks title pages and share cards (the functions answer 403). To turn the check off again, delete the Supabase secret. To rotate the value, delete the Supabase secret, change both Pages projects, redeploy them, then set the Supabase secret again. The daily sitemap rebuild (`title-page?sitemap=refresh`, called by the database with the service key) is not asked for this header.

## Connected history imports and sync

One-off watch-history imports from Plex and Trakt are Free. Public copy does not list automatic Plex or Trakt sync as a Premium benefit. Plex tokens are handled by `media-sync`; Trakt OAuth tokens are handled by `trakt-sync`. Both are encrypted server-side and are never shown in the browser.

Plot follows Simkl: users connect their account, then choose Sync now to bring their Simkl movie and TV history into Plot. Nothing is sent to Simkl. Premium accounts also get automatic sync, which runs when Plot opens (`auto-sync` in `simkl-sync`), never on a timer. Keep the Simkl surfaces disabled until the OAuth application is approved, any required commercial licence is agreed, and the client ID is configured in both apps. Simkl access tokens are encrypted by `simkl-sync` and never exposed to either client.

```sh
supabase secrets set PLEX_TOKEN_SECRET=your-long-random-secret
supabase secrets set TRAKT_CLIENT_ID=... TRAKT_CLIENT_SECRET=... TRAKT_TOKEN_SECRET=...
supabase secrets set SIMKL_CLIENT_ID=... SIMKL_CLIENT_SECRET=... SIMKL_TOKEN_SECRET=...
```

Secrets are the only manual step. The functions and their migrations ship on merge to `main`.

Plex history import requires at least one reachable Plex Media Server. Trakt history import uses the connected Trakt account. These imports preserve existing Plot entries and add only titles that are not already in the user's history. Simkl sync also preserves existing Plot entries, pulls only activity changed since the previous sync, and sends Plot history to Simkl in API-compliant batches.

## Data Rules

Never hardcode TMDB movie or TV IDs. Resolve titles through TMDB search at runtime and only reuse IDs returned by TMDB API responses.

## GitHub Hygiene

Pull requests must pass CI before merging. Merge with `pnpm run pr:merge -- <number>` (add `--wait` to wait for checks): it merges only when the latest run of `.github/workflows/ci.yml` on the exact head commit passed and no other check failed. While the repository is public, branch protection on `main` also requires the `check` job and blocks force-pushes to `main` and deleting it. A private repository on GitHub Free has no branch protection, so then the script is the gate, and CI on `main` goes red for a change that went round it. See "Going private" in [docs/ops/actions-minutes.md](docs/ops/actions-minutes.md). Keep Dependabot and security alerts enabled as well.

## Launch Docs

- Signed-in QA checklist: [docs/qa/public-launch-checklist.md](docs/qa/public-launch-checklist.md)
- Shared design system: [docs/design/shared-design-system.md](docs/design/shared-design-system.md)
