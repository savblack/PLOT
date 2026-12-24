# Handoff: one button system, part 2 (agent/2026-12-24-button-system-rest)

Status: paused for review. Owner: Claude (button-system subagent). Last updated 2026-12-24.

**Plain words:** the rest of the screens moved onto the one set of button styles. Waiting on Savannah's look at the screenshots; do not merge without her.

- PR 1: #2149 (system, guard, Trakt/Simkl, Settings, import). This branch stacks on it.
- Done here: shared size scale (44/32), btn-on-image, title page, person page, Follow pills, Pick 5, For You, Home, profile, trial and paywall sheets, share card, imports, library.
- Left in scripts/button-baseline.json (follow-ups): auth pages (auth-cta), Home layout sheet arrows, season bulk, date-group actions, smart-list rule buttons, analytics consent, error page, region/timezone pickers, ImportView/ListSections row buttons; iPhone pink fills (55, mostly chips).
- Checks passed: pnpm run check, buttons/copy/core/colors checks, mobile typecheck, test:unit (only titlePageIndexWrite fails, known), Storybook 166 passed, smoke 136 passed.
- Screenshots: /Users/savannahblack/.bb/thread-storage/thr_5sp6hf7a2j/screenshots/button-system/
- Staging test account plot-test+btnsys1224a@theplot.tv: delete at the end (see report).
- Delete this file before merge.
