# "Also as" for anime and manga

**In plain words:** a manga's page now lists its anime, an anime's page lists its manga, and a
movie or show that is an anime lists its manga, on web and iPhone. The anime opens as the
ordinary TMDB show whenever that can be proved, so people are not sent to a second page for a
show they already track. Nothing is merged. This sits on top of pull request #2238 (other screen
versions) and must merge after it. Savannah asked for the follow-ups on 1 Jan 2027; merging
still needs her say-so.

- **Status:** paused (built, checks pass, draft pull request open, waiting on Savannah)
- **Owner:** Claude Code thread in bb (`thr_wtmh24nuq9`)
- **Branch:** `agent/2027-01-01-also-as-anime-manga`, from `agent/2027-01-01-also-as-other-screens`
- **Worktree:** the bb harness worktree for that thread (outside the main checkout)
- **Last updated:** 1 Jan 2027

## How a link is decided

- Manga and anime: AniList's own relations (`ADAPTATION` / `SOURCE`), which are exact. Anime formats TV, film and web series only; manga formats manga, light novel and one-shot. Hentai is never asked for or kept.
- Which TMDB title an AniList anime is: Wikidata (AniList anime id P8729, on the anime's own entry or the series it is a season of), kept only when TMDB's record agrees with AniList's names, is filed under Animation, and the years fit (`confirmAnimeOnTmdb`). Otherwise the anime opens as AniList's own entry.
- A later season Wikidata has no entry for yet folds into the show an earlier season was confirmed as (`sameAnimeName`).
- A movie or show: Wikidata names the AniList anime it is, each passes the same check, and AniList gives their manga. When a manga carries the anime's own name only those are kept. An anime's manga stands in for its "books", which for manga are single volumes.

## Done

- `packages/core/mediaCatalog.js`: `anilistOtherMedium`, `confirmAnimeOnTmdb`, `sameAnimeName`, `wikidataAnimeScreens`, `wikidataScreenAnime`, with unit tests.
- `supabase/functions/_shared/catalogAnilist.ts`: `anilistOtherMedia` (one request). `alsoAs.ts`: `linksOfAnilist`, `mangaOfScreen`, subjects `anilist:anime:N` / `anilist:manga:N` (the constraint from `20261231100000` already allows them), `ALSO_AS_VERSION` 4, request flags `kinds: ['anime', 'manga']`.
- `packages/core/mediaLibrary.js`, `useMediaItem.js`: anime and manga pages ask; both apps already draw any catalog link.
- No migration. No new event: `also_as_opened` gains `anime` and `manga` as kinds (`docs/analytics/README.md`).

## Checks (outside the sandbox, 1 Jan 2027)

- `pnpm run check`, `pnpm run test:unit` (869 / 2471 / 159), `pnpm --filter @plot/mobile run typecheck`, `pnpm run edge:check` (513 tests, 39 functions), every check in CI's "generated and shared sources" step: pass.
- Real sources, local script: the Frieren manga gave the TMDB show once (three AniList seasons, one not yet in Wikidata); the Frieren and Attack on Titan shows gave their manga; One Piece the show gave the One Piece manga; Spirited Away gave nothing (it has no manga).
- **Not done:** not seen in the web app or on iPhone (Staging's `catalog-search` was left as #2228's agent deployed it).

## Next action

1. Merge #2238 first, then bring this branch up to date with `main`, `gh pr ready`, `pnpm run pr:merge -- <number> --wait`. Remove this file in the last push.

## Risks

- A manga with many films lists each film AniList holds that Wikidata does not tie to TMDB as an AniList entry (One Piece lists four). They are real adaptations, but the list is long. Eight is the cap.
- AniList allows 90 requests a minute for everyone. Each first open of a manga, anime, movie or show page that turns out to be an anime costs one AniList request, then the answer is stored for 30 days.
