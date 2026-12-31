# "Also as" on every kind of title

**In plain words:** A movie's or show's page now has an "Also as" panel listing the book it was
made from and that book's audiobook, on web and iPhone. An audiobook's page now also lists the
movies and shows of its book. Games, anime and manga are not done yet: they need one small
database change, which is waiting for Savannah's yes. Nothing is merged.

- **Status:** paused (slice 1 built, draft pull request open, waiting on Savannah)
- **Owner:** Claude Code thread in bb (`thr_wtmh24nuq9`)
- **Branch:** `bb/expand-also-as-panel-to-all-media-types-thr_wtmh24nuq9` (made by the bb harness, so not the `agent/<date-task>` name)
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_wtmh24nuq9-1/PLOT` (made by bb; outside the main checkout, not nested in it)
- **Last updated:** 31 Dec 2026

## Goal

"Also as" on movie, TV, book, audiobook and game pages (anime and manga if cheap), web and iPhone,
each link labelled by format. Only links the data really supports.

## Where honest links can come from (checked against Wikidata on 31 Dec 2026)

| Direction | Source | How a match is decided | State |
|---|---|---|---|
| Book to movie/show | Wikidata "based on", by Open Library work id | TMDB's own record must have the same title and a release within a year | Already live |
| Movie/show to book | Same, by the TMDB id the app holds | Same check, the other way round | Server code existed, no page called it. **Slice 1** |
| Book to audiobook, and back | Plot's own catalog | Same title and an author in common | Already live |
| Audiobook to movie/show | Through its matched book | Both checks above | **Slice 1** |
| Movie/show to audiobook | Through its books | Both checks above | **Slice 1** |
| Game to/from book, movie, show | Wikidata "based on", by IGDB slug (property P5794). About 2,680 games have such a link: 221 to a book with an Open Library id, 639 to a movie or show with a TMDB id; 341 movies/shows are based on a game | Would confirm the game's name with IGDB, as TMDB is used today | Not built. Needs the IGDB slug stored and `media_also_as.subject` to accept a game key (a migration) |
| Anime to/from manga | AniList's own relations, or Wikidata (about 2,540 anime-from-manga pairs with AniList ids on both sides) | Exact ids | Not built. Same migration |
| Anime (AniList) to the same show on TMDB | Wikidata entries carrying both ids (about 5,460) | TMDB title check | Not built |

Not possible honestly: "same franchise" links. Wikidata says Dune: Awakening is part of the Dune
franchise, not that it is based on the novel, so the Figma concept's "Game · Dune: Awakening" on
the Dune book would not appear under exact rules. Linking by franchise would also attach every
spin-off to every title. Recommended: do not.

## Done (slice 1)

- `packages/core/useAlsoAs.js`: the hook a movie's or show's page uses. Signed-in only (the function refuses anyone else).
- `packages/core/mediaLibrary.js`: `loadAlsoAs` sends `formats: true` for movies and shows; `reportAlsoAsOpen` fires the new event.
- `packages/core/mediaItemPage.js`: `alsoAsLabel` ("Book · 1965"), used by all four surfaces.
- `packages/core/analyticsEvents.js`, `config.js`, both apps' `configure()`: `also_as_opened` `{ from_kind, to_kind }`. Documented in `docs/analytics/README.md`.
- `supabase/functions/_shared/alsoAs.ts`: `formats` on a movie/show adds each book's audiobook; an audiobook gets its book's movies and shows. Older apps that do not send `formats` get what they got before. Tests in `alsoAs.test.ts`.
- Web: `TitleStageBView.jsx` (`AlsoAs` section, right column, above "More like this"), `TitleStageB.jsx`, `TitleStageB.css`. Opening a book leaves the title panel through App.jsx's existing `onBrowse` handler.
- iPhone: `TitleStageBView.tsx` (`AlsoAs`), `TitleStageB.tsx`. Existing book pages on both apps now fire the event and use the shared label.
- `importEngine.generated.js` regenerated (it bundles `config.js`).

## Checks

- `pnpm run test:unit`: all pass except `scripts/tests/titlePageIndexWrite.test.mjs`, which starts a local Postgres and is blocked by this session's sandbox (shared memory). Unrelated to this change; CI runs it.
- `pnpm run check`: pass (0 errors; the 127 lint warnings are the existing backlog).
- `pnpm --filter @plot/mobile run typecheck`: pass. `pnpm run copy:check`: pass.
- `pnpm run edge:check`: type check and the 495 `_shared` tests pass; its lint step could not write `/tmp/edge-lint.out` in the sandbox, so `deno lint` was run directly and is clean.
- **Not done:** nobody has seen it running. No browser or simulator run, and the changed function is not deployed anywhere.

## Next action

1. See it running: deploy `catalog-search` to Staging (`pnpm run supabase:staging -- functions deploy catalog-search`), open a movie that has a book on web and in the simulator, press the link.
2. With Savannah's yes to the migration: slice 2, games (store the IGDB slug in `external_ids`, widen the `media_also_as.subject` check, Wikidata query by P5794, confirm the name with IGDB). Stored answers are kept 30 days, so the stored shape needs a version or old answers will lack games for a month.
3. Slice 3: anime and manga through AniList relations.
4. A movie's other screen versions (the 1984 film, the miniseries) through the shared book. Not in slice 1.

## Approvals

- Given: none needed for slice 1 (no database change, no live data touched).
- Needed: Savannah's yes for the migration in slice 2 (applies to production on merge). Her say-so to merge.

## Risks

- A movie or show page opened for the first time now spends one Wikidata and one TMDB request (answer stored 30 days) and one of the shared 120-a-minute catalog allowance. Movie pages are opened far more often than book pages.
- Merging touches `supabase/functions/`, so `supabase-deploy.yml` redeploys `catalog-search` and the functions that bundle `importEngine.generated.js`. Watch that run.
