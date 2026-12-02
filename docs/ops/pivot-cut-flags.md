# Pivot cut flags: Watch Together and Compare

Watch Together and Compare (taste overlap) are being retired from Plot. This is
PR 1 of 2: both features are hidden behind off-by-default flags. PR 2 deletes
the code.

## What is hidden

| Feature | Web flag | Mobile flag | Default |
|---|---|---|---|
| Watch Together (sessions, /together routes, /watch-with links, adding people to lists) | `VITE_SHOW_WATCH_TOGETHER` | `EXPO_PUBLIC_SHOW_WATCH_TOGETHER` | off |
| Shared/collaborative lists (viewing, editing, member lists, shared sections) | `VITE_SHOW_SHARED_LISTS` | `EXPO_PUBLIC_SHOW_SHARED_LISTS` | on |
| Compare / taste overlap (/compare, /u/:username/compare, compare nav, profile compare button) | `VITE_SHOW_COMPARE` | `EXPO_PUBLIC_SHOW_COMPARE` | off |

Watch Together and Compare default to off (set to `true` to restore). Shared
lists default to on (set to `false` to hide). Shared lists are independent of
Watch Together: existing shared lists stay visible and editable even while
Watch Together is off. The add-people/invite entry is hidden when Watch Together
is off; a note says sharing is being rebuilt.

## How to turn them on locally

Web: add to your root `.env`:

```sh
VITE_SHOW_WATCH_TOGETHER=true
VITE_SHOW_SHARED_LISTS=true          # already on by default; set false to hide
VITE_SHOW_COMPARE=true
```

Mobile: add to `apps/mobile/.env`:

```sh
EXPO_PUBLIC_SHOW_WATCH_TOGETHER=true
EXPO_PUBLIC_SHOW_SHARED_LISTS=true   # already on by default; set false to hide
EXPO_PUBLIC_SHOW_COMPARE=true
```

## Kill switches

All three flags have PostHog kill switches (`kill-watch-together`,
`kill-shared-lists`, `kill-compare`) that can hide them even when the env flag
is on. See `docs/ops/kill-switches.md`.

## Archive reference

The last commit on `main` before these features were hidden:
`a2b43171` (2026-12-02).

To see the full code with both features active, check out that commit.

## What PR 2 does

PR 2 deletes the feature code, routes, components, and copy. It also removes
the env flags, kill switch entries, and the marketing-site surfaces
(`apps/website/taste-match.html`, footer/nav links, and the
`functions/watch-with/` OG-tag route).

## Surfaces not hidden in PR 1

The marketing site (`apps/website/`) still has:
- `taste-match.html` (a static page linking to `app.theplot.tv/compare`)
- Links in `_partials/footer.html` and `index.html` nav
- Generated files (`footer.generated.js`, `titleRenderer.generated.js`)

The `functions/watch-with/[username]/[key].js` OG-tag route is still deployed.

These are deferred to PR 2 because they touch generated files and need
regeneration commands, and the app-side routes already 404 when the flags are
off, so the marketing links land on a not-found page.
