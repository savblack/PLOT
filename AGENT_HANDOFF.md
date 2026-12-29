# Handoff: screen list names and profile photos

Status: active. Last updated 29 Dec 2026.

## In plain words

Plot now refuses objectionable list names, and checks each newly uploaded
profile photo with OpenAI's moderation service, removing one that shows sexual
content, gore or self-harm. Nothing is merged. The photo check does nothing
until an OpenAI key is set on the server, which needs Savannah.

## Record

- Goal: Savannah's 29 Dec request: fix the stale @plotreader line, screen list
  names, screen photos (she chose OpenAI moderation), and connect PostHog.
- Owner: Claude Code in bb thread `thr_karxq2dp89`.
- Branch: `agent/2026-12-29-screen-photos-lists`, from `main` at `0b2f577e9`.
- Worktree: the bb harness worktree for that thread.

## Done

- `supabase/migrations/20261229100000_screen_list_names.sql` and
  `scripts/staging-list-name-screening-test.sql` (5 of 5 on Staging).
- `packages/core/customListCreation.js`: creating a list with a refused name
  shows the shared message. Renaming shows nothing new: the rename screens
  already show nothing on any failure, and that was left alone.
- `supabase/functions/screen-avatar/`, `_shared/avatarScreening.js` and its
  test, `supabase/config.toml`, `supabase/migrations/20261229110000_screen_avatars.sql`,
  `scripts/staging-avatar-screening-test.sql` (4 of 4 on Staging).
- Privacy policy names OpenAI (`apps/website/privacy.html`,
  `apps/web/src/pages/PrivacyPage.jsx`); community guidelines, review notes and
  `docs/ops/monitoring.md` updated.

## Checks

- `pnpm run check` pass; core unit tests 2,394 pass; `edge:check` pass (38
  functions, 440 shared tests); `copy`, `core`, `migrations`,
  `migrations:contract`, `db:block-clause`, `footer`, `csp` checks pass.

## Next

- Get `OPENAI_API_KEY` from Savannah through `bb secret request` (never in
  chat). Deploy `screen-avatar` to Staging, set the secret there, upload a
  clean and a flagged test image, confirm one stays and one goes.
- A second agent reads both migrations before the pull request opens.
- Production: setting the secret and merging both wait for Savannah's yes.
- PostHog: connection was added on 29 Dec; sign-in card errored once, retry
  `bb_mcp_sign_in` for `posthog`, then read action 333110.

## Known limits

- The photo check does not recognise hate symbols, and does not look at photos
  uploaded before it shipped.
- A removed photo just disappears; the person is not told why.
