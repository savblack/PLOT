# Decide from a typed sentence (iPhone)

**In plain words.** On the iPhone Decide screen there is now a text box. Someone can type "a funny movie under 2 hours" and Plot sets the same answers the chips would and picks for them. It costs nothing to run and the words never leave the phone. It is built and checked on this Mac but has **not been tried on a real iPhone yet**, so it is not ready to merge. Savannah needs to do nothing until the next agent has run it on a phone.

- **Status:** paused, unfinished checkpoint
- **Goal:** let people type a Decide request as a sentence. iPhone only (Savannah, 16 Dec 2026).
- **Owner:** Claude Code, bb thread `thr_sxuhmyq9nr`
- **Branch:** `bb/value-proposition-of-plot-thr_sxuhmyq9nr`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_sxuhmyq9nr-1/PLOT` (a bb worktree, outside the main checkout, not nested in it)
- **Last updated:** 16 Dec 2026

## How it works

1. Plain rules read the clear parts of the sentence: movie or show, length, decade, language, rating, where it streams, kids, and the nine moods by their everyday words. `packages/core/pickerFromText.js`, `readPickerText()`.
2. Only when the rules find no mood and words are left over ("something to cheer me up"), the phone's own language model (Apple Intelligence, iOS 26 and later) is asked one question: is there a mood, and which one. `apps/mobile/modules/plot-language-model`.
3. Phones without that model still get the box. It works on the rules alone.

The first design asked the model to read the whole sentence. On the real model it got 12 of 27 right, because it invents details nobody typed. That is why the rules do most of the work. The comment at the top of `pickerFromText.js` records this.

## Done, with evidence

- Rules and the mood question, with 48 unit tests: `packages/core/tests/unit/pickerFromText.test.js`.
- The model code compiles for iPhone at the app's minimum iOS (16.4) and ran on this Mac against the Mac's on-device model: 14 of 19 vague sentences read acceptably, and the misses said "no mood" instead of a wrong one. Re-run with `node scripts/decide-from-text/try.mjs` (needs Apple Intelligence on, and to run outside the agent sandbox).
- Text box on the Decide card: `apps/mobile/app/(app)/tonight.tsx`, `DescribeField`.
- One analytics event, `tonight_request_described`, and `action_failed` (`tonight_describe`) when a sentence cannot be read. Neither carries the sentence. Documented in `docs/analytics/README.md`.
- The iPhone-only decision is written into `docs/agents/web-mobile-parity.md`.

## Checks

| Check | Result |
| --- | --- |
| `pnpm run lint` | pass, 0 errors |
| `pnpm --filter @plot/mobile run typecheck` | pass |
| `pnpm run copy:check`, `pnpm run core:check` | pass |
| `pnpm run test:unit` | web 830 of 830, core 1865 of 1866 with one skipped, scripts 152 of 153 |
| `pnpm run edge:check` | pass (outside the sandbox; inside it the script cannot write `/tmp/edge-lint.out`) |
| `pnpm run build` and `bundle:check` | pass with Node 22.17.1 (the version in `.nvmrc`). This Mac's Node is 22.14.0, where `vite build` fails before reading any source |

The one failing scripts test is `scripts/tests/titlePageIndexWrite.test.mjs`. It starts a temporary local Postgres and this Mac had no shared memory left for one ("could not create shared memory segment"). It does not touch this change.

## Not done

- **Never run on an iPhone or in the simulator.** `PlotLanguageModelModule.swift` (the thin bridge to the app) has not been compiled, because that needs the full iOS build. `StructuredAnswer.swift`, which does the work, has.
- The box's look and behaviour on the screen: spacing, the keyboard covering the card, VoiceOver, the "Working it out" line.
- The PostHog Tier 1 action does not include `tonight_request_described`. Decide whether it should.

## Exact next action

Make a development build (it adds native code, so an existing build will not show the model part; see `docs/ops/mobile-builds.md`), open Decide, and type: "a funny movie under 2 hours", "something to cheer me up", "what's the weather". Expect picks, picks, and the "couldn't work that out" line. Then fix what the run shows, open the pull request with the checks above and delete this file in the last commit.

## Worth knowing before merge

- `supabase/functions/_shared/importEngine.generated.js` changed by four lines (the new `tonight_describe` name is part of a file that bundle includes). Merging will make the deploy workflow redeploy the functions that use it. Nothing about how they behave changes.
- No approvals are outstanding. Merging and any production deploy still wait for Savannah's yes.

## Design step added 2026-12-16 (waiting on Savannah)

Savannah asked to design this on the iPhone Home screen before going further. Four
proposal frames are in Figma (file `IKQq2pMF7Z98NeiUs5GGnI`, page "Screens (Light)",
x 8170 to 9580, y -10000), cloned from the Stage B Home feed mockup `443:17422`:

- `453:17598` 1 Resting: cream glass field above the menu on every Home card.
- `454:17634` 2 Typing: field rides above the keyboard, go button, three suggestions.
- `454:17778` 3 Matches: picks open as a third top tab named "Matches" (Savannah chose the name 2026-12-17) in the same full-screen cards.
- `454:17720` 4 Could not work it out: the catalog message above the field.
- `453:17669` the note beside them.

The committed code still puts the box on the Decide screen's mood card. Do not move it
to Home until Savannah says yes to the frames. Open questions put to her: Home in
addition to Decide or instead of it.

## Simulator build, 2026-12-18

- Node on this Mac is now 22.24.0 (Homebrew `node@22`, linked ahead of the old
  22.14.0 in `/usr/local/bin`). `pnpm run build` passes with it.
- `npx expo run:ios --configuration Release --no-bundler` built with 0 errors.
  `PlotLanguageModelModule.swift` compiled and linked for the first time. The pods took
  about 20 minutes and the compile over an hour from cold.
- The app is installed and opens on a simulator made for this, "Plot describe test"
  (iPhone 17 Pro, iOS 27.0, id `8D8F2EB6-FCC1-4FA7-9C5E-E5B188DC6288`), pointed at Staging.
  It shows the sign-up screen.
- **Still not done:** nobody has signed in and typed a sentence. `simctl` cannot tap or
  type, and installing a tool that can (AXe) was refused by the agent's permission check.
  A person has to do the three sentences by hand in the Simulator app, with a Staging
  account, or approve a tap-and-type tool.
- PostHog Tier 1 needs no change: an understood request always goes on to fire
  `tonight_picks_drawn`, which is already in the Tier 1 action.
