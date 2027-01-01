# "Also as": a movie's other screen versions, and only the right book

**In plain words:** a movie or show made from a book now also lists the other movies and shows
made from that same book (the 1984 Dune lists the 2021 film, Part Two and the 2000 miniseries).
It also fixes a wrong-link problem found on the way: Wikidata's entry for the novel Dune carries
the Open Library id of Dune Messiah, so a Dune film could have linked the wrong book. A book is
now linked only when Open Library's title for it is a name Wikidata has for that book. Nothing
is merged. Savannah asked for the follow-ups on 1 Jan 2027; merging still needs her say-so.

- **Status:** paused (built, checks pass, draft pull request open, waiting on Savannah)
- **Owner:** Claude Code thread in bb (`thr_wtmh24nuq9`)
- **Branch:** `agent/2027-01-01-also-as-other-screens`, from `main` at `bb0449fdc`
- **Worktree:** the bb harness worktree for that thread (outside the main checkout)
- **Last updated:** 1 Jan 2027

## Done

- `supabase/functions/_shared/alsoAs.ts`: `otherScreensQuery` (same book only, the book must have an Open Library id, a shared series does not count); `booksFor` checks each book's title against Wikidata's names for it and follows an id Open Library merged into another (`currentWorkId`); `ALSO_AS_VERSION` is 3, so stored answers are worked out again after a day.
- `supabase/functions/_shared/catalogBooks.ts`: `lookupWorks` no longer throws when it finds none; `booksFor` tells a merged id from a search that failed quietly.
- `packages/core/mediaCatalog.js`: `wikidataOtherScreenClaims`, `wikidataWorkNames`, with unit tests. `mediaCatalog.generated.js` regenerated.
- Web and iPhone `TitleStageB`: a movie or show link in "Also as" is drawn and opens that title. Before, both filtered those out, so an app from `main` today ignores them safely.
- No migration. No new event: `also_as_opened` already carries `to_kind` movie or tv.

## Checks (all run outside the sandbox, 1 Jan 2027)

- `pnpm run check`, `pnpm run test:unit` (869 / 2467 / 159, no failures), `pnpm --filter @plot/mobile run typecheck`, `pnpm run edge:check` (510 tests, 39 functions), and every check in CI's "generated and shared sources" step: pass.
- Real sources, local script, in-memory catalog: Dune 1984 gave the book Dune (1965), Dune 2021, Part Two, the 2000 miniseries and a game; Little Women 2019 gave the book and eight other versions; the first Harry Potter film kept its book and three games; The Witcher 3 kept six books; Hogwarts Legacy eight.
- **Not done:** not seen in the web app or on iPhone. Staging's `catalog-search` was last deployed by pull request #2228's agent, and it was not overwritten.

## Next action

1. Savannah's say-so, then `gh pr ready` and `pnpm run pr:merge -- <number> --wait`. Remove this file in the last push.
2. After merge, open a movie made from a much-filmed book on web and check the list reads well. Eight other versions is the cap (`ALSO_AS_MAX`).

## Risks

- The title check can drop a real book when Open Library's title is not any name Wikidata has for it. Labels in every language, English aliases and the original title all count.
- One more Wikidata request on the first open of a movie or show page, and up to eight more TMDB requests to confirm the other versions.
