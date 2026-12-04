# signup-links

Status: done (PR open, waiting for Savannah's review)
Branch: agent/2026-12-04-signup-links
Worktree: ~/Developer/PLOT-worktrees/2026-12-04-signup-links
Owner: Claude Code session (Savannah asked: "Yes, sign-up links")
Updated: 2026-12-04

## In plain words

Where to watch can now show a small "Sign up for Peacock" style link under the
streaming services, with "Plot may earn a commission if you sign up." beside it.
It only appears for a service the title is on that the person has not picked in
settings. The list of services is empty until an affiliate program approves
Plot, so nothing shows yet. Adding one later is a one-entry change.

## Done

- `packages/core/signupLinks.js`: `SIGNUP_SERVICES` (empty, by region),
  `signupLinksFor`, `signupLinkClickProps`; 9 unit tests.
- Copy `MEDIA_PANEL.signUpFor` / `signUpCommission`; event `signup_link_clicked`
  in `analyticsEvents.js` and `docs/analytics/README.md`.
- Web `MediaPanel.jsx` + `app.css` (`.providers-signup`), iPhone `MediaPanel.tsx`.
- Visual check in Storybook with a temporary entry (reverted, not committed).

## Checks

- `pnpm run check`: pass (0 errors, 167 warnings, same as main)
- core unit 1601 pass; web unit 743 pass; mobile typecheck pass

## Next / approvals

- Savannah: join programs (Impact covers Paramount+, Peacock, Sling, Fubo; CJ
  covers Philo, Starz). When a link is issued, an agent adds an entry with the
  service's TMDB provider ids from a live TMDB response.
- Not merged by the agent.
