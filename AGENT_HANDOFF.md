# Handoff: person alerts on the device

Status: active (agent, 2026-12-24)

## Plain words
Following actors and directors comes back, and Plot tells you in Notifications when someone you follow has a new film or series announced or out. The phone or browser does the checking when the app opens, once a day, so the server does no extra work. Season-ready alerts stay off.

## Record
- Branch `agent/2026-12-23-person-alerts`, worktree `~/Developer/PLOT-worktrees/2026-12-23-person-alerts`.
- Core: `packages/core/personAlerts.js` (rules), `usePersonAlerts.js` (store + runner), `useNotifications.js` (merge), `features.js` (split: `SEASON_READY_ALERTS_ENABLED`).
- Apps: web `App.jsx` runner; iPhone `components/people/PersonAlertsRunner.tsx` in `app/_layout.tsx`.
- Analytics: `person_followed` via `onPersonFollow`; `action_failed` `person_follow` / `person_unfollow`.
- No migration. Server job `premium-alerts-people` stays paused.

## Next
Run checks (check, test:unit, copy:check, core:check, storybook, mobile typecheck, edge:check because importEngine.generated.js changed), screenshots, PR (draft).

## Approvals
None needed beyond the brief. Owner questions listed in the PR.
