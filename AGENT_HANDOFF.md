# Handoff: Simkl anime, and read-only Simkl access

**In plain words:** Plot's Simkl sync skipped anime entirely and asked people for permission to change their Simkl library even though Plot only reads it. This branch brings anime in (films and series, under their English names) and asks Simkl for read-only access. Both were checked against a real Simkl test account. Savannah decides when to merge.

- **Updated:** 2026-12-27
- **Owner:** Claude (bb thread), for Savannah. Linear: SUH-679 (anime), SUH-680 (read-only).
- **Branch:** `agent/2026-12-27-simkl-anime-readonly`, off `main` after #2173.
- **Worktree:** the bb harness worktree for this thread.

## What a real account showed (27 Dec 2026)
Savannah signed a Simkl test account into the bb browser and said it can be used freely. That account also owns Plot's real Simkl app registration ("Plot", #8268252), which was not touched. A separate throwaway app, "Plot dev test (PIN)" (#8280132, code sign-in, no secret), was registered there and used for every request below.

- `/sync/all-items/anime` returns `{ anime: [...] }`, title under `show`, plus `anime_type`.
- An entry carries a TMDB id only where TMDB has that very title. Seen: film -> TMDB movie id; first season of a series and an ONA -> the series' TMDB id; a later season, an OVA and a special -> no TMDB id.
- All 7 ids Simkl returned were checked against TMDB (IMDb id for films, TVDB id for series): 7 of 7 match.
- Simkl's anime titles are romanised Japanese and the sync answer has no English title, so the sync asks TMDB.
- `/sync/all-items?date_from=` returns movies, shows and anime in one object.
- Read-only: a `media:read` token got 200 on all five requests the sync makes (also after a refresh, which kept `media:read`), and 403 `insufficient_scope` on a write. The consent screen says "Read your media library".

## What is done
- `supabase/functions/_shared/simklSync.js`: `simklAnimeMediaType()` (movie -> movie; tv, ona -> tv; anything else skipped), the three parsers take the anime answer, one row per title.
- `supabase/functions/simkl-sync/index.ts`: reads `/sync/all-items/anime` on a first or full read; `withTmdbAnimeTitles()` swaps in TMDB's title for new anime (8 seconds at most, failure keeps Simkl's title); `scope: 'media:read'`.
- `supabase/functions/_shared/tmdbTitleFacts.ts` returns `title`; `myList.ts` uses it for anime watchlist rows.

## Checks
- `pnpm run check`, `pnpm run test:unit` (833 + 2370 + 159), `pnpm run edge:check` (36): pass.
- The real parser run over the test account's real answers gave the expected lists.
- Not done: a connection made through Plot itself (connect screen, token exchange with Plot's own app id, a sync through the deployed function). People already connected keep the wider access until they reconnect.

## Second read (done 2026-12-27, separate agent)
Fixed from it: the history cleanup no longer looks at anime (the old import never read that bucket, so it could only have removed hand-logged rows); when a title is listed twice the latest watch and any rating are kept, as before this change. Found clean: nothing still writes to Simkl, the `anime` mark does not reach a database row, a failed title lookup cannot fail a sync.
Left: past the 8 seconds, anime in a large first import keeps Simkl's romanised name for good (about 100 titles get named per sync); `withTmdbAnimeTitles` has no test of its own; disconnect does not revoke at Simkl (it never did).

## Next action
Draft PR is open. Do not merge unless Savannah asks. After merge: connect the test account in Plot and run Sync now.

## Left in the test account
Seeded titles (Attack on Titan entries, One Piece, Cyberpunk: Edgerunners, Paddington, The Grand Budapest Hotel, Severance) and the throwaway app with two approved sign-ins. Tokens were kept only in a temp folder and deleted.
