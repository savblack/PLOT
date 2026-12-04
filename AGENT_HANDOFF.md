# remove-justwatch-partner

Status: done (PR open, waiting for Savannah's review)
Branch: agent/2026-12-04-remove-justwatch-partner
Worktree: ~/Developer/PLOT-worktrees/2026-12-04-remove-justwatch-partner
Owner: Claude Code session (Savannah asked: "Yes, remove it")
Updated: 2026-12-04

## In plain words

Plot had code for JustWatch's paid partner feed (prices and direct store links). Plot
doesn't pay for it, and neither Supabase project has the key, so the code never did
anything. This removes it. Where to Watch looks exactly the same: it already came only
from TMDB's free data.

## Done

- Deleted `supabase/functions/watch-availability/` and its `config.toml` entry.
- Removed `fetchVerifiedAvailability` (and its cache/retry) from `packages/core/availability.js`,
  its tests, and the `watchAvailabilityUrl` config setting.
- Web and iPhone `MediaPanel` now build offers from TMDB only.
- Regenerated `importEngine.generated.js` (it bundles core config defaults).
- Checked 2026-12-04: `supabase secrets list` (names only) on production
  `mkegtssedjyqldysvzga` and Staging `uzrhfivnhdcfieuaxzip`; no `JUSTWATCH_PARTNER_TOKEN`.

## Checks

- `pnpm run check`: pass (lint 0 errors, 167 warnings vs 168 on main; build; bundle size)
- `pnpm --filter @plot/core run test:unit`: 1579 pass, 0 fail
- `pnpm --filter @plot/web run test:unit`: 743 pass, 0 fail
- `pnpm --filter @plot/mobile run typecheck`: pass
- `pnpm run edge:check`: 42 functions clean

## Next / approvals

- Savannah reviews and merges the PR (not merged by the agent).
- After merge, the deployed `watch-availability` function stays on production until
  deleted. Needs Savannah's yes: `supabase functions delete watch-availability --project-ref mkegtssedjyqldysvzga`
  (and the same for Staging if it was ever deployed there).
- Optional: delete `JUSTWATCH_PARTNER_TOKEN` from the main checkout's local `.env`.
