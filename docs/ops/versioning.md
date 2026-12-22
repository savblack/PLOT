# Mobile app versioning

`apps/mobile` is the only package with a version. The web app, the marketing
site, and `packages/*` stay at `0.0.0` and deploy from `main` with no release
step. Their workflows are unchanged.

## Files

| File | Role |
| --- | --- |
| `apps/mobile/package.json` | `version` |
| `apps/mobile/app.json` | `expo.version` |
| `.release-please-manifest.json` | Last version release-please will bump from |
| `release-please-config.json` | Config for `apps/mobile` only |
| `apps/mobile/CHANGELOG.md` | Generated on the release PR. Not the public changelog. |

The current version is whatever `expo.version` says (`1.2.0` on 2026-11-11).
The app is not in the App Store yet. The plan was for `1.0.0` to be the launch
cut (#1428 set it), but release-please kept bumping after that, so the first
App Store version will be whatever number the submitted build carries. That is
fine: Apple accepts any first version number. What Apple does refuse is an
upload whose number has no matching version in App Store Connect, so the
version there is changed to match `app.json` before each build, never the
reverse. See the checklist in [app-store-listing.md](app-store-listing.md).

## What release-please does

[`.github/workflows/release-please.yml`](../../.github/workflows/release-please.yml)
runs once a week (Monday morning, Sydney), when started by hand (Actions,
"Release please", Run workflow), and at once when the release PR merges. It
ran on every push to `main` until 2026-12-22, which refreshed the release PR
and started a full CI run on it after every merge. To cut a release sooner
than Monday, run it by hand, wait for the release PR to update, and merge it.
It uses `googleapis/release-please-action` and the manifest files above. The
release PR is pushed with `AUTO_MERGE_TOKEN`, so CI runs on it like any other
PR.

A commit counts only when it touches `apps/mobile`. `feat` bumps the minor.
`fix` bumps the patch. `bump-minor-pre-major` is on, so before `1.0.0` a
breaking change bumps the minor too (`0.9.0` becomes `0.10.0`). It does not
become `1.0.0` on its own.

When those commits exist, release-please opens one PR that:

- bumps `package.json` and `expo.version` together (release type `expo`)
- writes `apps/mobile/CHANGELOG.md`
- updates `.release-please-manifest.json`

The release PR title looks like `chore(main): release mobile 0.9.1`. The
scope is the target branch, which is how release-please titles these PRs.

Merging that PR is the release. The merge changes
`.release-please-manifest.json`, which starts the same workflow, and it tags
`mobile-vX.Y.Z` and publishes a GitHub Release. `component` is `mobile`, the tag includes
`v`, and the separator is `-`.

The first release, `mobile-v0.10.0`, shipped on 2026-10-13. Since then
release-please reads history from the latest `mobile-v*` tag, so the config
no longer needs a `bootstrap-sha`.

## Build numbers stay on EAS

`apps/mobile/eas.json` keeps `cli.appVersionSource` set to `remote` and
`build.production.autoIncrement` set to `true`. Do not add `ios.buildNumber`
to `app.json`. The expo updater rewrites that
field when it is present, which would fight EAS. It does not add it
when it is absent.

## Cutting 1.0.0

The app is already past `1.0.0`, so this section is history. Do not use
`Release-As` to go back to a lower number: release-please would carry on from
there and the versions would stop matching the tags.

Put this footer in the commit message of the change that should ship as the
App Store launch:

```
Release-As: 1.0.0
```

GitHub squash merges keep the branch commit messages
(`squash_merge_commit_message` is `COMMIT_MESSAGES`). A footer that lives
only in the PR description is dropped.

Squash titles follow `COMMIT_OR_PR_TITLE`. A one-commit PR lands that
commit's subject. A PR with more than one commit lands the PR title. Both
have to be conventional commits.
An early step of [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)
checks the PR title, and on a one-commit PR it checks the commit subject too
(rules in [`scripts/lib/prTitle.mjs`](../../scripts/lib/prTitle.mjs)). Editing
a title does not start CI; after fixing one, re-run the failed job.
Allowed types are the usual conventional commit types, plus `content`, which
website copy PRs already use. A scope is optional.

Do not set `release-as` in `release-please-config.json`. That key keeps
forcing the same version on later runs. The commit footer applies once.

After `1.0.0` is released, turn `bump-minor-pre-major` off if a breaking
change should bump the major.

## Public changelog

Member-facing notes stay in `apps/website/data/changelog.json`. See
[changelog.md](changelog.md). New entries use the same semver:

```
pnpm run changelog:add --version X.Y.Z
```

The script still defaults to a calendar version (`YYYY.M.D`) when `--version`
is omitted. Don't use that default for new entries. The existing `2026.9.21`
entry stays as it is. A version string can appear only once, so fold the
ships for that app version into a single entry.
