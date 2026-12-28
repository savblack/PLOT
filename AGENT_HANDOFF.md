# Handoff: social follow-ups (screening, community guidelines, Apple notes)

Status: active. Last updated 28 Dec 2026, late evening (Sydney).

## In plain words

Now that public profiles and following are back, this makes Plot refuse
objectionable usernames, names, bios and profile links when someone saves
them, puts Reporting and Blocking back in the community guidelines, and drafts
the note Apple's reviewer needs for the next iPhone build. Nothing here is
merged. Savannah has to say yes to the merge (it changes the production
database), and decide two things listed under "Needs Savannah".

## Record

- Goal: the four follow-ups Savannah asked for on 28 Dec after #2187 merged.
- Owner: Claude Code in bb thread `thr_karxq2dp89`.
- Branch: `agent/2026-12-28-social-followups`, from `main` at `1a00fc4c2`.
- Worktree: the bb harness worktree for that thread (not under
  `PLOT-worktrees/`; the harness opened it there).

## Done

- `supabase/migrations/20261228140000_screen_profile_text.sql`: terms table in
  the `private` schema, a matcher, and a trigger on `public.profiles` that
  refuses a signed-in person's changed username, display name, bio or links
  with SQLSTATE `PLT01`. Sign-up, the service role and existing rows are left
  alone.
- `scripts/staging-profile-screening-test.sql`: 14 checks, all pass on Staging.
- `packages/core/profileFields.js` (`isScreenedTextError`),
  `packages/core/copy/moderation.js` (`textNotAllowed`), and the four screens
  that save a name or bio on web and iPhone show that message.
- `apps/website/community.html`: Reporting describes the in-app option again,
  Blocking is back, one sentence on screened words.
- `docs/launch/app-review-notes.md`: draft paragraph for Apple, and what is
  still untrue in it. `docs/ops/app-store-listing.md`, `docs/ops/pivot-cut-flags.md`.
- Two of the four follow-ups needed nothing: the profile link preview wording
  and `docs/analytics/tiers.md` were already right on `main`.

## Checks

- `pnpm run check`: pass (0 errors, 127 warnings, same as `main`).
- Core unit tests 2,393 pass; web 859 pass.
- `copy:check`, `core:check`, `migrations:check`, `migrations:contract`,
  `db:block-clause`, `buttons:check`, `footer:check`, `csp:check`: pass.
- `staging:test -- profile-screening`: 14 of 14. `staging:test -- all`: 48 of 48 (before the reviewer fixes; the screening test was rerun after them).
- Not run: `db:migration-test` (no production database password on this
  machine), smoke tests.

## Needs Savannah

- Yes to merge (the migration applies to production on merge).
- Yes or no to creating the `@plotreader` demo account on production and
  having it follow `@plotreview`. It does not exist (read-only check, 28 Dec).
- Photo screening: needs an image-checking service. Not built, not decided.

## Not checked

- PostHog action 333110 itself. There is no PostHog connector in this session;
  the repo's notes about it are already right.
- The Apple draft has not been followed on a simulator.

## Review

A second agent read the migration before the pull request opened. It found no
risk to existing writes. Its false positives (therapist, Siriporn, "only fans",
Kike, kkk) and the trailing-digit workaround (admin1) are fixed and tested.
Left as they are, on purpose: usernames that sign-up builds from an email
address are not screened, repeated letters and non-Latin look-alike letters
get through, and the test does not exercise the insert path.
