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

- Passed: `pnpm run check`, `pnpm run test:unit`, `pnpm run test:website`,
  `pnpm run edge:check` (38 functions, lint clean).
- Passed: `pnpm run db:migration-test` (the migration applied cleanly to a copy of
  production; run with the main `.env` sourced and Postgres 17 on PATH).
- Passed on Staging: `node --env-file-if-exists=.env scripts/staging-audiobook-e2e.mjs`
  (20 checks: search, Plot-hosted cover, no listing or upload by a client, narrator and
  length on open, nothing blanked by a second search, book and audiobook link both ways).
- A second agent read the first commit's diff before the pull request opened; its
  findings are fixed.

## Added after the first review (Savannah, 30 Dec 2026)

- Fewer Hardcover requests: answers remembered for an hour, no search under three
  characters, and a pause when Hardcover answers 429 (`catalogHardcover.ts`).
- "Also as" links a book to its audiobook and back, by title and author, from the catalog
  only (`alsoAs.ts` `formatLinks`, `sameWorkOtherFormat` in core). Apps ask with `formats: true`.
- Privacy and Terms name Hardcover; Terms section 5 has a "Copyright" paragraph.
- The "audiobooks" and "listen" wording (SUH-687) is a separate pull request, to merge
  only after `HARDCOVER_API_TOKEN` is set in production.

## Staging was changed

- Migration `20261230120000` is applied and recorded on Staging.
- `HARDCOVER_API_TOKEN` is set as a Staging function secret.
- `catalog-search` on Staging is this branch's build, so audiobooks already show in
  local dev and in previews.

## Next action

1. Savannah's yes to merge. Then: delete this file, `gh pr ready`, and
   `pnpm run pr:merge -- 2214 --wait` (the migration applies to production on merge).
2. After merge: set `HARDCOVER_API_TOKEN` in production (needs her yes), check one search.
3. Then merge the wording pull request and update the App Store text (SUH-687).

## Approvals

- Given: use Hardcover on its published rules; build this on a branch (Savannah, 30 Dec 2026).
- Given: the readers-saved count for ordering; the Privacy and Terms wording; running
  `db:migration-test` (Savannah, 30 Dec 2026).
- Still needed: merging (the migration applies to production on merge) and setting
  `HARDCOVER_API_TOKEN` in production.

## Not in this branch

- Putting the "audiobooks" and "listen" wording back (SUH-687): its own pull request.
- A stored (database) memory of Hardcover's answers, if the limit is ever reached in practice.
