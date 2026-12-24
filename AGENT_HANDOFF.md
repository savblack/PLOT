# Handoff: one button system (agent/2026-12-24-button-system)

Status: active. Owner: Claude (button-system subagent). Last updated 2026-12-24.

**Plain words:** making every button in Plot use one set of five styles so a screen never mixes colours and shapes again (Savannah, 24 Dec 2026, Trakt screens).

- Goal: variants primary / secondary / outline / text / danger, sizes regular / compact, in `packages/core/buttonVariants.js`; web `.btn` family in `apps/web/src/styles/app.css` + `components/Button.jsx`; iPhone `components/Button.tsx`; guard `scripts/check-buttons.mjs` (ratchet baseline `scripts/button-baseline.json`).
- Done so far: core module + test, web CSS variants (btn-accent, btn-ghost, btn-xs removed), Trakt/Simkl Settings sheet, import page, ConfirmModal, SettingsTextAction, ghost/xs call sites.
- Next: record baseline, docs (shared-design-system.md, ci-sync-guards.md), package.json + ci.yml wiring, mobile `ink` variant removal + `text` variant, then PR 2 screens (title page writing boxes, person page, Pick 5, For You, upgrade sheet).
- Screenshots: /Users/savannahblack/.bb/thread-storage/thr_5sp6hf7a2j/screenshots/button-system/ (before taken). Tools: ../button-system-tools. Staging test account plot-test+btnsys1224a@theplot.tv must be deleted at the end.
- Approvals: none needed (no data, no migrations). Do not merge.
