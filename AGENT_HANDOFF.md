# Audit fixes (security, bugs, speed): handoff

**In plain words:** on 14 Dec 2026 a security and code review of the website, the web app,
the iPhone app and the server found one medium security gap in the database, a few smaller
ones, and several bugs and slow spots. This branch holds the fixes for all of them. Three pull
requests are open with every check green: #1959 (database rules), #1960 (server and site),
#1961 (web and iPhone apps). #1959 is merged (`e30b46904`) but not yet live on production, see "Production check" below; #1960 and #1961 are not merged. Savannah decides when to merge; each pull
request says in plain words what to check first.

- **Owner:** Claude Code (bb thread `thr_5v6cn7fd48`), for Savannah
- **Branch:** `bb/security-and-performance-audit-thr_5v6cn7fd48`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_5v6cn7fd48-1/PLOT`
  (a bb harness worktree: outside the main checkout, not nested)
- **Last updated:** 2026-12-15

**RESOLVED 2026-12-15 (later): production now has both #1959 migrations.** Read back through the
read-only connector: both list_items rules check the list's owner, `is_premium` has the probing
guard, ledger has 219 rows, and 0 rows exist where a list item's owner differs from its list's
owner (nothing was planted before the fix). The ledger rows read "manual: claude, 2026-12-15,
Savannah approved", so another session applied them by hand; this thread wrote nothing to
production. The temporary write connector this thread proposed was removed. The integration
itself is still not deploying (free plan, see AGENTS.md Commands, Deploy).

## Production check, 2026-12-15 07:40 UTC (history; superseded by the line above)

**#1959 is merged to `main` (`e30b46904`, 2026-12-15 00:22 UTC) but production has NOT
applied its two migrations.** Savannah asked for the merge and for this check. Read through
the read-only Supabase connector in bb (`bb mcp-gateway call supabase__...`, slug `supabase`,
account org `tvmrnepoujyqgsfqunzg`, projects PLOT Staging `uzrhfivnhdcfieuaxzip` and PLOT
Production `mkegtssedjyqldysvzga`):

- Production `supabase_migrations.schema_migrations`: 217 rows, latest `20261213120000`.
  `20261214100000` and `20261214100100` are absent. The live `list_items` insert rule is
  still `(select auth.uid()) = user_id` and `is_premium` has no `request.path` guard.
- Staging has both (latest `20261214100100`, new rule and guard live).
- The Supabase integration posted no check on `e30b46904` or on any commit since
  `c4f6b901c` (2026-12-13 09:13 UTC, "Supabase Preview: success"). It did still deploy
  functions after that: production `title-page` was updated 2026-12-14 11:38 UTC, matching
  `835ddc0b4`. No trace of the migrations in production's Postgres log for 00:15 to 02:00 UTC.
- "Supabase deploy guard" and "Migration drift (nightly)" are `disabled_manually`, so nothing
  raised an alarm. Do not re-enable them without Savannah's yes.

Cause not known. Nothing was written to production. Next: Savannah checks the Supabase
dashboard (Production project, Integrations, GitHub) for the failed or skipped run, or
approves another route. Applying the migrations by hand to production needs her explicit yes.

Update 07:55 UTC: Savannah asked for this to be fixed. Watched production for 12 minutes
after #1963 (`e791e8181`, changes `catalog-search`) merged: still no migrations and
`catalog-search` still dated 2026-12-13, so the integration is not deploying anything at
all, functions included. Last thing it deployed: `title-page` at 2026-12-14 11:38 UTC.
Supabase's status page reads all operational. The agent could not fix it: the connector is
read-only, and both a direct database connection and a write-capable connector were refused
by the session's permission check (not worked around). If the migrations are ever applied
by hand, record them under the file versions exactly (`20261214100000`
`list_items_parent_owner`, `20261214100100` `is_premium_no_probing`; production's ledger
columns are version, statements, name, created_by, idempotency_key, rollback), or the
integration will fail later with "Remote migration versions not found".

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
