# Design review fixes (Figma library + one new colour token)

**In plain words:** A design review of the Plot Figma library found four problems. All four are fixed in Figma. One small code change keeps the code's colour list in step with Figma: a new outline colour, `--border-control`, that is easy enough to see on every theme. Nothing in the live app looks different yet, because no screen uses the new colour until the Core redesign is built.

- **Status:** paused (work complete, not yet a pull request)
- **Owner:** Claude Code (bb thread thr_yt8a8uw8av)
- **Branch:** `bb/fix-plot-design-system-issues-thr_yt8a8uw8av`
- **Worktree:** bb-managed, outside the main checkout
- **Last updated:** 2026-12-15

## Done

Figma file "Plot design system" (key `IKQq2pMF7Z98NeiUs5GGnI`):

- New variable `border/control` (id `VariableID:363:1301`, code name `--border-control`), 12 modes, each 3:1 or better on bg, surface, raised and sunken. Swatches added on Foundations.
- Bound to it: SearchField Empty and Filled, TextField Default, SelectCircle unselected, EpisodeRow empty check (Unwatched and Next). TextField Disabled stays on `border/strong`.
- IconButton has a `State` property (Default, Focus). New frame "Interaction states" (`365:1341`) under Buttons: hover, pressed, focus, loading, disabled, and 44 px hit areas.
- Cover: Watch Together rule rewritten to what happened (shipped Oct 2026, removed 2 Dec 2026, PR #1859). New card "What is live and what is not" (`366:3`). Dec 15 changelog entry.
- Website page: "Website / Pricing · Mobile 390" (`367:903`) with notes (`367:1155`). Note beside the Changelog frame (`367:1156`).
- The reviewer's canvas notes are reworded as settled, and the fixed annotations are cleared.

Code:

- `packages/core/tokens.js`: `borderControl` in all 12 themes.
- `apps/web/src/styles/tokens.css`: regenerated with `pnpm run tokens:build`.
- `packages/core/tests/unit/themes.test.js`: holds `borderControl` to 3:1 on every ground.
- `docs/design/shared-design-system.md`: when to use it.

## Checks

- `pnpm run check`: pass. `pnpm run tokens:check`, `pnpm run tokens:marketing`: pass.
- `node --test packages/core/tests/unit/themes.test.js`: 23 of 23 pass.
- `pnpm run test:unit`: 152 of 153. The one failure is `scripts/tests/titlePageIndexWrite.test.mjs`, which could not start a local Postgres on this machine (`initdb: could not create shared memory segment`). It does not touch these files. Re-run on a normal shell.

## Next action

1. Savannah decides whether the live changelog at theplot.tv/changelog should say Watch together and Taste overlap were removed. Not changed here (public copy).
2. Open the pull request when asked. Delete this file in the last commit before merge.

## Approvals

- Still needed: the live changelog wording above. Pressed-state colour rule (hover colour plus one `border/strong` layer) is new in Figma and worth a look.
