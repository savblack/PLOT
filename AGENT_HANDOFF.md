# cleanup-safe-batch

Status: active
Branch: agent/2026-12-18-cleanup-safe-batch
Updated: 2026-12-18T06:20:00.000Z

## In plain words

Savannah asked what could be removed from Plot to make it easier to look after and safer. After an audit she approved a first batch on 18 Dec 2026: delete Android leftovers, finished one-off scripts, unused app files, old docs and the marketing site's component gallery, tidy stale website claims, and act on six security items. This branch does that. Nothing a person using Plot sees changes.

## Done (all in the working tree, checks below)

- Android leftovers removed from the iPhone app's config, code and docs, plus `assetlinks.json` on the web app.
- Deleted: 7 one-off scripts, the old sign-in poster images (5.2 MB), `sharing-preview/`, eight unused letter images, `tasteOverlap.js` and tests, old design prototypes and dated docs, `apps/mobile/INTEGRATIONS_SETUP.md`.
- Marketing site Storybook removed (the directory is no longer a workspace member).
- Failure-alert emails send through Resend only; the service-role key is out of every alert step (18 workflows had the key, 9 do now).
- Weekly marketing job installs one pinned Grok build checked against a SHA-256.
- Newsletter signup limit counts each visitor's own address again.

## Found to need no change

- GitHub's `RESEND_API_KEY` is not stale: replaced 2026-11-11 and a test run that day sent mail with it alone.
- `PLOT_PAGES_SHARED_SECRET` is set on production: `og-card` and `title-page` answer 403 without it (checked 18 Dec).
- "7-day trial" and "private notes" on the website are true today. #1941 changes the trial wording on switch-on day.

## Left alone on purpose

- `apps/mobile/app/(app)/index.tsx:82` Android branch: #1995 is editing that file.
- `apps/website/copy/`: #1941 edits it. Nothing reads it now; delete after #1941 merges.
- Follow-request wording in `apps/website/community.html`: depends on whether follows are deleted.
- Scripts kept because they are still in use or never run: `seed-title-sitemap`, `seed-title-keep-list`, `seed-title-editor-summaries`, `probe-*`, `install-tracking-scheduler.sql`, the two book and catalog Staging scripts, `rewrite-*`, `marketing/setup/*`.

## Checks

- `pnpm run check`: pass. `pnpm run edge:check`: pass (43 functions, 300 tests). `pnpm --filter @plot/mobile run typecheck`: pass. `pnpm run mobile:deps`: pass.
- `pnpm run test:unit`: web 852 pass, core 1939 pass and 1 skipped; scripts 151 of 152. The one failure is `titlePageIndexWrite.test.mjs`, which starts a local Postgres and cannot on this Mac (shared memory limit). Not touched here; CI decides.
- `test:website` 200 pass, `test:marketing` 294 pass, `test:workers` 126 pass.
- Not run: the pinned Grok install on a GitHub runner. Run the weekly batch with "writer check" once after merge.

## Next

Open the pull request, remove this file in the last commit, watch CI.

## Approvals

Given by Savannah on 18 Dec 2026: everything in "Done". Still hers to decide: the rest of the audit (hidden features, newsletter tooling, import long tail, unused tables, duplicate systems, self-merging automation).
