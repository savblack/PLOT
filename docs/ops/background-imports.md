# Background imports

Watch-history imports run as `import_jobs` rows worked by the `import-worker`
edge function, so a user can start an import during onboarding (or anywhere)
and carry on using the app. Shipped 2026-10 (migration `20261015090000`).

## How it runs

1. The app uploads the export to the private `import-uploads` bucket at
   `<user id>/<job id>/<file name>` and calls `enqueue_file_import_job`
   (`packages/core/importJobs.js`). A connection source (Trakt, Plex, Simkl)
   calls `enqueue_connection_import_job` instead. Jobs queue (migration
   `20261016090000`): a second source picked while one runs waits behind it,
   one open job per source, at most ten open per account. The worker still
   runs one job per account at a time (`claim_import_job` skips an account
   with a job under a live lease), because the planner reads existing history
   before it writes.
2. The app nudges `import-worker` with the user's own JWT. The database calls
   it too (Vault bearer, like the alert jobs): the `import_jobs_kick_worker`
   trigger the moment a job is queued and each time a job leaves `running`
   while one is still due (the next slice, or the next job in the queue), so an
   import finishes with the app closed. `pg_cron` runs `run_import_worker_tick`
   every 30 minutes as the safety net for a retry whose wait is over, a worker
   that died (its lease runs out) and a lost call (`20261222100000`). A run
   that ends exactly where it was claimed (a books import told to slow down)
   is left to that tick, so a job that is not moving cannot loop. The row's
   `claim_mark` column remembers where each claim started.
3. The worker claims a job under a 3 minute lease and runs it in slices:
   `parse` (core's `readImportSelection`, entries saved as `_entries.json`),
   `resolve` (100 titles per slice against TMDB, `_resolved.json`), then
   `write` (core's planner and writers through an injected service-role
   client). Each slice checkpoints the row; a timed-out run resumes.
4. Anything the preview would have asked about (no confident match, a possible
   duplicate) is not written. It is saved as `_review.json` and the Home card
   offers "Finish matching", which opens the import page's preview on exactly
   those entries (`/import?job=<id>`).
5. Uploads and intermediate files are deleted when the job finishes or fails
   for good. `_review.json` is removed when the user finishes the review
   (`finishImportJobReview`, which also zeroes `review_count`), swept by the
   worker after 30 days (`run_import_review_sweep`, daily cron, posts
   `{"action":"sweep"}` with the Vault bearer), and cleared with the rest of
   the user's `import-uploads` folder by `delete-account`.

Plex: the worker needs a server and profile on the integration. The
onboarding panel (web and mobile) lists them once Plex is connected, and
`usePlexSource(userId, { autoPick: true })` picks the only server and the only
profile itself, so most people never see the chips.

Web only: a blocked Trakt popup sends the tab to Trakt instead. The step-one
picks are parked in sessionStorage (`utils/onboardingStash.js`) on the way out
and restored when `?import=trakt` brings the flow back.

The parse / match / plan / write code is the apps' own pipeline, bundled from
`packages/core/importEngine.js` into
`supabase/functions/_shared/importEngine.generated.js` by
`scripts/build-import-engine.mjs`. `pnpm run lint` fails when the bundle is
stale; run `pnpm run import-engine` after touching the import pipeline.

## Where imports start

- Onboarding's switching-apps step (`apps/web/src/pages/OnboardingScreen.jsx`):
  two lanes of source tiles (`components/ImportSourceLanes.jsx`), a sheet or
  dialog per source (`components/ImportSourceDialog.jsx`), state in
  `hooks/useImportStart.js`. A second pick queues; the pill above the next
  step follows the running job.
  Mobile mirrors it in `apps/mobile/app/onboarding/seed.tsx` with
  `components/ImportSourceLanes.tsx` and `hooks/useImportStart.ts`.
- Settings › Connections › Your sources (`components/SettingsSources.jsx`):
  one row per connected account or file source with a job in the last 90
  days (`readImportJobs(userId, { history: true })`), a detail per source
  (history, automatic toggle, import again, remove), and "Add a source",
  which opens the same lanes and dialog. The old Integrations group and the
  flagged Watch tracking block are gone; `useTrackingJobs` still feeds the
  automatic toggle and duplicate reviews from the detail.
- Home's card (`components/ImportJobCard.jsx`) shows the running job (with
  what waits behind it) and every finished job not yet dismissed.
- A same-tab OAuth round trip (Simkl, or Trakt with the popup blocked) comes
  back as `?import=<source>` on the page it left, which reopens the dialog.
  Trakt and Simkl jobs carry `entry` = `onboarding`, `settings` or
  `import_page`.

## Deploying

- The migrations apply to production on merge. They create the bucket, the
  table, the RPCs, the kick trigger and the two cron entries (worker tick
  every 30 minutes, daily review sweep).
- Deploy the function: `supabase functions deploy import-worker`. It is
  declared in `config.toml` with `verify_jwt = false` (it verifies the service
  bearer or the user JWT itself).
- Secrets the function reads: `TMDB_API_KEY` (already set for other functions),
  and the flags the apps read as `VITE_IMPORT_EVENTS_ENABLED` /
  `VITE_IMPORT_ANNOTATIONS_ENABLED`: set `IMPORT_EVENTS_ENABLED` and
  `IMPORT_ANNOTATIONS_ENABLED` to the same values on the project, or a
  background import will take the legacy title-summary path while the page
  takes the event path. `TVTIME_IMPORT_ENABLED` likewise.
- Checked every night on Staging: `.github/workflows/staging-import-e2e.yml`
  runs `pnpm run staging:import-e2e` (four files through upload, queue, worker
  and save).
- **Production state (2026-11-11, approved by Savannah):** `IMPORT_EVENTS_ENABLED`
  and `IMPORT_ANNOTATIONS_ENABLED` are `true` on the function, and
  `VITE_IMPORT_EVENTS_ENABLED` / `VITE_IMPORT_ANNOTATIONS_ENABLED` are set on
  the `plot` Pages project. TV Time import was off until 2026-12-04, when
  Savannah asked for it to be on for everyone: the apps and the worker now
  treat it as on unless their setting is `false` (`VITE_TVTIME_IMPORT_ENABLED`,
  `EXPO_PUBLIC_TVTIME_IMPORT_ENABLED`, `TVTIME_IMPORT_ENABLED`). A
  `TVTIME_IMPORT_ENABLED=false` secret left on the function keeps background
  TV Time imports off while the page offers them, so remove it. Mobile's
  `EXPO_PUBLIC_IMPORT_EVENTS_ENABLED` / `EXPO_PUBLIC_IMPORT_ANNOTATIONS_ENABLED`
  must be set on the EAS `production` environment before the next store build.
  Staging's function has both on since 2026-11-17, to match production: with
  them off, Staging took the legacy save path and could not show that the
  worker's saves were being refused in production (2026-11-11 to 2026-11-16).
  The apps' own switches on Staging builds are a separate setting.
  Imported ratings and reviews are saved to `imported_annotations` and the data
  export, but no screen shows them yet.
- Check how imports are doing with `pnpm run imports:report` (last 24 hours by
  source and status) or `-- --user <id prefix>` for one account. It prints
  counts only, read-only.
- The cron needs the Vault secrets `edge_webhook_bearer` and
  `edge_webhook_base_url` that the alert jobs already use.
- `trakt-sync`, `media-sync` and `simkl-sync` gained an internal mode (service
  bearer plus `user_id`) for the worker; redeploy them too.

## Watching it

`select id, user_id, source, status, phase, progress_done, progress_total,
imported, review_count, last_error, attempts from public.import_jobs order by
created_at desc limit 20;`

A job in `retry_wait` retries with backoff up to five attempts, then `failed`
with `last_error` shown on the Home card. `cancelled` is the user's Cancel.

## When a save fails

Saves go in batches of 50, and every writer is keyed (`source_key`, or the
title for the legacy history upsert), so saving the same batch twice adds
nothing twice. Two layers use that (`packages/core/importRetry.js`):

1. **The batch.** A batch that fails on something passing (no response, a
   timeout, a 5xx, 408 or 429) is tried again after about 0.4 s and 1.2 s. A
   refusal (permission, validation, a constraint, a switched-off importer, the
   free list allowance) is not retried. One import waits at most 8 s in total,
   so an outage cannot hold a job past its lease. The page's import does the
   same.
2. **The job.** If rows are still unsaved after that and the reason was a
   passing one, the worker does not finish the job as `partial`. It keeps the
   upload, records how many rows are saved so far in `checkpoint.saved`, and
   fails the slice so the job goes to `retry_wait` and runs the write again
   (30 s, 1 min, 2 min: `BACKGROUND_WRITE_RETRIES` in `importBackground.js`).
   Rows saved by an earlier run come back as duplicates, so the worker adds
   `checkpoint.saved` back into `imported` and takes it out of `duplicates`.
   After the third retry, or straight away for a refusal, the job finishes as
   `partial` with `failed` set, as it always did. A write that saved nothing
   at all still retries up to the job's five attempts and ends `failed`.

Each retry logs `write left N entries unsaved (<kind> <code> <status>);
retrying` to PostHog through `reportError`. `import_jobs` has no column for
the reason, so a job that ends `partial` does not record why its rows failed.
