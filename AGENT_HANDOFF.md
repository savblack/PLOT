# Audiobooks from Hardcover

**In plain words:** search can now find audiobooks. They come from Hardcover, a book
database whose published rules allow a paid app to use facts about books (Savannah
confirmed this on 30 Dec 2026). Plot keeps its own copy of each cover, because those
rules forbid showing covers straight from Hardcover's servers. Nothing is live yet: this
is a branch, and production needs a key set and a yes before anyone sees audiobooks.

Status: active
Owner: Claude Code (bb thread thr_xisstmfxpn)
Last updated: 2026-12-30
Tracker: Linear SUH-687 (put the "audiobooks" and "listen" wording back once this is live)

## Goal

Audiobooks show up in search on web and iPhone, open to a page with narrator and length,
and can be saved, using Hardcover as the source.

## Branch and worktree

- Branch: `bb/estimate-audiobook-arrival-time-thr_xisstmfxpn` (bb made it; not renamed to
  `agent/...` because bb tracks the thread by this name)
- Worktree: `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_xisstmfxpn-1/PLOT`
  (a bb worktree outside the main checkout, so not nested)

## Done

- `packages/core/mediaCatalog.js`: `normalizeHardcoverAudiobook` (a search result) and
  `hardcoverAudioDetail` (narrator, length, Audible id). Bundle regenerated.
- `supabase/functions/_shared/catalogHardcover.ts`: search, detail, and `hostCovers`
  (copies a cover into the `catalog-covers` bucket; Hardcover's address is never stored).
- `supabase/functions/catalog-search/index.ts`: new kind `audiobook`; left out of "all"
  while `HARDCOVER_API_TOKEN` is not set, so nothing changes on a project without the key.
- `supabase/functions/_shared/catalogBooks.ts`: `cacheItems` writes `media_audiobook`.
- `supabase/migrations/20261230120000_catalog_covers_bucket.sql`: the public bucket, no policies.
- Settings credit "Audiobook details come from Hardcover." on web and iPhone.
- `AGENTS.md` "Settled external approvals" and three docs record the Hardcover decision.
- Hardcover's live answers were checked on 30 Dec 2026 with the key in the main `.env`
  (`HARDCOVER_API_TOKEN`): the search document has no length or narrator, the default
  audio edition has both, covers are on `assets.hardcover.app`.

## Checks

- Passed: `pnpm run check`, `pnpm run test:unit`, `pnpm run edge:check` (38 functions,
  lint clean).
- Passed on Staging: `node --env-file-if-exists=.env scripts/staging-audiobook-e2e.mjs`
  (17 checks: search, Plot-hosted cover, no listing or upload by a client, narrator and
  length on open, nothing blanked by a second search).
- A second agent read the diff before the pull request opened. Its findings are fixed:
  a year-only date no longer counts as a release day, a later search cannot blank a
  stored cover, narrator or length, and the migration's guard also refuses a storage
  policy tied to no bucket.
- NOT RUN: `pnpm run db:migration-test`. It restores a copy of production, and the
  session's permission check refused that. It must pass before merge.

## Staging was changed

- Migration `20261230120000` is applied and recorded on Staging.
- `HARDCOVER_API_TOKEN` is set as a Staging function secret.
- `catalog-search` on Staging is this branch's build, so audiobooks already show in
  local dev and in previews.

## Next action

1. Savannah: say yes to running `pnpm run db:migration-test`, or run it from the main checkout.
2. Then: delete this file, `gh pr ready`, and merge with `pnpm run pr:merge -- <number> --wait`
   once Savannah says yes (the migration applies to production on merge).
3. After merge: set `HARDCOVER_API_TOKEN` in production (needs her yes), then SUH-687.

## Approvals

- Given: use Hardcover on its published rules; build this on a branch (Savannah, 30 Dec 2026).
- Still needed: merging (the migration applies to production on merge), setting
  `HARDCOVER_API_TOKEN` in production, adding Hardcover to the Privacy page's list of
  sources, a takedown contact for covers.

## Not in this branch

- Linking a book to its audiobook ("Also as").
- Putting the "audiobooks" and "listen" wording back (SUH-687).
