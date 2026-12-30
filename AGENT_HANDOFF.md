# Handoff: website alert switches on the first Settings screen

**Status:** active. Draft pull request open, not merged. Last updated 30 Dec 2026, about 13:20 (Sydney).

## In plain words

On the website, the two alert switches (watchlist alerts and episode alerts) now sit on the first Settings screen under "Alerts", the way they do in the iPhone app. Before, they were one tap in, under More, then Viewing. Savannah asked for this on 30 Dec ("do all of this", quoting the follow-up list after #2197 merged). She has not yet asked for this branch to be merged.

## Record

- Branch `bb/web-settings-alerts-front-list-thr_d8aek5989c`, off `origin/main` at `95c98a5c2`. Worktree: the bb thread worktree `thr_d8aek5989c-1/PLOT`.
- `apps/web/src/components/stageB/SettingsStageB.jsx`: builds the Alerts card and passes it to the view as `alerts`.
- `apps/web/src/components/stageB/SettingsStageBView.jsx`: draws `alerts` after the account card, first screen only.
- `apps/web/src/components/StreamingAlertsSettings.jsx`, `EpisodeAlertsSettings.jsx`: rows are now `.st-row` markup; `MutedFilmsSettings` is an `.st-group` card.
- `apps/web/src/components/SettingsView.jsx`: the Viewing section no longer draws them.
- `apps/web/src/components/stageB/SettingsStageB.css`: the Alerts card is hidden while its two reads are still loading.

## Checks

`pnpm run check` exit 0 (127 warnings, main's count); `copy:check`, `core:check`, `buttons:check`, `colors:check` pass; unit tests 865 + 2418 + 159 pass; Storybook 173 of 173. Seen in a real browser on a local server, signed in to the Staging test account: Alerts card first at 1280px and 390px, the episode switch turned off and back on and held its value, Viewing no longer lists them, no page errors.

## Not done / next

- No story draws the Alerts card (it needs live hooks); only the browser run covers it.
- Web locks Premium themes (and shows the Premium chip) during the 14-day trial, while iPhone opens them (`looksOn`). Existing difference, not touched.
- Same-day episode alerts for streaming shows: investigated, nothing built. Findings were given to Savannah in chat on 30 Dec; best fit is to let the existing 12:00 UTC run include today's episodes for an allow-list of streaming networks. Waits for her decision.
- A new iPhone build (Actions, "Mobile — iOS store build") was not started; it sends to TestFlight testers, so it waits for her yes.
- Remove this file in the last commit before merge.
