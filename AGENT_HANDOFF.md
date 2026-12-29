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

## Review and trial

- A second agent read the diff. No risk to existing saves. Applied: the check
  runs as a background task (the database caller hangs up after 5 seconds),
  never deletes a newer upload, covers subfolders, the update trigger fires
  only when the file changed, and `profiles.avatar_url` must be the person's
  own file in the bucket (production has 2 photos, both already that shape).
- `staging:test -- avatar-screening` 9 of 9, `-- list-name-screening` 5 of 5.
- The OpenAI key is in `~/.bb/thread-storage/thr_karxq2dp89/openai.env`
  (asked for through `bb secret request`). One real call with a plain test
  image, using the function's own request and verdict code: 200, clean.
- NOT proven: the function running on Supabase, and a flagged image being
  removed. `supabase:staging` cannot deploy or set secrets (403, the Staging
  token lacks the privilege), so there was no end-to-end run.
- PostHog action 333110 read on 29 Dec: it includes `favourite_added`. Nothing
  to change.

## Next

- Savannah's yes for: merging (three production changes), and setting
  `OPENAI_API_KEY` as an edge function secret on production. Until the secret
  is set, `screen-avatar` logs an error per upload and removes nothing.
- After both: upload a clean photo as a test account on production and read
  the function's log to confirm a full run.

## Known limits

- The photo check does not recognise hate symbols, and does not look at photos
  uploaded before it shipped.
- A removed photo just disappears; the person is not told why. Browsers that
  already loaded it may keep showing it from cache.
- Renaming a list to a refused name shows no message (rename screens show
  nothing on any failure). Importing a saved list with a refused name fails
  for that list.
