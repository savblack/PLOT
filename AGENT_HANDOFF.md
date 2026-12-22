Search now keeps the previous filters on iPhone and leaves title searches free. Savannah can review Brevo drafts 19 and 20. Neither sends.

Status: active
Owner: thr_hght5ikihz continuing thr_5sp6hf7a2j
Updated: 2026-12-22T20:18:50+11:00
Branch: agent/2026-12-22-search-continuation
Worktree: /Users/savannahblack/Developer/PLOT-worktrees/2026-12-22-search-continuation
Recovered through 29293d8ed on acc1e8eda. First checkpoint pending push.
Tests passed: 214 targeted core, 43 lifecycle, check, edge:check, mobile typecheck. No device or browser proof yet.
Brevo GET after PUT confirmed matching HTML, subjects and inactive for 19 and 20. Other five untouched.
Next: recent searches, free smart-list saves (validate_smart_list rejects Free), artwork, verify previews and #2096 overlap. Daily 5-turn server cap remains. Review schema change before applying. No activation, launch, Apple submission or payment. Original plan in previous thread's handoff.

Tue Dec 22 20:23:26 AEDT 2026 First push confirmed 657aea0e8. Recent search chips and headline drafted. Six billing browser checks passed. Core and web unit checks passed after failure reporting was added, script test initdb blocked by shared memory exhaustion. Rebuild import engine before check. Savannah approved one five-list allowance including smart lists. Staging confirms enforce_custom_list_creation_cap counts all owned rows. Next test validate_smart_list without its Premium rejection.

2026-12-22T20:34:19+11:00 Savannah approved smart lists within the five free lists. Latest pushed checkpoint 3cd60f134. Updated both apps, homepage, pricing and comparison, and updated inactive Brevo 19/20 again with exact HTML and subject readback. Other templates unchanged. Create smart list appears for supported search filters. Recent searches live only while the Search screen stays mounted. Home enhancement checks Apple Intelligence on mount. The existing daily cap remains.
Independent review found no migration blocker. Fixed the reported comparison and story. Staging free-smart-lists rollback proved mixed five, sixth rejected for both, edit allowed. Migrations check, contract, block-clause, Staging write paths, 209 website tests, copy, 35 edge functions, mobile typecheck, 316 targeted, 795 web and 2161 core passed. Local PostgreSQL initdb shared memory failure in titlePageIndexWrite. No production snapshot or live data accessed. Before and after screenshots at /Users/savannahblack/.bb/thread-storage/thr_hght5ikihz/proof (390 and 1280). #2096 conflicts with main in apps/mobile/lib/analytics.ts.
Next: confirm final check and billing browser rerun, test signed-in app on web and iPhone, db:migration-test and db:function-diff before merge. No production rollout, Apple submission or payments. No authorization to switch on emails or lift Back soon.

2026-12-22T20:35:15+11:00 Latest feature push ecf7cdd53. Final check passed. 795 web, 2161 core, 155 script tests passed, one local script test blocked by PostgreSQL shared memory. Fixed Premium-only filter assertion, browser retest pending. #2096's analytics conflict confirmed by git merge-tree. Next check scrubbed migration CI and signed-in UI before any merge.

2026-12-22T20:38:18+11:00 Draft PR https://github.com/savblack/PLOT/pull/2101. Latest pushed 1d3bc6e12. GitHub scrubbed migration passed. Corrected PR title prefix after CI failure. Storybook 145 passed with matching title fixture and upgrade reason lists. Browser billing retest after updating Premium-only assertion timed out at automatic approval. Next verify new PR checks. No merge.
