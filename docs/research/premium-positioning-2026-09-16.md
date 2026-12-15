# Plot Premium: Reddit evidence and page direction

> **Note, 14 December 2026.** This is a dated research record and is left as
> written. Since then: Watch together was deleted and actor and director alerts,
> season-ready alerts and custom looks were hidden in the 2 December 2026 pivot
> (`docs/ops/pivot-cut-flags.md`); streaming-arrival alerts for the watchlist
> shipped as a Free feature; books, audiobooks and games were added to the
> product, built and switched off; and the free plan is set to change to "14 days
> of everything, then keep one free" (`docs/ops/free-plan-switch-on.md`). Plot is
> positioned as a movie and TV companion, not a journal (`AGENTS.md`). Current
> truth: `packages/core/copy/plansPage.js` and
> `docs/premium/features-to-build.md`.

Research date: 16 September 2026. Qualitative, purposive sample of public Reddit discussions, found through searches for paid-plan value, watchlist filters, shared lists, notifications and private notes. This is not a representative survey, exhaustive comment census, or proof of willingness to pay for Plot. Votes below are approximate snapshots exposed by search results, not comparable market-size estimates. Search extracts were supplemented by opening the Letterboxd Pro and JustWatch discussions; two other direct thread opens failed, so those use indexed extracts. Developer launch posts and promotional app pitches were excluded as demand evidence. No Reddit users were contacted.

## Findings and decisions

| Signal | Evidence | Strength and Plot decision |
| --- | --- | --- |
| Reduce choices to titles on my services | [Pro discussion, February 2025](https://www.reddit.com/r/Letterboxd/comments/1iynxwh/damn_pro_is_actually_kinda_cool/): repeated praise for service filtering, shuffle and availability alerts. A service-sort reply had about 104 votes; a notification reply about 58. [August 2026 paid-tier thread](https://www.reddit.com/r/Letterboxd/comments/1vt8m1a/is_propatron_worth_it/) repeats service filtering and shuffle as useful paid features. | Strong recurring paid-value signal in this sample. Lead with the film picker combining runtime and services. Basic discovery and where-to-watch remain free. Do not claim general streaming-arrival notifications are already in the agreed scope. |
| Fit the time I have tonight | [Runtime-filter request, July 2021](https://www.reddit.com/r/Letterboxd/comments/oiwx6u/), [March 2026 feature discussion](https://www.reddit.com/r/Letterboxd/comments/1s1tkan/added_features/), and [March 2026 selection habits](https://www.reddit.com/r/Letterboxd/comments/1rzpq4e/how_do_you_pick_what_to_watch_from_your_watchlist/) describe runtime, streaming availability and random selection. Replies note sorting can already help. | Repeated but modest individual engagement. Use a concrete 90-minute evening example; no guarantee of a perfect match. |
| Alerts worth receiving | [Pro discussion](https://www.reddit.com/r/Letterboxd/comments/1iynxwh/damn_pro_is_actually_kinda_cool/) includes positive alert feedback and complaints about regional data and grouped notifications opening only one title. [January 2023 feature requests](https://www.reddit.com/r/Letterboxd/comments/10jsmsw/) includes a roughly 87-vote request to follow actors/directors for releases. [TV app discussion, July 2026](https://www.reddit.com/r/television/comments/1uky9yv/apps_similar_to_tv_time/) names episode alerts, lists, recommendations and stats among valued features. | Promote agreed release notifications, people alerts and calendar subscription. Do not conflate airing dates with streaming availability. Whole-season readiness remains dependent on episode-level evidence. |
| Share a list without juggling accounts | [JustWatch list-sharing discussion, April to September 2026](https://www.reddit.com/r/justwatchapp/comments/1sp4i7k/list_sharing/) contains multiple requests from partners, families and friends for one list they can both add to, while retaining separate accounts. | Clear qualitative demand, lower engagement and weaker payment evidence than filtering/alerts. Third story, with free participation explicit. “Watch together” must not suggest playback or synchronisation. |
| Remember why I saved a title | [January 2025 request](https://www.reddit.com/r/Letterboxd/comments/1hwupg6/) had about 254 post votes and a supportive workaround reply around 76; [August 2026 request](https://www.reddit.com/r/Letterboxd/comments/1vpqlai/i_wish_there_was_a_way_to_write_yourself_notes_on/) repeats the need. [December 2025 discussion](https://www.reddit.com/r/Letterboxd/comments/1pphdk6/is_there_any_option_to_add_some_personal_comments/) distinguishes private context from public reviews. | Strong recurring request. Keep private notes planned for Free, as agreed. Do not shift them behind a paywall because of demand. |
| Enjoy my viewing history and stats | [August 2026 Pro discussion](https://www.reddit.com/r/Letterboxd/comments/1vt8m1a/is_propatron_worth_it/) has a roughly 54-vote pro-stats reply; [January 2026 paid-tier discussion](https://www.reddit.com/r/Letterboxd/comments/1q6sn3b/for_those_who_went_patron_or_pro_do_you_recommend/) also praises stats. | Strong positive signal. Existing Plot stats stay Free and feature in reassurance copy. No new advanced analytics promise. |
| Fair value and a useful free tier | [Trakt pricing discussion, February 2025](https://www.reddit.com/r/trakt/comments/1ij6k4o/) includes backlash to changed list limits and pricing, alongside disagreement about the effect. Letterboxd discussions also value no ads and supporting the service. | State US$3/month or US$24/year, taxes included, plainly. Annual may be shown per month ($2/month) only when the billed amount (“US$24 billed yearly · taxes included”) sits directly under it, and the saving is stated exactly (“4 months free”), never rounded up. Preserve existing access. No unsupported ad-free promise. |

## Update, 25 September 2026

Pricing changed to US$3/month or US$24/year, taxes included, with Stripe Adaptive Pricing showing local currency at checkout. The pricing row above reflects this. The /plans page was rebuilt after a review of other pricing pages: Free and Premium sit side by side, annual is the default, and the grouped comparison is open on the page instead of in a disclosure. That layout supersedes items 2, 3 and 5 below. The rest of this note still applies.

## Page hierarchy

1. Keep “Less deciding. More watching.” Explain the everyday outcomes in one short paragraph.
2. One compact Premium offer: price, four short benefits, coming-soon action. No payment collection.
3. Four editorial stories: fit tonight; keep up with releases; choose together; lists that keep finding matches. These are positioning priorities, not a statistical ranking.
4. Give Free a confident place, explicitly including existing stats, recommendations and availability information. Distinguish planned notes, five-list allowance and free shared participation from current access.
5. Put the complete feature matrix in an accessible disclosure so every agreed feature remains reviewable without overwhelming the first view.
6. Clarify no playback, no checkout, and the constraints on availability-based alerts. Widgets are a supporting feature; leaving-service alerts stay pending validation. Neither had enough reviewed evidence to justify leading the page.

Illustrative criteria are not functioning Premium controls or live recommendations. No fake films, user counts, testimonials or Reddit endorsement on the product page. Shared copy is in packages/core/copy/plansPage.js; web presentation uses semantic HTML.

## Remaining research

Validate this positioning with actual Plot users and a measured preview funnel before claiming conversion impact. Specific research candidates: willingness to pay for group hosting versus joining, alert delivery preferences and digest/history UX, and demand for general streaming-arrival alerts. No new feature commitments were made from the Reddit sample.
