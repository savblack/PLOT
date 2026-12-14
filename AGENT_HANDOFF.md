# Audit fixes (security, bugs, speed): handoff

**In plain words:** on 14 Dec 2026 a security and code review of the website, the web app,
the iPhone app and the server found one medium security gap in the database, a few smaller
ones, and several bugs and slow spots. This branch holds the fixes for all of them. Three pull
requests are open with every check green: #1959 (database rules), #1960 (server and site),
#1961 (web and iPhone apps). Nothing is merged. Savannah decides when to merge; each pull
request says in plain words what to check first.

- **Owner:** Claude Code (bb thread `thr_5v6cn7fd48`), for Savannah
- **Branch:** `bb/security-and-performance-audit-thr_5v6cn7fd48`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_5v6cn7fd48-1/PLOT`
  (a bb harness worktree: outside the main checkout, not nested)
- **Last updated:** 2026-12-15

## State (2026-12-15)

This branch is a CHECKPOINT of all the work in one place. It does not merge. The work that
merges is three pull requests cut from it by path, each from `origin/main`, touching
different files, mergeable in any order:

| Pull request | Branch | Latest commit | Checks |
|---|---|---|---|
| #1959 database rules | `agent/2026-12-15-audit-db-rules` | `f0a3ecd8e` | all green, incl. Staging SQL tests (13/13 on `list-item-owner`) and `migration-test` |
| #1960 server and site | `agent/2026-12-15-audit-server-site` | `7908dee8e` | all green |
| #1961 web and iPhone apps | `agent/2026-12-15-audit-apps` | `486643eb2` | all green |

None of the three branches contains this file, so there is nothing to delete before merge.
This checkpoint branch can be deleted once the three are merged.

## Next action

Nothing until Savannah decides to merge. After #1960 merges, switching on the caller check
needs `PLOT_PAGES_SHARED_SECRET` set in this order: Cloudflare Pages app project, Pages
website project, redeploy both and check a title page and a share card, then Supabase
production function secrets. Before the next App Store build, test on an iPhone: sign-in
by emailed link (cold and warm start), sign-up confirmation, Google, tapping a link while
signed in, and a long imported history in My Lists.

## Not verified

- Nothing was run in a browser, on a phone, or against a live service.
- `db:function-diff` was not run.

## Approvals

- Given: Savannah asked for every flagged issue to be fixed and reported (14 Dec 2026).
- Still needed: merging each pull request; setting the secret above; the iPhone test.

## Decisions made (and why)

- Simkl sync left free: README, plan copy and a unit test say manual Simkl sync is free by
  design. The audit item was a false alarm.
- `list_items` unique key left as `(list_id, tmdb_id)`: trakt-sync, media-sync and four
  SQL functions upsert on it, and installed iPhone builds delete by number only. The apps
  now tell a movie from a show themselves.
- Favourites still load while the heart is hidden: My Lists counts an old favourite as
  "started", so skipping the read would show the activation nudge wrongly.

## Follow-ups not done

- Onboarding says "Nothing changes on Simkl until you choose Sync now" but an onboarding
  import pushes to Simkl (`supabase/functions/import-worker/index.ts`).
- `alert-email-delivery` can send a duplicate email after a timeout.
- `packages/core/useCustomLists.js` has the movie/show flaw for custom lists (its remove is
  an RPC, so it needs a migration).
- iPhone wrapped poster grids still draw every poster.
- Count rows already planted in other people's watchlists (read-only query in the header of
  `20261214100000_list_items_parent_owner.sql`).
- Smaller audit items never raised to Savannah: bare `auth.uid()` in three newer policies,
  `media_integrations` writable columns, 12-character invite keys, sitemap 1,000-row cap.
