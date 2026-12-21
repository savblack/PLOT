# Describe search: count searches on the account

Status: active (draft pull request; not ready to merge)
Last updated: 2026-12-21

## In plain words

Plot is replacing the Decide page with a typed search box. Free accounts get 5 searches a day on iPhone and 3 on web. This branch adds the database side: it counts each search on the account (so clearing the browser no longer resets the count) and keeps what was typed, so Savannah can read what people ask for. No screen uses it yet.

## Record

- Goal: server-side daily allowance and a log of typed requests. Decisions are Savannah's, 21 Dec 2026.
- Branch `agent/2026-12-21-search-requests`, worktree `~/Developer/PLOT-worktrees/2026-12-21-search-requests`.
- Done: migration `20261221180000_search_requests.sql`, client `packages/core/searchRequests.js`, unit test, Staging test `scripts/staging-search-requests-test.sql`, `scripts/check-block-clause.mjs` entry.
- Checks passed: `pnpm run check`, core unit tests, `core:check`, `copy:check`, `migrations:contract`, `db:block-clause`, `pnpm run staging:test -- search-requests` (35 checks).
- Checks pending: `migrations:check` fails on main itself (two migrations share 20261221110000; PR #2065 fixes it, then merge main here). `db:migration-test` not run. `gen:db-types` not run (the table is not in production yet).
- A second agent read the migration; its must-fix items (size cap, flat ceiling, comment wording, timezone burst) are done.
- Next action: wire the screens (web Search, iPhone Home bar) to `recordSearchRequest`, with one PostHog event, after Savannah approves the Figma frames. Remove the device-only free pick in `tonightPicker.js` in that change.
- Approvals given: build the server count and keep the typed text.
- Approvals needed: merge (applies to production). Privacy: typed text is kept with no end date, is not in the data export, and the privacy policy does not mention it. Savannah to choose: add to export, delete after N days, or state it in the policy.
- Version note: Staging already records 20261221100000 from another branch, which is why this is 20261221180000.
