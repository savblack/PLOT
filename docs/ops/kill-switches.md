# Kill switches

A kill switch hides one feature of the web app without shipping a new version.
Use one when a feature is broken in production and the fix will take longer
than a few minutes.

To take the whole of theplot.tv and app.theplot.tv down behind a "back soon"
page instead, see `apps/web/workers/maintenance/README.md`.

## Turn one on

1. PostHog, project Plot, Feature flags.
2. Open the flag for the feature and switch it **on** (Enable). The flag's
   release conditions stay at 100%; do not target people, because the app
   reads every switch with one fixed id (`plot-kill-switches`), not the
   visitor's.
3. Within five minutes of their next look at the tab, every open copy of the
   app has the new answer, and the person's next click in the app is a full
   page load without the feature. Anyone opening the app afterwards never sees
   it.

Turn it **off** again once the fix is live. The feature comes back on each
person's next page load.

| Flag | Hides |
|---|---|
| `kill-pricing-page` | `/pricing` and `/plans` (both send people to `/app`) |
| `kill-apple-login` | The "Continue with Apple" button. Email sign-in stays. |
| `kill-google-login` | The "Continue with Google" button (only shown once Google login is launched) |

`kill-watch-together` and `kill-compare` were removed on 2 Dec 2026 when
Watch Together and Compare were deleted from the app.

A switch can only take a feature away. It never turns on a feature the app's
launch settings (`apps/web/src/launchFeatures.js`) leave off.

## When the fix agent turns one on

Decided by Savannah on 2026-11-13: the fix agent may hide a broken feature by itself,
under these rules. Changed on 2026-12-22, when GitHub Issues was retired: the request
no longer needs an open GitHub issue labelled `incident`, and it no longer emails.

- Only when an outage is clearly tied to that feature (an urgent email, a failing
  check or a report naming it). The agent gives that reason, in one sentence, when it
  asks.
- Only **on**. Neither the agent nor any automation turns a switch off. A
  person does that in PostHog once the fix is live.
- Every flip leaves a `KILL-SWITCH-LOG` line and a summary in the workflow run, with
  who asked and the reason. PostHog's own flag history records it too. It sends no
  email and opens no issue: the outage that led to it has already sent the urgent
  email, and the agent says in its own reply that it hid the feature.

How: the agent never holds the PostHog key. It asks the
`.github/workflows/kill-switch.yml` workflow, which holds
`POSTHOG_KILL_SWITCH_KEY` (a PostHog personal key scoped to
`feature_flag:write` on project 471234 only). There is one way in:

```bash
gh api repos/savblack/PLOT/actions/workflows/kill-switch.yml/dispatches \
  -f ref=main -f 'inputs[switch]=kill-pricing-page' \
  -f 'inputs[reason]=The pricing page shows a blank screen since the 14:02 deploy'
```

or, in GitHub: Actions, "Kill switch on", Run workflow.

The second way in, adding the label `kill-switch:<flag>` to an incident issue, was
removed with GitHub Issues. Nothing else changed: the workflow still refuses any flag
not in its fixed list, refuses a real switch with no reason, and has no "off" path.
Agent PRs can never auto-merge a change to the workflow or its script
(`autoMergePolicy.mjs`).

`kill-switch-drill` (flag id 1071543) is a practice switch the app never
reads. It needs no reason. Use it to test the workflow, then turn it
off again in PostHog.

## Limits

- Web only for now. The mobile app keeps its build settings.
- Production hosts only. Previews and localhost ignore the switches.
- If PostHog is unreachable, the app uses the last answer it saw, and with
  none, the launch settings. A switch failing never hides a feature.
- Checkout has its own server switch (`STRIPE_CHECKOUT_ENABLED` on the
  billing functions), which also stops the server side. A kill switch only
  hides the screen.

## Add one

Add the feature to `KILL_SWITCHES` in `packages/core/killSwitches.js`, apply
`featureOn()` to its launch setting in `apps/web/src/launchFeatures.js` (and
add it to `LAUNCH_DEFAULTS`), and create the `kill-<feature>` flag in PostHog,
inactive, rollout 100%.
