# Handoff: the 14-day trial unlocks every Premium feature

Status: active (ready for review; not merged)
Owner: Claude (agent), for Savannah
Last updated: 2026-12-26

## In plain words

During an account's first 14 days, every Premium feature now works on web and iPhone:
lists past five, pinned shelves, custom artwork, following actors and directors, the live
calendar subscription, the smart lists weekly roll-up, themes and the app icon. After day 14
without Premium they lock again, exactly like themes: nothing is deleted. Lists stay and stay
editable, pins and artwork are kept but stop showing, follows are kept but stop alerting, and the
calendar link shows an empty calendar. Going Premium brings everything back.

Who is in the 14 days (Savannah, 26 Dec): every account gets one window, starting on the later of
sign-up and 1 Jan 2027. Existing accounts get 1 to 15 Jan; the first free-plan limit moves to 15 Jan.
Until 1 Jan nothing changes for anyone: themes and the app icon stay open for the same free accounts as today (core `premiumLooksOn`), the other extras stay locked, and the Home trial card is hidden. Done in the same migration by moving `free_type_rule.starts_at`.

What Savannah needs to do: review and say yes to merging. The merge changes the live database
(one migration) and redeploys edge functions. It must merge before 1 Jan 2027 00:00 UTC.

## Record

- Goal: Savannah, 25 Dec 2026, "yes, everything should unlock" during the 14 days.
- PR: https://github.com/savblack/PLOT/pull/2159 (open, not merged).
- Branch `agent/2026-12-26-trial-unlocks-all`, worktree `~/Developer/PLOT-worktrees/2026-12-26-trial-unlocks-all`.
- One rule: `packages/core/freeType.js` `premiumExtrasOn`, exposed as `useApp().premiumExtras` (web)
  and `useAppData().premiumExtras` (iPhone). Database twin: `premium_extras_on()` in
  `supabase/migrations/20261226100000_trial_unlocks_premium_extras.sql`.
- Also passed: `db:function-diff` against restored production (3 intended lines).
- 26 Dec window rework: all checks rerun and passed (check, test:unit, staging:test all 47/47, edge:check, mobile typecheck, db:function-diff, lifecycle Worker tests).
- Checks passed: copy, buttons, core, migrations, edge, lint (0 errors), test:unit, build,
  bundle, mobile typecheck, `staging:test -- all` (47/47, includes new `trial-extras`).
- Second review approved; fixes pushed (alerts toggle, 1000-list ceiling, nested CASE guard, no invented TMDB ids).
- Approvals needed: Savannah's yes to merge (production migration on merge). Formerly: a second agent's
  read of the diff (permission change).
- Not changed (hidden or pilot features, still Premium only): automatic tracking imports, the
  `media-sync` ongoing sync, streaming alert emails, watch together, taste overlap, collaborative list hosts.
