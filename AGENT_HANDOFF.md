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

- Passed: `pnpm run check`, `pnpm run test:unit`, `pnpm run edge:check` (465 Deno tests,
  38 functions).
- Pending: `pnpm run db:migration-test`, a run against Staging, a second agent's read of
  the migration.

## Next action

1. Try it on Staging: apply the bucket migration, set the secret, deploy `catalog-search`,
   search and open one audiobook.
2. Open the draft pull request.

## Approvals

- Given: use Hardcover on its published rules; build this on a branch (Savannah, 30 Dec 2026).
- Still needed: merging (the migration applies to production on merge), setting
  `HARDCOVER_API_TOKEN` in production, adding Hardcover to the Privacy page's list of
  sources, a takedown contact for covers.

## Not in this branch

- Linking a book to its audiobook ("Also as").
- Putting the "audiobooks" and "listen" wording back (SUH-687).
